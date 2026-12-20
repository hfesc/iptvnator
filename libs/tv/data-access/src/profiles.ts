import { backendUrl } from './backend';

export interface TvProfile {
    id: string;
    name: string;
    emoji?: string;
    colour?: string;
    kids?: boolean;
    hasPin?: boolean;
}

export interface TvProfileSnapshot {
    enabled: boolean;
    revision: number;
    profiles: TvProfile[];
}

function profileHeaders(
    token: string,
    instanceId: string,
    json = false
): Record<string, string> {
    return {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(instanceId ? { 'X-IPTVnator-Instance-Id': instanceId } : {}),
        ...(json ? { 'Content-Type': 'application/json' } : {}),
    };
}

export async function fetchServerProfiles(
    libraryUrl: string,
    token: string,
    instanceId: string,
    signal?: AbortSignal
): Promise<TvProfileSnapshot | null> {
    if (!libraryUrl || !instanceId) return null;
    try {
        const base = backendUrl(libraryUrl);
        const res = await fetch(`${base}/v1/profiles`, {
            signal,
            cache: 'no-store',
            headers: profileHeaders(token, instanceId),
        });
        if (!res.ok) return null;
        const body = (await res.json()) as Partial<TvProfileSnapshot>;
        if (!Array.isArray(body?.profiles)) return null;
        return {
            enabled: body.enabled === true,
            revision: typeof body.revision === 'number' ? body.revision : 0,
            profiles: body.profiles,
        };
    } catch {
        return null;
    }
}

export async function unlockServerProfile(
    libraryUrl: string,
    token: string,
    instanceId: string,
    profileId: string,
    pin: string,
    signal?: AbortSignal
): Promise<{ ok: boolean; error?: string }> {
    if (!libraryUrl || !instanceId) return { ok: false, error: 'No server' };
    try {
        const base = backendUrl(libraryUrl);
        const res = await fetch(
            `${base}/v1/profiles/${encodeURIComponent(profileId)}/unlock`,
            {
                method: 'POST',
                signal,
                headers: profileHeaders(token, instanceId, true),
                body: JSON.stringify({ pin }),
            }
        );
        if (res.ok) return { ok: true };
        const body = (await res.json().catch(() => ({}))) as {
            message?: string;
        };
        return { ok: false, error: body.message ?? 'Invalid PIN' };
    } catch {
        return { ok: false, error: 'Could not reach server' };
    }
}
