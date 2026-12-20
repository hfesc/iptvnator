import { backendUrl } from './backend';

export interface CalendarMatchedVariant {
    seriesId: string;
    playlistId: string;
    title: string;
    variant: 'dubbed' | 'subtitled';
    available: boolean;
    episodeId?: string;
}

export interface CalendarEpisodeItem {
    tmdbId: number;
    traktId?: number;
    seriesTitle: string;
    originalTitle?: string;
    poster?: string;
    season: number;
    episode: number;
    episodeTitle: string;
    airDate: string; // YYYY-MM-DD
    bucket: 'recent' | 'today' | 'week' | 'upcoming';
    source: 'tmdb' | 'trakt';
    matches: CalendarMatchedVariant[];
}

export interface CalendarResponse {
    generatedAt: string;
    traktConnected: boolean;
    tmdbConfigured: boolean;
    items: CalendarEpisodeItem[];
}

export interface TraktDeviceCode {
    device_code: string;
    user_code: string;
    verification_url: string;
    expires_in: number;
    interval: number;
}

function authHeaders(token: string, json = false): Record<string, string> {
    return {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(json ? { 'Content-Type': 'application/json' } : {}),
    };
}

export async function fetchSeriesCalendar(
    libraryUrl: string,
    token: string,
    trackedTitles: { title: string; year?: string; seriesId?: string }[],
    signal?: AbortSignal
): Promise<CalendarResponse> {
    const base = backendUrl(libraryUrl);
    const res = await fetch(`${base}/v1/calendar`, {
        method: 'POST',
        signal,
        cache: 'no-store',
        headers: authHeaders(token, true),
        body: JSON.stringify({ tracked: trackedTitles }),
    });
    if (!res.ok) throw new Error(`Calendar request failed (${res.status})`);
    return (await res.json()) as CalendarResponse;
}

export async function startTraktDeviceAuth(
    libraryUrl: string,
    token: string,
    signal?: AbortSignal
): Promise<TraktDeviceCode> {
    const base = backendUrl(libraryUrl);
    const res = await fetch(`${base}/v1/trakt/device-code`, {
        method: 'POST',
        signal,
        headers: authHeaders(token, true),
        body: JSON.stringify({}),
    });
    if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {
            message?: string;
        };
        throw new Error(err.message ?? `Trakt auth failed (${res.status})`);
    }
    return (await res.json()) as TraktDeviceCode;
}

export async function pollTraktDeviceAuth(
    libraryUrl: string,
    token: string,
    deviceCode: string,
    signal?: AbortSignal
): Promise<{ status: 'pending' | 'connected' | 'expired'; message?: string }> {
    const base = backendUrl(libraryUrl);
    const res = await fetch(`${base}/v1/trakt/poll`, {
        method: 'POST',
        signal,
        headers: authHeaders(token, true),
        body: JSON.stringify({ deviceCode }),
    });
    if (!res.ok) return { status: 'expired' };
    return (await res.json()) as {
        status: 'pending' | 'connected' | 'expired';
        message?: string;
    };
}
