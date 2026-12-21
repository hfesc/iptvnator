import type {
    ListProfile,
    LiveStreamFormat,
    TvBufferSeconds,
    TvLanguage,
    TvPlayerEngine,
    TvUiFlags,
    UserData,
} from '@iptvnator/tv/util';
import { defaultUiFlags } from '@iptvnator/tv/util';
import { backendUrl } from './backend';

export interface SyncedTvSettings {
    tmdb?: { enabled: boolean; apiKey: string; language: string };
    language?: TvLanguage;
    layout?: 'cinema' | 'shelf';
    epg?: boolean;
    seriesAutoplay?: boolean;
    playerUpNextCard?: boolean;
    playerEngine?: TvPlayerEngine;
    avplayBufferSeconds?: TvBufferSeconds;
    listProfile?: ListProfile;
    liveFormat?: LiveStreamFormat;
    autoSelectLastProfile?: boolean;
    omdbApiKey?: string;
    uiFlags?: Partial<TvUiFlags>;
    updatedAt?: number;
}

const SETTINGS_KEY = 'tv-settings';

function headers(token: string, json = false): Record<string, string> {
    return {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(json ? { 'Content-Type': 'application/json' } : {}),
    };
}

export function extractSyncedSettings(data: UserData): SyncedTvSettings {
    return {
        tmdb: { ...data.tmdb },
        language: data.language,
        layout: data.layout,
        epg: data.epg,
        seriesAutoplay: data.seriesAutoplay,
        playerUpNextCard: data.playerUpNextCard,
        playerEngine: data.playerEngine,
        avplayBufferSeconds: data.avplayBufferSeconds,
        listProfile: data.listProfile,
        liveFormat: data.liveFormat,
        autoSelectLastProfile: data.autoSelectLastProfile,
        omdbApiKey: data.omdbApiKey,
        uiFlags: data.uiFlags ?? defaultUiFlags(),
        updatedAt: Date.now(),
    };
}

export function applySyncedSettings(
    data: UserData,
    remote: SyncedTvSettings
): UserData {
    return {
        ...data,
        ...(remote.tmdb && typeof remote.tmdb === 'object'
            ? {
                  tmdb: {
                      enabled: remote.tmdb.enabled === true,
                      apiKey:
                          typeof remote.tmdb.apiKey === 'string'
                              ? remote.tmdb.apiKey
                              : data.tmdb.apiKey,
                      language:
                          typeof remote.tmdb.language === 'string' &&
                          remote.tmdb.language
                              ? remote.tmdb.language
                              : data.tmdb.language,
                  },
              }
            : {}),
        ...(remote.language === 'en' || remote.language === 'pt-BR'
            ? { language: remote.language }
            : {}),
        ...(remote.layout === 'cinema' || remote.layout === 'shelf'
            ? { layout: remote.layout }
            : {}),
        ...(typeof remote.epg === 'boolean' ? { epg: remote.epg } : {}),
        ...(typeof remote.seriesAutoplay === 'boolean'
            ? { seriesAutoplay: remote.seriesAutoplay }
            : {}),
        ...(typeof remote.playerUpNextCard === 'boolean'
            ? { playerUpNextCard: remote.playerUpNextCard }
            : {}),
        ...(remote.playerEngine === 'auto' ||
        remote.playerEngine === 'avplay' ||
        remote.playerEngine === 'html5'
            ? { playerEngine: remote.playerEngine }
            : {}),
        ...(remote.avplayBufferSeconds === 2 ||
        remote.avplayBufferSeconds === 5 ||
        remote.avplayBufferSeconds === 10
            ? { avplayBufferSeconds: remote.avplayBufferSeconds }
            : {}),
        ...(remote.listProfile === 'optimized' || remote.listProfile === 'full'
            ? { listProfile: remote.listProfile }
            : {}),
        ...(remote.liveFormat === 'auto' ||
        remote.liveFormat === 'm3u8' ||
        remote.liveFormat === 'ts'
            ? { liveFormat: remote.liveFormat }
            : {}),
        ...(typeof remote.autoSelectLastProfile === 'boolean'
            ? { autoSelectLastProfile: remote.autoSelectLastProfile }
            : {}),
        ...(typeof remote.omdbApiKey === 'string'
            ? { omdbApiKey: remote.omdbApiKey }
            : {}),
        ...(remote.uiFlags && typeof remote.uiFlags === 'object'
            ? {
                  uiFlags: {
                      ...defaultUiFlags(),
                      ...(data.uiFlags ?? {}),
                      ...(remote.uiFlags.theme === 'oled' ||
                      remote.uiFlags.theme === 'cinema'
                          ? { theme: remote.uiFlags.theme }
                          : {}),
                      ...(typeof remote.uiFlags.accentColor === 'string' &&
                      /^#[0-9a-f]{3,8}$/i.test(remote.uiFlags.accentColor)
                          ? { accentColor: remote.uiFlags.accentColor }
                          : {}),
                      ...(typeof remote.uiFlags.floatingSidebar === 'boolean'
                          ? { floatingSidebar: remote.uiFlags.floatingSidebar }
                          : {}),
                      ...(typeof remote.uiFlags.topNav === 'boolean'
                          ? { topNav: remote.uiFlags.topNav }
                          : {}),
                      ...(typeof remote.uiFlags.heroBillboard === 'boolean'
                          ? { heroBillboard: remote.uiFlags.heroBillboard }
                          : {}),
                      ...(typeof remote.uiFlags.posterRatings === 'boolean'
                          ? { posterRatings: remote.uiFlags.posterRatings }
                          : {}),
                      ...(typeof remote.uiFlags.unifyVariants === 'boolean'
                          ? { unifyVariants: remote.uiFlags.unifyVariants }
                          : {}),
                      ...(typeof remote.uiFlags.widescreenResume === 'boolean'
                          ? {
                                widescreenResume:
                                    remote.uiFlags.widescreenResume,
                            }
                          : {}),
                  },
              }
            : {}),
    };
}

export async function pullSyncedSettings(
    libraryUrl: string,
    token: string,
    signal?: AbortSignal
): Promise<SyncedTvSettings | null> {
    if (!libraryUrl) return null;
    try {
        const base = backendUrl(libraryUrl);
        const res = await fetch(`${base}/v1/app-state/${SETTINGS_KEY}`, {
            signal,
            cache: 'no-store',
            headers: headers(token),
        });
        if (!res.ok) return null;
        const body = (await res.json()) as { value?: string | null };
        if (!body?.value) return null;
        const parsed = JSON.parse(body.value) as SyncedTvSettings;
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
}

export async function pushSyncedSettings(
    libraryUrl: string,
    token: string,
    settings: SyncedTvSettings,
    signal?: AbortSignal
): Promise<boolean> {
    if (!libraryUrl) return false;
    try {
        const base = backendUrl(libraryUrl);
        const res = await fetch(`${base}/v1/app-state/${SETTINGS_KEY}`, {
            method: 'PUT',
            signal,
            headers: headers(token, true),
            body: JSON.stringify({ value: JSON.stringify(settings) }),
        });
        return res.ok;
    } catch {
        return false;
    }
}
