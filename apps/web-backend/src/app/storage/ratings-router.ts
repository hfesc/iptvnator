import { Router } from 'express';
import type { ServerStorage } from './server-storage';

interface RatingsResult {
    imdb?: string;
    rottenTomatoes?: string;
    metacritic?: string;
}

interface CacheEntry {
    fetchedAt: number;
    data: RatingsResult;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const TV_SETTINGS_KEY = 'client:tv-settings';

function readOmdbKey(storage: ServerStorage): string {
    const envKey = (process.env['OMDB_API_KEY'] ?? '').trim();
    if (envKey) return envKey;
    try {
        const row = storage.database.sqlite
            .prepare('SELECT value FROM app_state WHERE key = ?')
            .get(TV_SETTINGS_KEY) as { value?: string } | undefined;
        if (row?.value) {
            const parsed = JSON.parse(row.value) as { omdbApiKey?: string };
            if (typeof parsed.omdbApiKey === 'string' && parsed.omdbApiKey.trim()) {
                return parsed.omdbApiKey.trim();
            }
        }
    } catch {
        // Ignore malformed state
    }
    return '';
}

export function createRatingsRouter(storage: ServerStorage): Router {
    const router = Router();
    const cache = new Map<string, CacheEntry>();

    router.get('/ratings', async (req, res) => {
        const title = String(req.query['title'] ?? '').trim();
        const year = String(req.query['year'] ?? '').trim();
        const kind = String(req.query['kind'] ?? 'movie').trim();
        const imdbId = String(req.query['imdbId'] ?? '').trim();

        if (!title && !imdbId) {
            res.json({});
            return;
        }

        const apiKey = readOmdbKey(storage);
        if (!apiKey) {
            res.json({});
            return;
        }

        const cacheKey = `${imdbId || title.toLowerCase()}|${year}|${kind}`;
        const cached = cache.get(cacheKey);
        if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
            res.json(cached.data);
            return;
        }

        try {
            const url = new URL('https://www.omdbapi.com/');
            url.searchParams.set('apikey', apiKey);
            if (imdbId) {
                url.searchParams.set('i', imdbId);
            } else {
                url.searchParams.set('t', title);
                if (year && /^\d{4}$/.test(year)) url.searchParams.set('y', year);
                if (kind === 'movie' || kind === 'series') {
                    url.searchParams.set('type', kind);
                }
            }
            const resp = await fetch(url.toString(), {
                signal: AbortSignal.timeout(5000),
            });
            if (!resp.ok) {
                res.json({});
                return;
            }
            const json = (await resp.json()) as {
                Response?: string;
                imdbRating?: string;
                Metascore?: string;
                Ratings?: { Source?: string; Value?: string }[];
            };
            if (json.Response === 'False') {
                cache.set(cacheKey, { fetchedAt: Date.now(), data: {} });
                res.json({});
                return;
            }
            const rt = (json.Ratings ?? []).find(
                (r) => r.Source === 'Rotten Tomatoes'
            )?.Value;
            const data: RatingsResult = {
                ...(json.imdbRating && json.imdbRating !== 'N/A'
                    ? { imdb: json.imdbRating }
                    : {}),
                ...(rt && rt !== 'N/A' ? { rottenTomatoes: rt } : {}),
                ...(json.Metascore && json.Metascore !== 'N/A'
                    ? { metacritic: json.Metascore }
                    : {}),
            };
            cache.set(cacheKey, { fetchedAt: Date.now(), data });
            res.json(data);
        } catch {
            res.json({});
        }
    });

    return router;
}
