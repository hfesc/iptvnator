import express, { Router, type Request, type Response } from 'express';
import { Readable } from 'node:stream';
import type { ServerStorage } from './server-storage';

export interface CustomSourceItem {
    title: string;
    group: string;
    logo?: string;
    driveId?: string;
    url?: string;
}

export interface CustomSourceCatalog {
    slug: string;
    title: string;
    updatedAt: number;
    items: CustomSourceItem[];
}

const KEY_PREFIX = 'server:custom-source:';
const TV_SETTINGS_KEY = 'client:tv-settings';
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,80}$/;

function sanitizeAttr(value: string): string {
    return value.replace(/["\r\n]+/g, ' ').trim();
}

function readGdriveCredentials(storage: ServerStorage): {
    apiKey: string;
    accessToken: string;
} {
    let apiKey = (process.env['GOOGLE_DRIVE_API_KEY'] ?? '').trim();
    let accessToken = (process.env['GOOGLE_DRIVE_ACCESS_TOKEN'] ?? '').trim();
    try {
        const raw = storage.playlists.getAppState(TV_SETTINGS_KEY);
        if (raw) {
            const parsed = JSON.parse(raw) as {
                gdriveApiKey?: string;
                gdriveAccessToken?: string;
            };
            if (!apiKey && typeof parsed.gdriveApiKey === 'string') {
                apiKey = parsed.gdriveApiKey.trim();
            }
            if (!accessToken && typeof parsed.gdriveAccessToken === 'string') {
                accessToken = parsed.gdriveAccessToken.trim();
            }
        }
    } catch {
        // Ignore malformed settings
    }
    return { apiKey, accessToken };
}

function resolvePublicOrigin(req: Request): string {
    const proto = (req.get('x-forwarded-proto') || req.protocol || 'http')
        .split(',')[0]
        .trim();
    const host = (req.get('x-forwarded-host') || req.get('host') || 'localhost')
        .split(',')[0]
        .trim();
    return `${proto}://${host}`;
}

export function createCustomSourcesAdminRouter(storage: ServerStorage): Router {
    const router = Router();
    const json = express.json({ limit: '4mb' });

    router.get('/custom/sources', (_req, res) => {
        const rows = storage.database.sqlite
            .prepare('SELECT key, value FROM app_state WHERE key LIKE ?')
            .all(`${KEY_PREFIX}%`) as { key: string; value: string }[];
        const sources = rows
            .map((row) => {
                try {
                    const parsed = JSON.parse(row.value) as CustomSourceCatalog;
                    return {
                        slug: parsed.slug,
                        title: parsed.title,
                        count: parsed.items?.length ?? 0,
                        updatedAt: parsed.updatedAt,
                    };
                } catch {
                    return null;
                }
            })
            .filter(Boolean);
        res.json({ sources });
    });

    router.put('/custom/sources/:slug', json, (req, res) => {
        const slug = String(req.params['slug'] ?? '').trim().toLowerCase();
        if (!SLUG_RE.test(slug)) {
            res.status(400).json({ message: 'Invalid custom source slug.' });
            return;
        }
        const title = String(req.body?.title ?? slug).trim();
        const rawItems = Array.isArray(req.body?.items)
            ? (req.body.items as CustomSourceItem[])
            : [];
        const items: CustomSourceItem[] = [];
        for (const entry of rawItems) {
            if (!entry || typeof entry.title !== 'string') continue;
            const driveId =
                typeof entry.driveId === 'string' && DRIVE_ID_RE.test(entry.driveId.trim())
                    ? entry.driveId.trim()
                    : undefined;
            const url =
                typeof entry.url === 'string' && /^https?:\/\//i.test(entry.url.trim())
                    ? entry.url.trim()
                    : undefined;
            if (!driveId && !url) continue;
            items.push({
                title: entry.title.trim(),
                group: String(entry.group ?? title).trim() || title,
                ...(typeof entry.logo === 'string' && entry.logo.trim()
                    ? { logo: entry.logo.trim() }
                    : {}),
                ...(driveId ? { driveId } : {}),
                ...(url ? { url } : {}),
            });
        }
        const catalog: CustomSourceCatalog = {
            slug,
            title,
            updatedAt: Date.now(),
            items,
        };
        storage.playlists.setAppState(
            `${KEY_PREFIX}${slug}`,
            JSON.stringify(catalog)
        );
        res.json({
            slug,
            title,
            count: items.length,
            m3uPath: `/api/custom/${slug}.m3u`,
        });
    });

    return router;
}

export function createCustomSourcesPlaybackRouter(
    storage: ServerStorage,
    accessToken?: string
): Router {
    const router = Router();

    const checkToken = (req: Request, res: Response): boolean => {
        if (!accessToken) return true;
        const provided = String(req.query['token'] ?? '').trim();
        const auth = String(req.get('authorization') ?? '');
        const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
        if (provided === accessToken || bearer === accessToken) return true;
        res.status(401).json({ message: 'Missing or invalid token.' });
        return false;
    };

    router.get('/custom/:slug.m3u', (req, res) => {
        if (!checkToken(req, res)) return;
        const slug = String(req.params['slug'] ?? '').trim().toLowerCase();
        if (!SLUG_RE.test(slug)) {
            res.status(400).send('Invalid slug');
            return;
        }
        const raw = storage.playlists.getAppState(`${KEY_PREFIX}${slug}`);
        if (!raw) {
            res.status(404).send('Custom source not found');
            return;
        }
        const catalog = JSON.parse(raw) as CustomSourceCatalog;
        const origin = resolvePublicOrigin(req);
        const tokenQs = accessToken
            ? `?token=${encodeURIComponent(accessToken)}`
            : '';

        const lines: string[] = ['#EXTM3U'];
        for (const item of catalog.items) {
            const logoAttr = item.logo
                ? ` tvg-logo="${sanitizeAttr(item.logo)}"`
                : '';
            const groupAttr = ` group-title="${sanitizeAttr(item.group || catalog.title)}"`;
            lines.push(
                `#EXTINF:-1${logoAttr}${groupAttr},${sanitizeAttr(item.title)}`
            );
            if (item.driveId) {
                lines.push(
                    `${origin}/api/custom/stream/gdrive/${encodeURIComponent(item.driveId)}${tokenQs}`
                );
            } else if (item.url) {
                lines.push(item.url);
            }
        }
        res.set('Cache-Control', 'no-store')
            .type('audio/x-mpegurl; charset=utf-8')
            .send(lines.join('\n') + '\n');
    });

    const streamDriveFile = async (
        req: Request,
        res: Response,
        rawFileId: string
    ) => {
        const fileId = rawFileId.replace(/\.[a-z0-9]{2,5}$/i, '').trim();
        if (!DRIVE_ID_RE.test(fileId)) {
            res.status(400).json({ message: 'Invalid Google Drive fileId.' });
            return;
        }
        const { apiKey, accessToken: gdriveToken } =
            readGdriveCredentials(storage);
        const range = req.get('range');
        const upstreamHeaders: Record<string, string> = {
            'User-Agent': 'Mozilla/5.0',
            ...(range ? { Range: range } : {}),
            ...(gdriveToken ? { Authorization: `Bearer ${gdriveToken}` } : {}),
        };

        const targetUrl = gdriveToken
            ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
            : apiKey
              ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&key=${encodeURIComponent(apiKey)}`
              : `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;

        const abort = new AbortController();
        req.on('close', () => abort.abort());

        try {
            const upstream = await fetch(targetUrl, {
                headers: upstreamHeaders,
                redirect: 'follow',
                signal: abort.signal,
            });
            if (!upstream.ok && upstream.status !== 206) {
                res.status(upstream.status).json({
                    message: `Google Drive returned HTTP ${upstream.status}`,
                });
                return;
            }
            const ct = upstream.headers.get('content-type') || 'video/mp4';
            if (ct.includes('text/html')) {
                res.status(502).json({
                    message:
                        'Google Drive returned HTML (quota exceeded or file not public). Configure GOOGLE_DRIVE_API_KEY or OAuth token.',
                });
                return;
            }
            res.status(upstream.status);
            res.set(
                'Content-Type',
                ct.startsWith('application/octet-stream') ? 'video/mp4' : ct
            );
            res.set(
                'Accept-Ranges',
                upstream.headers.get('accept-ranges') || 'bytes'
            );
            const cl = upstream.headers.get('content-length');
            if (cl) res.set('Content-Length', cl);
            const cr = upstream.headers.get('content-range');
            if (cr) res.set('Content-Range', cr);

            if (!upstream.body) {
                res.end();
                return;
            }
            const nodeStream = Readable.fromWeb(
                upstream.body as unknown as import('node:stream/web').ReadableStream
            );
            nodeStream.on('error', () => {
                if (!res.headersSent) res.status(502).end();
                else res.end();
            });
            nodeStream.pipe(res);
        } catch (err) {
            if (!abort.signal.aborted && !res.headersSent) {
                res.status(502).json({
                    message: `Drive stream proxy error: ${String(err)}`,
                });
            }
        }
    };

    router.get('/custom/stream/gdrive/:fileId', async (req, res) => {
        if (!checkToken(req, res)) return;
        await streamDriveFile(req, res, String(req.params['fileId'] ?? ''));
    });

    // Mini Xtream Codes API so custom catalogs appear natively in the Series tab
    // with structured Seasons, Episodes, Continue Watching, and Autoplay.
    function buildXtreamSeries(catalog: CustomSourceCatalog) {
        const seriesMap = new Map<
            string,
            {
                id: number;
                name: string;
                cover: string;
                categoryId: string;
                episodes: Record<
                    string,
                    {
                        id: string;
                        episode_num: number;
                        title: string;
                        container_extension: string;
                        direct_source: string;
                        season: number;
                        info: { movie_image: string };
                    }[]
                >;
            }
        >();
        let nextId = 1;
        let nextEpId = 1001;
        for (const item of catalog.items) {
            if (!item.driveId) continue;
            const epMatch = item.title.match(/S(\d{1,2})E(\d{1,3})/i);
            const seasonNum = epMatch ? Number.parseInt(epMatch[1], 10) : 1;
            const epNum = epMatch ? Number.parseInt(epMatch[2], 10) : 1;
            const isLeg = /\[legendado\]/i.test(item.title);
            const baseShow = (item.group.split('·')[0] || catalog.title).trim();
            const seriesName = isLeg ? `${baseShow} [L]` : baseShow;
            let entry = seriesMap.get(seriesName);
            if (!entry) {
                entry = {
                    id: nextId++,
                    name: seriesName,
                    cover: item.logo || '',
                    categoryId: '1',
                    episodes: {},
                };
                seriesMap.set(seriesName, entry);
            }
            const epTitle = item.title
                .replace(/^.*?S\d{1,2}E\d{1,3}\s*[-–]\s*/i, '')
                .replace(/\s*\[(legendado|dublado|original)\]\s*$/i, '')
                .trim();
            const sKey = String(seasonNum);
            if (!entry.episodes[sKey]) entry.episodes[sKey] = [];
            entry.episodes[sKey].push({
                id: String(nextEpId++),
                episode_num: epNum,
                title: epTitle || `Episódio ${epNum}`,
                container_extension: 'gdrive',
                direct_source: `https://drive.google.com/file/d/${encodeURIComponent(item.driveId)}/preview`,
                season: seasonNum,
                info: { movie_image: item.logo || '' },
            });
        }
        return Array.from(seriesMap.values());
    }

    router.get('/custom/xtream/:slug/player_api.php', (req, res) => {
        const pass = String(req.query['password'] ?? '').trim();
        if (accessToken && pass !== accessToken) {
            res.status(401).json({ user_info: { auth: 0 } });
            return;
        }
        const slug = String(req.params['slug'] ?? '').trim().toLowerCase();
        const raw = SLUG_RE.test(slug)
            ? storage.playlists.getAppState(`${KEY_PREFIX}${slug}`)
            : null;
        if (!raw) {
            res.status(404).json({ message: 'Custom source not found' });
            return;
        }
        const catalog = JSON.parse(raw) as CustomSourceCatalog;
        const action = String(req.query['action'] ?? '').trim();
        const seriesList = buildXtreamSeries(catalog);

        if (!action) {
            res.json({
                user_info: {
                    username: String(req.query['username'] ?? 'iptv'),
                    status: 'Active',
                    auth: 1,
                    exp_date: '2099999999',
                    max_connections: '10',
                },
                server_info: {
                    url: req.get('host') || 'iptv.hfesc.dev',
                    port: '443',
                    https_port: '443',
                    server_protocol: 'https',
                },
            });
            return;
        }
        if (
            action === 'get_live_categories' ||
            action === 'get_live_streams' ||
            action === 'get_vod_categories' ||
            action === 'get_vod_streams'
        ) {
            res.json([]);
            return;
        }
        if (action === 'get_series_categories') {
            res.json([{ category_id: '1', category_name: catalog.title }]);
            return;
        }
        if (action === 'get_series') {
            res.json(
                seriesList.map((s) => ({
                    num: s.id,
                    name: s.name,
                    series_id: s.id,
                    cover: s.cover,
                    plot: '',
                    cast: '',
                    director: '',
                    genre: 'Reality',
                    releaseDate: '2022',
                    rating: '8.0',
                    rating_5based: 4,
                    category_id: s.categoryId,
                }))
            );
            return;
        }
        if (action === 'get_series_info') {
            const sid = Number.parseInt(
                String(req.query['series_id'] ?? '0'),
                10
            );
            const found = seriesList.find((s) => s.id === sid);
            if (!found) {
                res.json({ seasons: [], info: {}, episodes: {} });
                return;
            }
            const seasons = Object.keys(found.episodes)
                .map((n) => Number.parseInt(n, 10))
                .sort((a, b) => a - b)
                .map((season_number) => ({
                    season_number,
                    name: `Temporada ${season_number}`,
                    episode_count: found.episodes[String(season_number)].length,
                }));
            res.json({
                seasons,
                info: {
                    name: found.name,
                    cover: found.cover,
                    category_id: found.categoryId,
                    releaseDate: '2022',
                },
                episodes: found.episodes,
            });
            return;
        }
        res.json([]);
    });

    router.get(
        '/custom/xtream/:slug/series/:user/:pass/:fileId',
        async (req, res) => {
            const pass = String(req.params['pass'] ?? '').trim();
            if (accessToken && pass !== accessToken) {
                res.status(401).json({ message: 'Invalid password' });
                return;
            }
            await streamDriveFile(req, res, String(req.params['fileId'] ?? ''));
        }
    );

    return router;
}
