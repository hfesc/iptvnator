export type TvPlatform = 'webos' | 'tizen' | 'browser';

export function detectTvPlatform(
    userAgent: string,
    hasTizen: boolean
): TvPlatform {
    if (hasTizen || /\bTizen\b/i.test(userAgent)) return 'tizen';
    if (/web0s|webos|netcast/i.test(userAgent)) return 'webos';
    return 'browser';
}

export const tvPlatformLabels: Record<TvPlatform, string> = {
    webos: 'webOS TV',
    tizen: 'Samsung Tizen TV',
    browser: 'Web browser',
};

export const tvBackCodes = { webos: 461, tizen: 10009 } as const;

/** Editing controls decide locally whether Backspace belongs to text entry. */
export function isBackKey(event: { key: string; keyCode: number }): boolean {
    return (
        event.keyCode === tvBackCodes.webos ||
        event.keyCode === tvBackCodes.tizen ||
        ['Escape', 'BrowserBack', 'Backspace', 'XF86Back', 'GoBack'].includes(
            event.key
        )
    );
}

export const tvMediaKeys = [
    { name: 'MediaPlay', code: 415, action: 'play' },
    { name: 'MediaPause', code: 19, action: 'pause' },
    { name: 'MediaStop', code: 413, action: 'stop' },
    { name: 'MediaRewind', code: 412, action: 'rewind' },
    { name: 'MediaFastForward', code: 417, action: 'forward' },
    { name: 'MediaPlayPause', code: 10252, action: 'toggle' },
    { name: 'Info', code: 457, action: 'info' },
    { name: 'ChannelUp', code: 427, action: 'channelUp' },
    { name: 'ChannelDown', code: 428, action: 'channelDown' },
] as const;
export type TvMediaAction = (typeof tvMediaKeys)[number]['action'];
export const mediaKeyAction = (code: number): TvMediaAction | undefined => {
    if (code === 165) return 'info';
    return tvMediaKeys.find((key) => key.code === code)?.action;
};
