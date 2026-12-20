import { backendUrl } from './backend';

export interface HostBenchmarkResult {
    host: string;
    ok: boolean;
    authOk: boolean;
    httpStatus: number;
    latencyMs: number;
    error?: string;
}

export interface HostBenchmarkResponse {
    bestHost: string | null;
    results: HostBenchmarkResult[];
}

export function parseMirrorHosts(primaryUrl: string, mirrorsRaw: string): string[] {
    const parts = [
        primaryUrl,
        ...mirrorsRaw.split(/[\n,;]+/g),
    ]
        .map((s) => s.trim())
        .filter(Boolean);
    return Array.from(new Set(parts)).slice(0, 10);
}

export async function benchmarkHosts(params: {
    serverUrl?: string;
    token?: string;
    hosts: string[];
    username?: string;
    password?: string;
    signal?: AbortSignal;
}): Promise<HostBenchmarkResponse> {
    const { serverUrl, token, hosts, username, password, signal } = params;
    if (!hosts.length) return { bestHost: null, results: [] };

    if (serverUrl) {
        const base = backendUrl(serverUrl);
        const res = await fetch(`${base}/v1/sources/benchmark`, {
            method: 'POST',
            signal,
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ hosts, username, password }),
        });
        if (res.ok) {
            return (await res.json()) as HostBenchmarkResponse;
        }
    }

    // Fallback: direct client-side timing when no backend server is configured.
    const results = await Promise.all(
        hosts.map(async (rawHost): Promise<HostBenchmarkResult> => {
            const start = Date.now();
            const host = /^https?:\/\//i.test(rawHost)
                ? rawHost.replace(/\/+$/, '')
                : `http://${rawHost.replace(/\/+$/, '')}`;
            const url =
                username && password
                    ? `${host}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`
                    : host;
            try {
                const res = await fetch(url, { signal });
                const latencyMs = Date.now() - start;
                let authOk = !(username && password) && res.ok;
                if (username && password && res.ok) {
                    try {
                        const json = (await res.json()) as {
                            user_info?: { auth?: number | string };
                        };
                        authOk =
                            json?.user_info?.auth === 1 ||
                            json?.user_info?.auth === '1';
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
        })
    );

    results.sort((a, b) => {
        const scoreA = a.ok && a.authOk ? 2 : a.ok ? 1 : 0;
        const scoreB = b.ok && b.authOk ? 2 : b.ok ? 1 : 0;
        if (scoreB !== scoreA) return scoreB - scoreA;
        return a.latencyMs - b.latencyMs;
    });
    const best =
        results.find((r) => r.ok && r.authOk) ?? results.find((r) => r.ok);
    return { bestHost: best?.host ?? null, results };
}
