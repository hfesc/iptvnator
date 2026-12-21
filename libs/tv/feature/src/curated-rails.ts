import {
    type Media,
    type TvLanguage,
    tvText,
    unifyMediaVariants,
} from '@iptvnator/tv/util';

export interface CuratedRail {
    id: string;
    title: string;
    items: Media[];
}

function parseNumeric(value: unknown): number {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
        const cleaned = value.trim().replace(',', '.');
        const parsed = Number.parseFloat(cleaned);
        if (Number.isFinite(parsed)) return parsed;
    }
    return 0;
}

export function extractRating(item: Media): number {
    if (typeof item.metadata?.rating === 'number' && item.metadata.rating > 0) {
        return Math.min(10, item.metadata.rating);
    }
    const raw = item.raw || {};
    const r10 = parseNumeric(raw['rating'] ?? raw['imdb_rating']);
    if (r10 > 0 && r10 <= 10) return r10;
    const r5 = parseNumeric(raw['rating_5based']);
    if (r5 > 0 && r5 <= 5) return r5 * 2;
    return 0;
}

export function extractYear(item: Media): number {
    const candidates = [
        item.metadata?.year,
        item.year,
        typeof item.raw?.['releaseDate'] === 'string'
            ? item.raw['releaseDate']
            : undefined,
        typeof item.raw?.['year'] === 'string' ||
        typeof item.raw?.['year'] === 'number'
            ? String(item.raw['year'])
            : undefined,
        item.title,
    ];
    for (const candidate of candidates) {
        if (!candidate) continue;
        const match = String(candidate).match(/\b(19\d{2}|20\d{2})\b/);
        if (match) {
            const year = Number.parseInt(match[1], 10);
            if (year >= 1950 && year <= 2030) return year;
        }
    }
    return 0;
}

function dedupe(items: Media[]): Media[] {
    const seen = new Set<string>();
    const result: Media[] = [];
    for (const item of items) {
        if (!seen.has(item.id)) {
            seen.add(item.id);
            result.push(item);
        }
    }
    return result;
}

function normalizeLookupTitle(title: string): string {
    return title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function trendingRankFor(
    item: Media,
    trendingRanks?: Map<string, number>
): number {
    if (!trendingRanks || trendingRanks.size === 0) return Infinity;
    const tmdbId = item.metadata?.tmdbId ?? item.raw?.['tmdb_id'];
    if (tmdbId) {
        const byId = trendingRanks.get(`id:${String(tmdbId)}`);
        if (byId !== undefined) return byId;
    }
    const byTitle = trendingRanks.get(normalizeLookupTitle(item.title));
    return byTitle ?? Infinity;
}

export function pickPopular(
    items: Media[],
    limit = 16,
    trendingRanks?: Map<string, number>
): Media[] {
    const unique = dedupe(items);
    return unique
        .map((item, index) => ({
            item,
            index,
            trend: trendingRankFor(item, trendingRanks),
            rating: extractRating(item),
            year: extractYear(item),
            added: item.addedAt || 0,
        }))
        .sort((a, b) => {
            if (a.trend !== b.trend) return a.trend - b.trend;
            if (b.rating !== a.rating) return b.rating - a.rating;
            if (b.year !== a.year) return b.year - a.year;
            if (b.added !== a.added) return b.added - a.added;
            return a.index - b.index;
        })
        .slice(0, limit)
        .map((entry) => entry.item);
}

export function pickNewAdded(items: Media[], limit = 16): Media[] {
    const unique = dedupe(items);
    return unique
        .map((item, index) => ({
            item,
            index,
            added: item.addedAt || 0,
            year: extractYear(item),
        }))
        .sort((a, b) => {
            if (b.added !== a.added) return b.added - a.added;
            if (b.year !== a.year) return b.year - a.year;
            return a.index - b.index;
        })
        .slice(0, limit)
        .map((entry) => entry.item);
}

export function pickLatestReleases(items: Media[], limit = 16): Media[] {
    const unique = dedupe(items);
    const withYear = unique
        .map((item, index) => ({
            item,
            index,
            year: extractYear(item),
            rating: extractRating(item),
            added: item.addedAt || 0,
        }))
        .filter((entry) => entry.year >= 2000);
    if (!withYear.length) return [];
    return withYear
        .sort((a, b) => {
            if (b.year !== a.year) return b.year - a.year;
            if (b.rating !== a.rating) return b.rating - a.rating;
            if (b.added !== a.added) return b.added - a.added;
            return a.index - b.index;
        })
        .slice(0, limit)
        .map((entry) => entry.item);
}

export function buildHomeRails(params: {
    home: Media[];
    favorites: Media[];
    language?: TvLanguage;
}): CuratedRail[] {
    const { home, favorites, language } = params;
    const movies = unifyMediaVariants(home.filter((m) => m.kind === 'movie'));
    const series = unifyMediaVariants(home.filter((m) => m.kind === 'series'));
    const live = home.filter((m) => m.kind === 'live');

    const popularMovies = pickPopular(movies, 16);
    const popularMovieIds = new Set(popularMovies.slice(0, 6).map((m) => m.id));
    const newMovies = pickNewAdded(movies, 24)
        .filter((m) => !popularMovieIds.has(m.id))
        .slice(0, 16);

    const popularSeries = pickPopular(series, 16);
    const popularSeriesIds = new Set(popularSeries.slice(0, 6).map((m) => m.id));
    const newSeries = pickNewAdded(series, 24)
        .filter((m) => !popularSeriesIds.has(m.id))
        .slice(0, 16);

    const favChannels = favorites.filter((m) => m.kind === 'live').slice(0, 10);
    const favMovies = favorites
        .filter((m) => m.kind === 'movie')
        .slice(-14)
        .reverse();
    const favSeries = favorites
        .filter((m) => m.kind === 'series' || m.kind === 'episode')
        .slice(-14)
        .reverse();

    const rails: CuratedRail[] = [
        {
            id: 'popular-movies',
            title: tvText(language, 'rails.popularMovies'),
            items: popularMovies,
        },
        {
            id: 'new-movies',
            title: tvText(language, 'rails.newMovies'),
            items: newMovies.length ? newMovies : pickNewAdded(movies, 16),
        },
        {
            id: 'popular-series',
            title: tvText(language, 'rails.popularSeries'),
            items: popularSeries,
        },
        {
            id: 'new-series',
            title: tvText(language, 'rails.newSeries'),
            items: newSeries.length ? newSeries : pickNewAdded(series, 16),
        },
        {
            id: 'saved-movies',
            title: tvText(language, 'rails.savedMovies'),
            items: favMovies,
        },
        {
            id: 'saved-series',
            title: tvText(language, 'rails.savedSeries'),
            items: favSeries,
        },
        {
            id: 'favorite-channels',
            title: tvText(language, 'rails.favoriteChannels'),
            items: favChannels,
        },
        {
            id: 'catalog-live',
            title: tvText(language, 'rails.liveNow'),
            items: live.slice(0, 16),
        },
    ];

    return rails.filter((rail) => rail.items.length > 0);
}

export function buildCatalogShowcaseRails(
    kind: 'movie' | 'series',
    items: Media[],
    language?: TvLanguage
): CuratedRail[] {
    const unified = unifyMediaVariants(items);
    if (unified.length < 4) return [];
    const popular = pickPopular(unified, 14);
    const popularTop = new Set(popular.slice(0, 4).map((m) => m.id));
    const recent = pickNewAdded(unified, 20)
        .filter((m) => !popularTop.has(m.id))
        .slice(0, 14);
    const releases = pickLatestReleases(unified, 14);

    const rails: CuratedRail[] = [
        {
            id: `${kind}-popular`,
            title: tvText(language, 'rails.popular'),
            items: popular,
        },
        {
            id: `${kind}-new`,
            title: tvText(language, 'rails.newAdded'),
            items: recent.length ? recent : pickNewAdded(items, 14),
        },
        {
            id: `${kind}-releases`,
            title: tvText(language, 'rails.releases'),
            items: releases,
        },
    ];
    return rails.filter((rail) => rail.items.length > 0);
}
