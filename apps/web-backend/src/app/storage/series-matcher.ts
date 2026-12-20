export interface NormalizedTitle {
    clean: string;
    year: number | null;
    variant: 'dubbed' | 'subtitled';
}

export interface XtreamSeriesEntry {
    series_id: string | number;
    name: string;
    releaseDate?: string | null;
    release_date?: string | null;
    tmdb?: string | number | null;
}

export interface MatchedSeriesVariant {
    seriesId: string;
    playlistId: string;
    title: string;
    variant: 'dubbed' | 'subtitled';
}

const SUBTITLED_RE = /\[(?:l|leg|legendado|sub)\b[^\]]*\]|\blegendado\b/i;
const TAG_RE = /\[[^\]]*\]/g;
const PREFIX_RE = /^(?:[a-z]{2,3}\s*[|:-]\s*)/i;
const YEAR_RE = /\((\d{4})\)/;

export function normalizeSeriesTitle(raw: string): NormalizedTitle {
    const text = String(raw ?? '').trim();
    const variant: 'dubbed' | 'subtitled' = SUBTITLED_RE.test(text)
        ? 'subtitled'
        : 'dubbed';
    const yearMatch = YEAR_RE.exec(text);
    const year = yearMatch ? Number(yearMatch[1]) : null;
    const clean = text
        .replace(PREFIX_RE, '')
        .replace(TAG_RE, ' ')
        .replace(YEAR_RE, ' ')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    return { clean, year, variant };
}

export function extractYear(dateStr?: string | null): number | null {
    if (!dateStr) return null;
    const m = /(\d{4})/.exec(String(dateStr));
    return m ? Number(m[1]) : null;
}

export function matchCatalogSeries(
    target: {
        tmdbId?: number;
        title: string;
        originalTitle?: string;
        year?: number | null;
    },
    catalog: { playlistId: string; items: XtreamSeriesEntry[] }[]
): MatchedSeriesVariant[] {
    const targetTitles = new Set<string>();
    const normMain = normalizeSeriesTitle(target.title).clean;
    if (normMain) targetTitles.add(normMain);
    if (target.originalTitle) {
        const normOrig = normalizeSeriesTitle(target.originalTitle).clean;
        if (normOrig) targetTitles.add(normOrig);
    }
    const targetYear = target.year ?? normalizeSeriesTitle(target.title).year;

    const results: MatchedSeriesVariant[] = [];
    const seen = new Set<string>();

    for (const { playlistId, items } of catalog) {
        for (const item of items) {
            const idStr = String(item.series_id ?? '');
            if (!idStr) continue;

            // Level 1: direct TMDB ID match if provider supplies one.
            const itemTmdb = Number(item.tmdb);
            if (target.tmdbId && Number.isFinite(itemTmdb) && itemTmdb === target.tmdbId) {
                const parsed = normalizeSeriesTitle(item.name);
                const key = `${playlistId}:${idStr}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    results.push({
                        seriesId: idStr,
                        playlistId,
                        title: item.name,
                        variant: parsed.variant,
                    });
                }
                continue;
            }

            // Level 2: normalized title + optional year (+/- 1 year tolerance).
            const parsed = normalizeSeriesTitle(item.name);
            if (!parsed.clean || !targetTitles.has(parsed.clean)) continue;

            const itemYear =
                extractYear(item.releaseDate ?? item.release_date) ?? parsed.year;
            if (
                targetYear &&
                itemYear &&
                Math.abs(targetYear - itemYear) > 1
            ) {
                continue;
            }

            const key = `${playlistId}:${idStr}`;
            if (!seen.has(key)) {
                seen.add(key);
                results.push({
                    seriesId: idStr,
                    playlistId,
                    title: item.name,
                    variant: parsed.variant,
                });
            }
        }
    }

    return results;
}
