import { Router } from 'express';

export interface HostBenchmarkResult {
    host: string;
    ok: boolean;
    authOk: boolean;
    httpStatus: number;
    latencyMs: number;
    error?: string;
}

const PRIVATE_HOST_PATTERN =
    /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|::1|\[::1\]|172\.(1[6-9]|2\d|3[01])\.)/i;

function normalizeSafeHost(raw: string): string | null {
    try {
        const trimmed = raw.trim();
        if (!trimmed) return null;
        const parsed = new URL(
            /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`
        );
        if (!/^https?:$/.test(parsed.protocol)) return null;
        if (PRIVATE_HOST_PATTERN.test(parsed.hostname)) return null;
        return parsed.origin;
    } catch {
        return null;
    }
}

async function probeHost(
    host: string,
    username?: string,
    password?: string
): Promise<HostBenchmarkResult> {
    const start = Date.now();
    const hasCreds = Boolean(username && password);
    const url = hasCreds
        ? `${host}/player_api.php?username=${encodeURIComponent(username!)}&password=${encodeURIComponent(password!)}`
        : host;

    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(url, {
            method: 'GET',
            signal: controller.signal,
            headers: {
                'User-Agent': 'IPTVnator-TV/1.0',
                Accept: 'application/json,text/plain,*/*',
            },
        });
        clearTimeout(timer);
        const latencyMs = Date.now() - start;
        let authOk = !hasCreds && res.ok;
        if (hasCreds && res.ok) {
            try {
                const json = (await res.json()) as {
                    user_info?: { auth?: number | string; status?: string };
                };
                const authVal = json?.user_info?.auth;
                const status = String(json?.user_info?.status ?? '');
                authOk =
                    (authVal === 1 || authVal === '1') &&
                    (!status || status.toLowerCase() === 'active');
            } catch {
                authOk = false;
            }
        }
        return {
            host,
            ok: res.ok,
            authOk,
            httpStatus: res.status,
            latencyMs,
        };
    } catch (err) {
        return {
            host,
            ok: false,
            authOk: false,
            httpStatus: 0,
            latencyMs: Date.now() - start,
            error: err instanceof Error ? err.message : 'Unreachable',
        };
    }
}

export function createHostBenchmarkRouter(): Router {
    const router = Router();

    router.post('/sources/benchmark', async (req, res) => {
        const body = (req.body ?? {}) as {
            hosts?: unknown;
            username?: unknown;
            password?: unknown;
        };
        const rawHosts = Array.isArray(body.hosts) ? body.hosts : [];
        const uniqueHosts = Array.from(
            new Set(
                rawHosts
                    .map((h) => (typeof h === 'string' ? normalizeSafeHost(h) : null))
                    .filter((h): h is string => Boolean(h))
            )
        ).slice(0, 10);

        if (!uniqueHosts.length) {
            res.status(400).json({
                error: 'Provide at least one valid public HTTP/HTTPS host URL.',
            });
            return;
        }

        const username =
            typeof body.username === 'string' ? body.username.trim() : undefined;
        const password =
            typeof body.password === 'string' ? body.password.trim() : undefined;

        const results = await Promise.all(
            uniqueHosts.map((host) => probeHost(host, username, password))
        );

        results.sort((a, b) => {
            const scoreA = (a.ok && a.authOk ? 2 : a.ok ? 1 : 0);
            const scoreB = (b.ok && b.authOk ? 2 : b.ok ? 1 : 0);
            if (scoreB !== scoreA) return scoreB - scoreA;
            return a.latencyMs - b.latencyMs;
        });

        const best = results.find((r) => r.ok && r.authOk) ?? results.find((r) => r.ok);
        res.json({
            bestHost: best?.host ?? null,
            results,
        });
    });

    return router;
}
