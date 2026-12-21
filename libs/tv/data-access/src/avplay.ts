import type { TvBufferSeconds } from '@iptvnator/tv/util';
import { tvLog } from './tv-log';

export interface SamsungAvPlayListener {
    onbufferingstart?: () => void;
    onbufferingprogress?: (percent: number) => void;
    onbufferingcomplete?: () => void;
    oncurrentplaytime?: (currentTimeMs: number) => void;
    onstreamcompleted?: () => void;
    onevent?: (eventType: string, eventData: string) => void;
    onerror?: (eventType: string) => void;
    ondrmevent?: (drmEvent: string, drmData: unknown) => void;
}

export interface SamsungAvPlayTrackRaw {
    type: 'VIDEO' | 'AUDIO' | 'TEXT' | string;
    index: number;
    extra_info?: string;
}

export interface AvPlayTrack {
    type: 'AUDIO' | 'TEXT';
    index: number;
    language: string;
    label: string;
}

export interface SamsungAvPlayApi {
    open(url: string): void;
    close(): void;
    prepareAsync(
        successCallback: () => void,
        errorCallback?: (error: unknown) => void
    ): void;
    play(): void;
    pause(): void;
    stop(): void;
    seekTo(
        milliseconds: number,
        successCallback?: () => void,
        errorCallback?: (error: unknown) => void
    ): void;
    setDisplayRect(x: number, y: number, width: number, height: number): void;
    setDisplayMethod?(method: string): void;
    setSpeed?(speed: number): void;
    setBufferingParam?(
        option: string,
        unit: string,
        amount: number
    ): void;
    setTimeoutForBuffering?(seconds: number): void;
    setListener(listener: SamsungAvPlayListener): void;
    getCurrentTime(): number;
    getDuration(): number;
    getState(): string;
    getTotalTrackInfo?(): SamsungAvPlayTrackRaw[];
    getCurrentStreamInfo?(): SamsungAvPlayTrackRaw[];
    setSelectTrack?(type: 'AUDIO' | 'TEXT', index: number): void;
    setSilentSubtitle?(silent: boolean): void;
    suspend?(): void;
    restore?(url?: string, resumeTime?: number, prepare?: boolean): void;
}

interface SamsungWebApis {
    avplay?: SamsungAvPlayApi;
}

export function getSamsungAvPlay(): SamsungAvPlayApi | undefined {
    if (typeof window === 'undefined') return undefined;
    const webapis = (window as unknown as { webapis?: SamsungWebApis }).webapis;
    return typeof webapis?.avplay?.open === 'function'
        ? webapis.avplay
        : undefined;
}

export function hasSamsungAvPlay(): boolean {
    return !!getSamsungAvPlay();
}

export interface AvPlayRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface AvPlayCallbacks {
    onPlaying: () => void;
    onTimeUpdate: () => void;
    onEnded: () => void;
    onError: (message: string) => void;
    onChanged: () => void;
}

/**
 * Thin wrapper around Samsung Tizen `webapis.avplay`.
 * Handles hardware display rect scaling (1920x1080), configurable initial/resume
 * buffering, VOD resume/seek, and clean lifecycle teardown on channel switches.
 */
export class SamsungAvPlaySession {
    currentTime = 0;
    duration = 0;
    paused = true;
    ended = false;
    bufferingPercent: number | null = null;
    audioTracks: AvPlayTrack[] = [];
    subtitleTracks: AvPlayTrack[] = [];
    activeAudioTrack: number | null = null;
    activeSubtitleTrack: number | null = null;
    private active = false;
    private generation = 0;
    private rect: AvPlayRect = { x: 0, y: 0, width: 1920, height: 1080 };
    private url = '';
    private isLive = false;
    private preparedPoll?: ReturnType<typeof setInterval>;
    private rectSyncTimer?: ReturnType<typeof setTimeout>;

    constructor(private callbacks: AvPlayCallbacks) {}

    get isActive() {
        return this.active;
    }

    setDisplayRect(rect: AvPlayRect) {
        this.rect = rect;
        if (!this.active) return;
        const avplay = getSamsungAvPlay();
        if (!avplay) return;
        try {
            avplay.setDisplayRect(
                Math.max(0, Math.round(rect.x)),
                Math.max(0, Math.round(rect.y)),
                Math.max(1, Math.round(rect.width)),
                Math.max(1, Math.round(rect.height))
            );
        } catch {
            // Display rect updates can throw before prepareAsync completes.
        }
    }

    setDisplayMode(mode: 'fit' | 'fill' | 'stretch') {
        const avplay = getSamsungAvPlay();
        if (!this.active || !avplay?.setDisplayMethod) return;
        const method =
            mode === 'fill'
                ? 'PLAYER_DISPLAY_MODE_CROPPED_FULL'
                : mode === 'stretch'
                  ? 'PLAYER_DISPLAY_MODE_FULL_SCREEN'
                  : 'PLAYER_DISPLAY_MODE_LETTER_BOX';
        try {
            avplay.setDisplayMethod(method);
        } catch {
            // Ignore unsupported display mode on older firmware
        }
    }

    setSpeed(rate: number) {
        const avplay = getSamsungAvPlay();
        if (!this.active || this.isLive || !avplay?.setSpeed) return;
        try {
            const state = avplay.getState();
            if (state !== 'READY' && state !== 'PLAYING' && state !== 'PAUSED')
                return;
            avplay.setSpeed(rate);
        } catch {
            // Ignore unsupported speed
        }
    }

    open(
        url: string,
        options: {
            isLive: boolean;
            resumeSeconds: number;
            bufferSeconds: TvBufferSeconds;
            rect?: AvPlayRect;
        }
    ): boolean {
        const avplay = getSamsungAvPlay();
        if (!avplay) return false;

        this.stop();
        const gen = ++this.generation;
        this.url = url;
        this.isLive = options.isLive;
        this.currentTime = 0;
        this.duration = 0;
        this.paused = false;
        this.ended = false;
        this.bufferingPercent = 0;
        if (options.rect) this.rect = options.rect;

        try {
            avplay.open(url);
            this.active = true;
            this.setAvPlayBodyClass(true);

            // Install listener while still IDLE (before setDisplayRect & prepareAsync),
            // per NuvioTVSmart Tizen firmware requirement.
            avplay.setListener({
                onbufferingstart: () => {
                    if (this.generation !== gen) return;
                    this.bufferingPercent = 0;
                    this.callbacks.onChanged();
                },
                onbufferingprogress: (percent: number) => {
                    if (this.generation !== gen) return;
                    this.bufferingPercent = Math.max(
                        0,
                        Math.min(100, Math.round(percent))
                    );
                    this.callbacks.onChanged();
                },
                onbufferingcomplete: () => {
                    if (this.generation !== gen) return;
                    this.bufferingPercent = null;
                    this.callbacks.onChanged();
                },
                oncurrentplaytime: (currentTimeMs: number) => {
                    if (this.generation !== gen) return;
                    if (Number.isFinite(currentTimeMs) && currentTimeMs >= 0) {
                        this.currentTime = currentTimeMs / 1000;
                    }
                    this.callbacks.onTimeUpdate();
                },
                onstreamcompleted: () => {
                    if (this.generation !== gen) return;
                    this.bufferingPercent = null;
                    this.paused = true;
                    this.ended = !this.isLive;
                    try {
                        avplay.stop();
                    } catch {
                        // Ignore already-stopped state.
                    }
                    try {
                        // Close cleanly so Samsung TV exits HDR mode properly.
                        avplay.close();
                    } catch {
                        // Ignore already-closed state.
                    }
                    this.callbacks.onEnded();
                    this.callbacks.onChanged();
                },
                onerror: (eventType: string) => {
                    if (this.generation !== gen) return;
                    clearInterval(this.preparedPoll);
                    this.bufferingPercent = null;
                    this.paused = true;
                    tvLog().error('player', `AVPlay error: ${eventType}`);
                    this.callbacks.onError(
                        `Samsung AVPlay failed (${eventType}). Try switching to HTML5 player in Settings → Playback.`
                    );
                    this.callbacks.onChanged();
                },
            });

            const applyRect = () => {
                try {
                    avplay.setDisplayRect(
                        Math.max(0, Math.round(this.rect.x)),
                        Math.max(0, Math.round(this.rect.y)),
                        Math.max(1, Math.round(this.rect.width)),
                        Math.max(1, Math.round(this.rect.height))
                    );
                } catch {
                    // Retry once prepared.
                }
            };
            applyRect();

            try {
                avplay.setDisplayMethod?.('PLAYER_DISPLAY_MODE_LETTER_BOX');
            } catch {
                // Optional on some Tizen models.
            }

            const playBuf = options.bufferSeconds;
            const resumeBuf = Math.min(20, playBuf * 2);
            try {
                avplay.setBufferingParam?.(
                    'PLAYER_BUFFER_FOR_PLAY',
                    'PLAYER_BUFFER_SIZE_IN_SECOND',
                    playBuf
                );
                avplay.setBufferingParam?.(
                    'PLAYER_BUFFER_FOR_RESUME',
                    'PLAYER_BUFFER_SIZE_IN_SECOND',
                    resumeBuf
                );
                avplay.setTimeoutForBuffering?.(Math.max(15, playBuf * 3));
            } catch {
                tvLog().warn(
                    'player',
                    `AVPlay buffering params not supported for ${playBuf}s`
                );
            }

            tvLog().info(
                'player',
                `AVPlay opening (${options.isLive ? 'live' : 'vod'}, buffer ${playBuf}s)`
            );

            let preparedHandled = false;
            const handlePrepared = () => {
                if (preparedHandled || this.generation !== gen) return;
                preparedHandled = true;
                clearInterval(this.preparedPoll);
                this.preparedPoll = undefined;
                applyRect();
                clearTimeout(this.rectSyncTimer);
                this.rectSyncTimer = setTimeout(() => {
                    if (this.generation === gen && this.active) applyRect();
                }, 250);
                try {
                    const durMs = avplay.getDuration();
                    this.duration =
                        Number.isFinite(durMs) && durMs > 0 ? durMs / 1000 : 0;
                } catch {
                    this.duration = 0;
                }
                if (
                    !options.isLive &&
                    Number.isFinite(options.resumeSeconds) &&
                    options.resumeSeconds > 0
                ) {
                    try {
                        avplay.seekTo(
                            Math.round(options.resumeSeconds * 1000)
                        );
                        this.currentTime = options.resumeSeconds;
                    } catch {
                        // Seek may be unsupported on some streams.
                    }
                }
                try {
                    avplay.play();
                    this.paused = false;
                    this.bufferingPercent = null;
                    this.refreshTracks();
                    this.callbacks.onPlaying();
                    this.callbacks.onChanged();
                } catch (err) {
                    tvLog().error(
                        'player',
                        `AVPlay play() failed: ${String(err)}`
                    );
                    this.callbacks.onError(
                        'Samsung AVPlay could not start playback.'
                    );
                }
            };

            // Tizen 6 firmware workaround: some models reach READY without firing
            // prepareAsync's success callback. Poll every 400ms for up to 20s.
            const pollDeadline = Date.now() + 20000;
            this.preparedPoll = setInterval(() => {
                if (
                    preparedHandled ||
                    this.generation !== gen ||
                    Date.now() > pollDeadline
                ) {
                    clearInterval(this.preparedPoll);
                    this.preparedPoll = undefined;
                    return;
                }
                try {
                    if (avplay.getState() === 'READY') handlePrepared();
                } catch {
                    // Ignore transient state read errors.
                }
            }, 400);

            avplay.prepareAsync(handlePrepared, (err: unknown) => {
                if (preparedHandled || this.generation !== gen) return;
                preparedHandled = true;
                clearInterval(this.preparedPoll);
                this.preparedPoll = undefined;
                this.bufferingPercent = null;
                this.paused = true;
                tvLog().error(
                    'player',
                    `AVPlay prepareAsync failed: ${String(err)}`
                );
                this.callbacks.onError(
                    'Samsung AVPlay could not prepare this stream. Check network or switch to HTML5 in Settings → Playback.'
                );
                this.callbacks.onChanged();
            });
            this.callbacks.onChanged();
            return true;
        } catch (err) {
            tvLog().error('player', `AVPlay open failed: ${String(err)}`);
            this.stop();
            return false;
        }
    }

    pause() {
        const avplay = getSamsungAvPlay();
        if (!avplay || !this.active) return;
        try {
            if (avplay.getState() === 'PLAYING') {
                avplay.pause();
                this.paused = true;
                this.callbacks.onChanged();
            }
        } catch {
            // Ignore state transition error.
        }
    }

    resume() {
        const avplay = getSamsungAvPlay();
        if (!avplay || !this.active) return;
        try {
            const state = avplay.getState();
            if (state === 'PAUSED' || state === 'READY') {
                avplay.play();
                this.paused = false;
                this.callbacks.onChanged();
            }
        } catch {
            this.callbacks.onError('Samsung AVPlay could not resume playback.');
        }
    }

    seekTo(seconds: number) {
        const avplay = getSamsungAvPlay();
        if (!avplay || !this.active || this.isLive || !Number.isFinite(seconds))
            return;
        const target = Math.max(
            0,
            this.duration > 0 ? Math.min(this.duration, seconds) : seconds
        );
        try {
            avplay.seekTo(Math.round(target * 1000));
            this.currentTime = target;
            this.ended = false;
            this.callbacks.onChanged();
        } catch {
            this.callbacks.onError(
                'This stream is not ready to seek. Try again after playback starts.'
            );
        }
    }

    suspend() {
        const avplay = getSamsungAvPlay();
        if (!avplay || !this.active) return;
        try {
            avplay.suspend?.();
            this.paused = true;
        } catch {
            this.pause();
        }
    }

    restore() {
        const avplay = getSamsungAvPlay();
        if (!avplay || !this.active || !this.url) return;
        try {
            avplay.restore?.(
                this.url,
                this.isLive ? 0 : Math.round(this.currentTime * 1000),
                true
            );
            this.paused = false;
            this.callbacks.onChanged();
        } catch {
            this.resume();
        }
    }

    refreshTracks() {
        const avplay = getSamsungAvPlay();
        if (!avplay || !this.active || !avplay.getTotalTrackInfo) return;
        try {
            const raw = avplay.getTotalTrackInfo() ?? [];
            const parseLabel = (
                t: SamsungAvPlayTrackRaw,
                fallbackIdx: number
            ): { language: string; label: string } => {
                let lang = '';
                let channels = '';
                if (t.extra_info) {
                    try {
                        const info = JSON.parse(t.extra_info) as Record<
                            string,
                            unknown
                        >;
                        lang = String(
                            info['language'] ??
                                info['track_lang'] ??
                                info['lang'] ??
                                ''
                        ).trim();
                        if (info['channels'])
                            channels = ` ${String(info['channels'])}ch`;
                    } catch {
                        // extra_info can be non-JSON on older firmware.
                    }
                }
                const language = lang || `Track ${fallbackIdx + 1}`;
                return { language, label: `${language}${channels}` };
            };
            const audio: AvPlayTrack[] = [];
            const text: AvPlayTrack[] = [];
            for (const item of raw) {
                if (item.type === 'AUDIO') {
                    const parsed = parseLabel(item, audio.length);
                    audio.push({
                        type: 'AUDIO',
                        index: item.index,
                        ...parsed,
                    });
                } else if (item.type === 'TEXT') {
                    const parsed = parseLabel(item, text.length);
                    text.push({
                        type: 'TEXT',
                        index: item.index,
                        ...parsed,
                    });
                }
            }
            this.audioTracks = audio;
            this.subtitleTracks = text;
            const current = avplay.getCurrentStreamInfo?.() ?? [];
            const curAudio = current.find((c) => c.type === 'AUDIO');
            const curText = current.find((c) => c.type === 'TEXT');
            this.activeAudioTrack =
                curAudio?.index ?? audio[0]?.index ?? null;
            this.activeSubtitleTrack = curText?.index ?? null;
        } catch {
            // Track listing is optional if stream has not initialized demuxer yet.
        }
    }

    selectAudioTrack(index: number) {
        const avplay = getSamsungAvPlay();
        if (!avplay || !this.active || !avplay.setSelectTrack) return;
        try {
            if (avplay.getState() !== 'PLAYING') return;
            avplay.setSelectTrack('AUDIO', index);
            this.activeAudioTrack = index;
            this.callbacks.onChanged();
        } catch {
            tvLog().warn('player', `Could not switch audio track to ${index}`);
        }
    }

    selectSubtitleTrack(index: number | null) {
        const avplay = getSamsungAvPlay();
        if (!avplay || !this.active) return;
        try {
            const state = avplay.getState();
            if (state !== 'PLAYING' && state !== 'PAUSED') return;
            if (index === null) {
                avplay.setSilentSubtitle?.(true);
                this.activeSubtitleTrack = null;
            } else {
                avplay.setSilentSubtitle?.(false);
                avplay.setSelectTrack?.('TEXT', index);
                this.activeSubtitleTrack = index;
            }
            this.callbacks.onChanged();
        } catch {
            tvLog().warn(
                'player',
                `Could not switch subtitle track to ${String(index)}`
            );
        }
    }

    stop() {
        this.generation++;
        clearInterval(this.preparedPoll);
        this.preparedPoll = undefined;
        clearTimeout(this.rectSyncTimer);
        this.rectSyncTimer = undefined;
        this.bufferingPercent = null;
        this.audioTracks = [];
        this.subtitleTracks = [];
        this.activeAudioTrack = null;
        this.activeSubtitleTrack = null;
        this.paused = true;
        this.ended = false;
        this.currentTime = 0;
        this.duration = 0;
        const wasActive = this.active;
        this.active = false;
        this.url = '';
        if (wasActive) this.setAvPlayBodyClass(false);
        const avplay = getSamsungAvPlay();
        if (!avplay) return;
        try {
            const state = avplay.getState();
            if (state && state !== 'NONE' && state !== 'IDLE') {
                avplay.stop();
            }
        } catch {
            // Ignore stop on uninitialized player.
        }
        try {
            avplay.close();
        } catch {
            // Ignore close on uninitialized player.
        }
    }

    private setAvPlayBodyClass(enabled: boolean) {
        if (typeof document === 'undefined') return;
        document.documentElement.classList.toggle('avplay-active', enabled);
    }
}
