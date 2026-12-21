export type CatalogSort = 'recent' | 'release' | 'rating' | 'title' | 'provider';
export type CatalogSortPreferences = Record<'movie' | 'series', CatalogSort>;
export function normalizeCatalogSort(value: unknown): CatalogSort {
    return value === 'title' ||
        value === 'provider' ||
        value === 'release' ||
        value === 'rating'
        ? value
        : 'recent';
}
export function extractReleaseYear(
    raw: Record<string, unknown> | undefined,
    title = ''
): number {
    const candidates = [
        raw?.['releaseDate'],
        raw?.['release_date'],
        raw?.['year'],
        title,
    ];
    for (const c of candidates) {
        if (c === undefined || c === null) continue;
        const m = String(c).match(/\b(19\d{2}|20\d{2})\b/);
        if (m) {
            const y = Number.parseInt(m[1], 10);
            if (y >= 1920 && y <= 2035) return y;
        }
    }
    return 0;
}
export function extractRawRating(
    raw: Record<string, unknown> | undefined
): number {
    if (!raw) return 0;
    const parse = (v: unknown) => {
        if (typeof v === 'number' && Number.isFinite(v)) return v;
        if (typeof v === 'string') {
            const n = Number.parseFloat(v.trim().replace(',', '.'));
            if (Number.isFinite(n)) return n;
        }
        return 0;
    };
    const r10 = parse(raw['rating'] ?? raw['imdb_rating']);
    if (r10 > 0 && r10 <= 10) return r10;
    const r5 = parse(raw['rating_5based']);
    if (r5 > 0 && r5 <= 5) return r5 * 2;
    return 0;
}
const collator = new Intl.Collator(undefined, {
    numeric: true,
    sensitivity: 'base',
});
/** Explicit ordinal tie-break: Chromium 68 does not guarantee stable Array.sort. */
export function sortCatalog<
    T extends {
        title: string;
        addedAt?: number;
        releaseYear?: number;
        rating?: number;
    },
>(items: T[], sort: CatalogSort): T[] {
    if (sort === 'provider') return items;
    return items
        .map((item, index) => ({ item, index }))
        .sort((a, b) => {
            let order = 0;
            if (sort === 'title') {
                order = collator.compare(a.item.title, b.item.title);
            } else if (sort === 'release') {
                order =
                    (b.item.releaseYear || 0) - (a.item.releaseYear || 0) ||
                    (b.item.addedAt || 0) - (a.item.addedAt || 0);
            } else if (sort === 'rating') {
                order =
                    (b.item.rating || 0) - (a.item.rating || 0) ||
                    (b.item.releaseYear || 0) - (a.item.releaseYear || 0);
            } else {
                order = (b.item.addedAt || 0) - (a.item.addedAt || 0);
            }
            return order || a.index - b.index;
        })
        .map(({ item }) => item);
}
