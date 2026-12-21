import type { Media } from './index';
import { parseTitleVariant } from './title-variants';

export interface ExternalRatings {
    imdb?: string;
    rottenTomatoes?: string;
    metacritic?: string;
}

const STORAGE_KEY = 'iptvnator.tv.ratings.v1';
const memoryCache = new Map<string, ExternalRatings>();
let hydrated = false;

function ratingsKey(item: Pick<Media, 'kind' | 'title'>): string {
    return `${item.kind}:${parseTitleVariant(item.title).normalizedKey}`;
}

interface SimpleStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

function getStorage(): SimpleStorage | undefined {
    try {
        const g = (
            typeof self !== 'undefined' ? self : undefined
        ) as { localStorage?: SimpleStorage } | undefined;
        return g?.localStorage;
    } catch {
        return undefined;
    }
}

function hydrate() {
    const store = getStorage();
    if (hydrated || !store) return;
    hydrated = true;
    try {
        const raw = store.getItem(STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as Record<string, ExternalRatings>;
        for (const [k, v] of Object.entries(parsed)) {
            if (v && (v.imdb || v.rottenTomatoes || v.metacritic)) {
                memoryCache.set(k, v);
            }
        }
    } catch {
        // Ignore malformed cache
    }
}

export function getCachedRatings(
    item: Pick<Media, 'kind' | 'title'>
): ExternalRatings | undefined {
    hydrate();
    return memoryCache.get(ratingsKey(item));
}

export function setCachedRatings(
    item: Pick<Media, 'kind' | 'title'>,
    ratings: ExternalRatings
): void {
    hydrate();
    if (!ratings.imdb && !ratings.rottenTomatoes && !ratings.metacritic) return;
    memoryCache.set(ratingsKey(item), ratings);
    const store = getStorage();
    if (!store) return;
    try {
        const entries = Array.from(memoryCache.entries()).slice(-300);
        const serialized: Record<string, ExternalRatings> = {};
        for (const [k, v] of entries) {
            serialized[k] = v;
        }
        store.setItem(STORAGE_KEY, JSON.stringify(serialized));
    } catch {
        // Ignore quota errors
    }
}
