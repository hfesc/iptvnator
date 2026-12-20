import type { Media } from './index';

export interface ParsedVariant {
    cleanTitle: string;
    normalizedKey: string;
    label: string;
    shortBadge: string;
    priority: number;
    isSubtitled: boolean;
    is4k: boolean;
    isCinema: boolean;
}

const BRACKET_TAG_RE = /[\[\(]\s*([^\]\)]+?)\s*[\]\)]/g;
const SUFFIX_QUALITY_RE =
    /\b(4k|uhd|2160p|fhd|1080p|hd|720p|sd|h265|hevc|cam|hdcam|ts|cinema|cine|dub|dublado|leg|legendado|dual)\b/gi;

function parseNumeric(value: unknown): number {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
        const parsed = Number.parseFloat(value.trim().replace(',', '.'));
        if (Number.isFinite(parsed)) return parsed;
    }
    return 0;
}

export function extractMediaRating(item: Media): number | undefined {
    if (typeof item.metadata?.rating === 'number' && item.metadata.rating > 0) {
        return Math.round(Math.min(10, item.metadata.rating) * 10) / 10;
    }
    const raw = item.raw || {};
    const r10 = parseNumeric(raw['rating'] ?? raw['imdb_rating']);
    if (r10 > 0 && r10 <= 10) return Math.round(r10 * 10) / 10;
    const r5 = parseNumeric(raw['rating_5based']);
    if (r5 > 0 && r5 <= 5) return Math.round(r5 * 2 * 10) / 10;
    return undefined;
}

export function parseTitleVariant(rawTitle: string): ParsedVariant {
    const title = (rawTitle || '').trim();
    let isSubtitled = false;
    let isDubbed = false;
    let is4k = false;
    let isFhd = false;
    let isCinema = false;
    let isH265 = false;

    const inspectToken = (token: string) => {
        const t = token.trim().toLowerCase();
        if (t === 'l' || t === 'leg' || t === 'legendado' || t === 'sub' || t === 'subtitled') {
            isSubtitled = true;
        }
        if (t === 'dub' || t === 'dublado' || t === 'dual') {
            isDubbed = true;
        }
        if (t === '4k' || t === 'uhd' || t === '2160p') {
            is4k = true;
        }
        if (t === 'fhd' || t === '1080p') {
            isFhd = true;
        }
        if (t === 'cinema' || t === 'cine' || t === 'cam' || t === 'hdcam' || t === 'ts') {
            isCinema = true;
        }
        if (t === 'h265' || t === 'hevc') {
            isH265 = true;
        }
    };

    let cleaned = title.replace(BRACKET_TAG_RE, (full, inner: string) => {
        const trimmed = inner.trim();
        // Keep years like (2024) out of variant tags, strip later for key
        if (/^(19|20)\d{2}$/.test(trimmed)) return full;
        const parts = trimmed.split(/[\s|,/+-]+/);
        let matched = false;
        for (const p of parts) {
            const before =
                isSubtitled || isDubbed || is4k || isFhd || isCinema || isH265;
            inspectToken(p);
            const after =
                isSubtitled || isDubbed || is4k || isFhd || isCinema || isH265;
            if (
                after !== before ||
                /^(l|leg|legendado|dub|dublado|4k|uhd|fhd|hd|sd|cam|hdcam|ts|cinema|cine|h265|hevc|dual|sub|pt|br)$/i.test(
                    p
                )
            ) {
                matched = true;
            }
        }
        return matched ? ' ' : full;
    });

    // Also inspect trailing standalone tags like "Title 4K" or "Title DUB"
    cleaned = cleaned.replace(
        /(?:\s*[-|]\s*|\s+)(4k|uhd|fhd|h265|hevc|cinema|cine|hdcam|cam|dublado|legendado|dub|leg)\s*$/i,
        (_m, tok: string) => {
            inspectToken(tok);
            return '';
        }
    );

    const cleanTitle = cleaned.replace(/\s{2,}/g, ' ').trim() || title;

    const normalizedKey = cleanTitle
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\(\s*(19|20)\d{2}\s*\)/g, '')
        .replace(SUFFIX_QUALITY_RE, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const labels: string[] = [];
    if (is4k) labels.push('4K');
    if (isCinema) labels.push('Cinema');
    if (isSubtitled) labels.push('Legendado');
    else if (isDubbed || (!isSubtitled && !isCinema)) labels.push('Dublado');
    if (isH265 && !is4k) labels.push('H265');

    const label = labels.join(' · ') || 'Padrão';
    const shortBadge = is4k
        ? '4K'
        : isCinema
          ? 'CINEMA'
          : isSubtitled
            ? 'LEG'
            : '';

    let priority = 30;
    if (is4k) priority += 20;
    if (isFhd) priority += 10;
    if (!isSubtitled && !isCinema) priority += 5; // prefer Dublado FHD/4K as default
    if (isCinema) priority -= 15;

    return {
        cleanTitle,
        normalizedKey: normalizedKey || cleanTitle.toLowerCase(),
        label,
        shortBadge,
        priority,
        isSubtitled,
        is4k,
        isCinema,
    };
}

/**
 * Unifies duplicate movie/series entries (e.g. [4K], [L], [Cinema], Dublado) into a single
 * poster item, attaching all variants to `raw.__variants` and a concise badge to `raw.__variantBadge`.
 */
export function unifyMediaVariants(items: Media[]): Media[] {
    const groups = new Map<
        string,
        { order: number; entries: { item: Media; parsed: ParsedVariant }[] }
    >();
    const passthrough: { order: number; item: Media }[] = [];

    items.forEach((item, index) => {
        if (item.kind !== 'movie' && item.kind !== 'series') {
            passthrough.push({ order: index, item });
            return;
        }
        const parsed = parseTitleVariant(item.title);
        const key = `${item.kind}:${parsed.normalizedKey}`;
        const existing = groups.get(key);
        if (existing) {
            existing.entries.push({ item, parsed });
        } else {
            groups.set(key, { order: index, entries: [{ item, parsed }] });
        }
    });

    const unified: { order: number; item: Media }[] = [...passthrough];

    for (const group of groups.values()) {
        const sorted = [...group.entries].sort(
            (a, b) => b.parsed.priority - a.parsed.priority
        );
        const primary = sorted[0];
        const variants = sorted.map((e) => ({
            ...e.item,
            raw: {
                ...e.item.raw,
                __variantLabel: e.parsed.label,
            },
        }));

        const has4k = sorted.some((e) => e.parsed.is4k);
        const hasSub = sorted.some((e) => e.parsed.isSubtitled);
        const hasDub = sorted.some((e) => !e.parsed.isSubtitled);
        const hasCinema = sorted.some((e) => e.parsed.isCinema);

        let badge = primary.parsed.shortBadge;
        if (variants.length > 1) {
            const parts: string[] = [];
            if (has4k) parts.push('4K');
            if (hasDub && hasSub) parts.push('DUB · LEG');
            else if (hasSub) parts.push('LEG');
            if (hasCinema && parts.length === 0) parts.push('CINEMA');
            badge = parts.join(' · ') || `${variants.length}x`;
        }

        unified.push({
            order: group.order,
            item: {
                ...primary.item,
                title: primary.parsed.cleanTitle,
                raw: {
                    ...primary.item.raw,
                    __variants: variants,
                    __variantBadge: badge,
                    __variantLabel: primary.parsed.label,
                },
            },
        });
    }

    return unified
        .sort((a, b) => a.order - b.order)
        .map((entry) => entry.item);
}

export function getMediaVariants(item: Media): Media[] {
    const raw = item.raw?.['__variants'];
    return Array.isArray(raw) ? (raw as Media[]) : [];
}

export function getMediaVariantBadge(item: Media): string {
    const badge = item.raw?.['__variantBadge'];
    if (typeof badge === 'string' && badge) return badge;
    return parseTitleVariant(item.title).shortBadge;
}
