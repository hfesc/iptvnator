import express, { Router } from 'express';
import type { ServerStorage } from './server-storage';
import {
    extractYear,
    matchCatalogSeries,
    normalizeSeriesTitle,
    type XtreamSeriesEntry,
} from './series-matcher';

const TRAKT_API = 'https://api.trakt.tv';
const TMDB_API = 'https://api.themoviedb.org/3';
const CATALOG_CACHE_TTL_MS = 30 * 60 * 1000;
const TRAKT_STATE_KEY = 'server:trakt-auth';
const TV_SETTINGS_KEY = 'client:tv-settings';

interface TraktAuthState {
    access_token: string;
    refresh_token?: string;
    expires_at?: number;
}

interface StoredTvSettings {
    tmdb?: { enabled?: boolean; apiKey?: string; language?: string };
    traktClientId?: string;
    traktClientSecret?: string;
}

interface CatalogCacheEntry {
    fetchedAt: number;
    items: XtreamSeriesEntry[];
}

function classifyBucket(airDate: string): 'recent' | 'today' | 'week' | 'upcoming' | null {
    const today = new Date();
    const todayIso = today.toISOString().slice(0, 10);
    const diffDays = Math.round(
        (Date.parse(airDate + 'T00:00:00Z') - Date.parse(todayIso + 'T00:00:00Z')) /
            86_400_000
    );
    if (diffDays < -14 || diffDays > 30) return null;
    if (diffDays < 0) return 'recent';
    if (diffDays === 0) return 'today';
    if (diffDays <= 7) return 'week';
    return 'upcoming';
}

function tmdbHeaders(apiKey: string): Record<string, string> {
    if (apiKey.startsWith('eyJ')) {
        return { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' };
    }
    return { Accept: 'application/json' };
}

function tmdbUrl(path: string, apiKey: string, params: Record<string, string> = {}) {
    const url = new URL(`${TMDB_API}${path}`);
    if (!apiKey.startsWith('eyJ')) url.searchParams.set('api_key', apiKey);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    return url.toString();
}

export function createCalendarRouter(storage: ServerStorage): Router {
    const router = Router();
    const json = express.json({ limit: '512kb' });
    const catalogCache = new Map<string, CatalogCacheEntry>();

    // Ensure series_links cache table exists in SQLite.
    storage.database.sqlite.exec(`
        CREATE TABLE IF NOT EXISTS series_links (
            playlist_id TEXT NOT NULL,
            series_id TEXT NOT NULL,
            tmdb_id INTEGER NOT NULL,
            trakt_id INTEGER,
            title TEXT NOT NULL,
            variant TEXT NOT NULL DEFAULT 'dubbed',
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (playlist_id, series_id)
        );
    `);

    function readTvSettings(): StoredTvSettings {
        try {
            const raw = storage.playlists.getAppState(TV_SETTINGS_KEY);
            return raw ? (JSON.parse(raw) as StoredTvSettings) : {};
        } catch {
            return {};
        }
    }

    function readTraktAuth(): TraktAuthState | null {
        try {
            const raw = storage.playlists.getAppState(TRAKT_STATE_KEY);
            return raw ? (JSON.parse(raw) as TraktAuthState) : null;
        } catch {
            return null;
        }
    }

    async function loadXtreamSeriesCatalogs(): Promise<
        { playlistId: string; items: XtreamSeriesEntry[] }[]
    > {
        const metas = storage.playlists.listMetas();
        const result: { playlistId: string; items: XtreamSeriesEntry[] }[] = [];

        for (const meta of metas) {
            const id = String(meta['_id'] ?? '');
            if (!id) continue;
            const doc = storage.playlists.get(id) as
                | {
                      serverUrl?: string;
                      username?: string;
                      password?: string;
                  }
                | undefined;
            if (!doc?.serverUrl || !doc.username || !doc.password) continue;

            const cached = catalogCache.get(id);
            if (cached && Date.now() - cached.fetchedAt < CATALOG_CACHE_TTL_MS) {
                result.push({ playlistId: id, items: cached.items });
                continue;
            }

            try {
                const base = doc.serverUrl.replace(/\/+$/, '');
                const url = `${base}/player_api.php?username=${encodeURIComponent(doc.username)}&password=${encodeURIComponent(doc.password)}&action=get_series`;
                const res = await fetch(url, {
                    signal: AbortSignal.timeout(15_000),
                });
                if (!res.ok) continue;
                const rows = (await res.json()) as unknown;
                if (Array.isArray(rows)) {
                    const items = rows as XtreamSeriesEntry[];
                    catalogCache.set(id, { fetchedAt: Date.now(), items });
                    result.push({ playlistId: id, items });
                }
            } catch {
                // Skip unreachable playlists without failing the whole calendar.
            }
        }
        return result;
    }

    function readTraktCredentials(): { clientId: string; clientSecret: string } {
        const settings = readTvSettings();
        return {
            clientId:
                settings.traktClientId?.trim() ||
                process.env['TRAKT_CLIENT_ID']?.trim() ||
                '',
            clientSecret:
                settings.traktClientSecret?.trim() ||
                process.env['TRAKT_CLIENT_SECRET']?.trim() ||
                '',
        };
    }

    router.post('/calendar', json, async (req, res) => {
        const settings = readTvSettings();
        const tmdbKey =
            settings.tmdb?.apiKey?.trim() ||
            process.env['TMDB_API_KEY']?.trim() ||
            '';
        const language = settings.tmdb?.language || 'pt-BR';
        const traktAuth = readTraktAuth();
        const { clientId: traktClientId } = readTraktCredentials();

        const tracked = Array.isArray(req.body?.tracked)
            ? (req.body.tracked as {
                  title?: string;
                  year?: string;
                  seriesId?: string;
              }[])
            : [];

        const catalogs = await loadXtreamSeriesCatalogs();
        const items: {
            tmdbId: number;
            traktId?: number;
            seriesTitle: string;
            originalTitle?: string;
            poster?: string;
            season: number;
            episode: number;
            episodeTitle: string;
            airDate: string;
            bucket: 'recent' | 'today' | 'week' | 'upcoming';
            source: 'tmdb' | 'trakt';
            matches: {
                seriesId: string;
                playlistId: string;
                title: string;
                variant: 'dubbed' | 'subtitled';
                available: boolean;
            }[];
        }[] = [];

        // 1. Trakt personal calendar if connected.
        if (traktAuth?.access_token && traktClientId) {
            try {
                const startDate = new Date(Date.now() - 7 * 86_400_000)
                    .toISOString()
                    .slice(0, 10);
                const tr = await fetch(
                    `${TRAKT_API}/calendars/my/shows/${startDate}/37`,
                    {
                        headers: {
                            Authorization: `Bearer ${traktAuth.access_token}`,
                            'trakt-api-version': '2',
                            'trakt-api-key': traktClientId,
                        },
                        signal: AbortSignal.timeout(10_000),
                    }
                );
                if (tr.ok) {
                    const rows = (await tr.json()) as {
                        first_aired?: string;
                        episode?: {
                            season?: number;
                            number?: number;
                            title?: string;
                        };
                        show?: {
                            title?: string;
                            year?: number;
                            ids?: { tmdb?: number; trakt?: number };
                        };
                    }[];
                    for (const row of rows) {
                        const airDate = row.first_aired?.slice(0, 10);
                        if (!airDate || !row.show?.title || !row.episode) continue;
                        const bucket = classifyBucket(airDate);
                        if (!bucket) continue;
                        const tmdbId = row.show.ids?.tmdb ?? 0;
                        const matches = matchCatalogSeries(
                            {
                                tmdbId,
                                title: row.show.title,
                                year: row.show.year ?? null,
                            },
                            catalogs
                        ).map((m) => ({ ...m, available: bucket === 'recent' || bucket === 'today' }));
                        items.push({
                            tmdbId,
                            traktId: row.show.ids?.trakt,
                            seriesTitle: row.show.title,
                            season: row.episode.season ?? 1,
                            episode: row.episode.number ?? 1,
                            episodeTitle: row.episode.title ?? '',
                            airDate,
                            bucket,
                            source: 'trakt',
                            matches,
                        });
                    }
                }
            } catch {
                // Fall through to TMDB tracked series.
            }
        }

        // 2. TMDB calendar for tracked series from TV favorites/history.
        if (tmdbKey && tracked.length > 0) {
            const seenTmdb = new Set<number>(items.map((i) => i.tmdbId).filter(Boolean));
            const uniqueTracked = tracked.slice(0, 20);

            for (const entry of uniqueTracked) {
                if (!entry.title) continue;
                const parsed = normalizeSeriesTitle(entry.title);
                if (!parsed.clean) continue;
                const year = extractYear(entry.year) ?? parsed.year;

                try {
                    const searchRes = await fetch(
                        tmdbUrl('/search/tv', tmdbKey, {
                            query: parsed.clean,
                            language,
                            ...(year ? { first_air_date_year: String(year) } : {}),
                        }),
                        {
                            headers: tmdbHeaders(tmdbKey),
                            signal: AbortSignal.timeout(8_000),
                        }
                    );
                    if (!searchRes.ok) continue;
                    const searchData = (await searchRes.json()) as {
                        results?: {
                            id: number;
                            name?: string;
                            original_name?: string;
                            first_air_date?: string;
                            poster_path?: string;
                        }[];
                    };
                    const hit = searchData.results?.[0];
                    if (!hit?.id || seenTmdb.has(hit.id)) continue;
                    seenTmdb.add(hit.id);

                    const detailRes = await fetch(
                        tmdbUrl(`/tv/${hit.id}`, tmdbKey, { language }),
                        {
                            headers: tmdbHeaders(tmdbKey),
                            signal: AbortSignal.timeout(8_000),
                        }
                    );
                    if (!detailRes.ok) continue;
                    const detail = (await detailRes.json()) as {
                        id: number;
                        name?: string;
                        original_name?: string;
                        first_air_date?: string;
                        poster_path?: string;
                        next_episode_to_air?: {
                            season_number: number;
                            episode_number: number;
                            name?: string;
                            air_date?: string;
                        } | null;
                        last_episode_to_air?: {
                            season_number: number;
                            episode_number: number;
                            name?: string;
                            air_date?: string;
                        } | null;
                    };

                    const candidates = [
                        detail.last_episode_to_air,
                        detail.next_episode_to_air,
                    ].filter(
                        (
                            ep
                        ): ep is NonNullable<
                            typeof detail.next_episode_to_air
                        > => Boolean(ep?.air_date)
                    );

                    const matches = matchCatalogSeries(
                        {
                            tmdbId: detail.id,
                            title: detail.name ?? entry.title,
                            originalTitle: detail.original_name,
                            year: extractYear(detail.first_air_date),
                        },
                        catalogs
                    );

                    for (const ep of candidates) {
                        if (!ep.air_date) continue;
                        const bucket = classifyBucket(ep.air_date);
                        if (!bucket) continue;
                        items.push({
                            tmdbId: detail.id,
                            seriesTitle: detail.name ?? entry.title,
                            originalTitle: detail.original_name,
                            poster: detail.poster_path
                                ? `https://image.tmdb.org/t/p/w342${detail.poster_path}`
                                : undefined,
                            season: ep.season_number,
                            episode: ep.episode_number,
                            episodeTitle: ep.name ?? '',
                            airDate: ep.air_date,
                            bucket,
                            source: 'tmdb',
                            matches: matches.map((m) => ({
                                ...m,
                                available: bucket === 'recent' || bucket === 'today',
                            })),
                        });
                    }
                } catch {
                    // Continue with remaining tracked series.
                }
            }
        }

        items.sort((a, b) => a.airDate.localeCompare(b.airDate));
        res.set('Cache-Control', 'no-store').json({
            generatedAt: new Date().toISOString(),
            traktConnected: Boolean(traktAuth?.access_token),
            tmdbConfigured: Boolean(tmdbKey),
            items,
        });
    });

    router.post('/trakt/device-code', json, async (_req, res) => {
        const { clientId } = readTraktCredentials();
        if (!clientId) {
            res.status(400).json({
                error: 'Informe o Trakt Client ID e Client Secret no painel de configuração (ou via env TRAKT_CLIENT_ID).',
                message:
                    'Informe o Trakt Client ID e Client Secret no painel de configuração.',
            });
            return;
        }
        const response = await fetch(`${TRAKT_API}/oauth/device/code`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ client_id: clientId }),
            signal: AbortSignal.timeout(10_000),
        });
        const body = await response.json();
        res.status(response.status).json(body);
    });

    router.post('/trakt/poll', json, async (req, res) => {
        const { clientId, clientSecret } = readTraktCredentials();
        const deviceCode = String(
            req.body?.deviceCode ?? req.body?.device_code ?? ''
        );
        if (!clientId || !clientSecret || !deviceCode) {
            res.status(400).json({ status: 'expired' });
            return;
        }
        const response = await fetch(`${TRAKT_API}/oauth/device/token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                code: deviceCode,
                client_id: clientId,
                client_secret: clientSecret,
            }),
            signal: AbortSignal.timeout(10_000),
        });
        if (response.status === 400) {
            res.json({ status: 'pending' });
            return;
        }
        if (response.ok) {
            const token = (await response.json()) as {
                access_token: string;
                refresh_token?: string;
                expires_in?: number;
            };
            storage.playlists.setAppState(
                TRAKT_STATE_KEY,
                JSON.stringify({
                    access_token: token.access_token,
                    refresh_token: token.refresh_token,
                    expires_at: token.expires_in
                        ? Date.now() + token.expires_in * 1000
                        : undefined,
                })
            );
            res.json({ status: 'connected' });
            return;
        }
        res.json({ status: 'expired' });
    });

    return router;
}
