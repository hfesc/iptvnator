import Hls from 'hls.js';
import {
    Media,
    Playback,
    Progress,
    type TvBufferSeconds,
    type TvPlayerEngine,
} from '@iptvnator/tv/util';
import {
    hasSamsungAvPlay,
    SamsungAvPlaySession,
    type AvPlayRect,
    type AvPlayTrack,
} from './avplay';
import { tvLog } from './tv-log';

export interface PlayerStreamInfo {
    engine: 'Samsung AVPlay' | 'HLS.js' | 'HTML5';
    format: string;
    resolution: string;
    bufferAhead: number;
    bitrateKbps: number | null;
    codecs: string;
    droppedFrames: number | null;
    recoveries: number;
}

function resolutionLabel(w: number, h: number): string {
    if (!w || !h) return '—';
    const tag =
        h >= 2160
            ? '4K UHD'
            : h >= 1080
              ? 'Full HD'
              : h >= 720
                ? 'HD'
                : 'SD';
    return `${w}×${h} (${tag})`;
}

/** The stream's file type from its path, never the address itself. */
function mediaType(url: string) {
    try {
        return (
            /\.([a-z0-9]{2,5})$/i
                .exec(new URL(url).pathname)?.[1]
                .toLowerCase() ?? 'no file type'
        );
    } catch {
        return 'unreadable address';
    }
}
/** Owns the only native video element. History begins at `playing`, never at intent. */
export class NativePlayer {
    item?: Media;
    lastPlayback?: { sourceId: string; url: string };
    clearDiagnostic() {
        this.lastPlayback = undefined;
    }
    get hasConfirmedPlayback() {
        if (this.avplay.isActive)
            return this.confirmed && !this.avplay.paused && !this.avplay.ended;
        return this.confirmed && !this.video.paused && !this.video.ended;
    }
    get restoringPosition() {
        return !!this.restore && !this.restore.failed;
    }
    get usingAvPlay() {
        return this.avplay.isActive;
    }
    get currentTime() {
        return this.avplay.isActive
            ? this.avplay.currentTime
            : Number.isFinite(this.video.currentTime)
              ? this.video.currentTime
              : 0;
    }
    get duration() {
        return this.avplay.isActive
            ? this.avplay.duration
            : Number.isFinite(this.video.duration)
              ? this.video.duration
              : 0;
    }
    get paused() {
        return this.avplay.isActive ? this.avplay.paused : this.video.paused;
    }
    get ended() {
        return this.avplay.isActive ? this.avplay.ended : this.video.ended;
    }
    get bufferingPercent() {
        return this.avplay.isActive ? this.avplay.bufferingPercent : null;
    }
    get recovering() {
        return this.stallRecovering;
    }
    get streamInfo(): PlayerStreamInfo {
        const format = this.lastPlayback?.url
            ? mediaType(this.lastPlayback.url).toUpperCase()
            : '—';
        if (this.avplay.isActive) {
            return {
                engine: 'Samsung AVPlay',
                format,
                resolution: 'Hardware AVPlay',
                bufferAhead: this.bufferSeconds,
                bitrateKbps: null,
                codecs: 'Native TV Decoder',
                droppedFrames: null,
                recoveries: this.recoveryCount,
            };
        }
        let bufferAhead = 0;
        try {
            const b = this.video.buffered;
            const t = this.video.currentTime;
            for (let i = 0; i < b.length; i++) {
                if (b.start(i) <= t + 0.5 && b.end(i) >= t) {
                    bufferAhead = Math.max(0, b.end(i) - t);
                    break;
                }
            }
        } catch {
            bufferAhead = 0;
        }
        let bitrateKbps: number | null = null;
        let codecs = '';
        if (this.hls) {
            const level = this.hls.levels?.[this.hls.currentLevel];
            if (level) {
                if (level.bitrate) bitrateKbps = Math.round(level.bitrate / 1000);
                codecs = [level.videoCodec, level.audioCodec]
                    .filter(Boolean)
                    .join(' / ');
            }
        }
        const quality =
            typeof this.video.getVideoPlaybackQuality === 'function'
                ? this.video.getVideoPlaybackQuality()
                : undefined;
        return {
            engine: this.hls ? 'HLS.js' : 'HTML5',
            format,
            resolution: resolutionLabel(
                this.video.videoWidth,
                this.video.videoHeight
            ),
            bufferAhead: Math.round(bufferAhead * 10) / 10,
            bitrateKbps,
            codecs: codecs || 'Auto',
            droppedFrames: quality ? quality.droppedVideoFrames : null,
            recoveries: this.recoveryCount,
        };
    }
    get audioTracks(): AvPlayTrack[] {
        if (this.avplay.isActive) return this.avplay.audioTracks;
        if (this.hls && this.hls.audioTracks?.length) {
            return this.hls.audioTracks.map((t, i) => ({
                type: 'AUDIO',
                index: i,
                language: t.lang || `Track ${i + 1}`,
                label: t.name || t.lang || `Áudio ${i + 1}`,
            }));
        }
        const nativeAudio = (
            this.video as HTMLVideoElement & {
                audioTracks?: ArrayLike<{
                    label?: string;
                    language?: string;
                    enabled?: boolean;
                }>;
            }
        ).audioTracks;
        if (nativeAudio && nativeAudio.length > 0) {
            return Array.from(nativeAudio).map((t, i) => ({
                type: 'AUDIO',
                index: i,
                language: t.language || `Track ${i + 1}`,
                label: t.label || t.language || `Áudio ${i + 1}`,
            }));
        }
        return [];
    }
    get subtitleTracks(): AvPlayTrack[] {
        if (this.avplay.isActive) return this.avplay.subtitleTracks;
        if (this.hls && this.hls.subtitleTracks?.length) {
            return this.hls.subtitleTracks.map((t, i) => ({
                type: 'TEXT',
                index: i,
                language: t.lang || `Sub ${i + 1}`,
                label: t.name || t.lang || `Legenda ${i + 1}`,
            }));
        }
        const textTracks = this.video.textTracks;
        if (textTracks && textTracks.length > 0) {
            return Array.from(textTracks)
                .filter((t) => t.kind === 'subtitles' || t.kind === 'captions')
                .map((t, i) => ({
                    type: 'TEXT',
                    index: i,
                    language: t.language || `Sub ${i + 1}`,
                    label: t.label || t.language || `Legenda ${i + 1}`,
                }));
        }
        return [];
    }
    get activeAudioTrack(): number | null {
        if (this.avplay.isActive) return this.avplay.activeAudioTrack;
        if (this.hls && this.hls.audioTracks?.length) {
            return this.hls.audioTrack >= 0 ? this.hls.audioTrack : 0;
        }
        const nativeAudio = (
            this.video as HTMLVideoElement & {
                audioTracks?: ArrayLike<{ enabled?: boolean }>;
            }
        ).audioTracks;
        if (nativeAudio && nativeAudio.length > 0) {
            const idx = Array.from(nativeAudio).findIndex((t) => t.enabled);
            return idx >= 0 ? idx : 0;
        }
        return null;
    }
    get activeSubtitleTrack(): number | null {
        if (this.avplay.isActive) return this.avplay.activeSubtitleTrack;
        if (this.hls && this.hls.subtitleTracks?.length) {
            return this.hls.subtitleTrack >= 0 ? this.hls.subtitleTrack : null;
        }
        const textTracks = this.video.textTracks;
        if (textTracks && textTracks.length > 0) {
            const subs = Array.from(textTracks).filter(
                (t) => t.kind === 'subtitles' || t.kind === 'captions'
            );
            const idx = subs.findIndex((t) => t.mode === 'showing');
            return idx >= 0 ? idx : null;
        }
        return null;
    }
    cycleAudioTrack(): string | null {
        const tracks = this.audioTracks;
        if (tracks.length < 2) return null;
        const idx = tracks.findIndex((t) => t.index === this.activeAudioTrack);
        const next = tracks[(idx + 1) % tracks.length];
        if (this.avplay.isActive) {
            this.avplay.selectAudioTrack(next.index);
        } else if (this.hls) {
            this.hls.audioTrack = next.index;
            this.changed();
        } else {
            const nativeAudio = (
                this.video as HTMLVideoElement & {
                    audioTracks?: ArrayLike<{ enabled: boolean }>;
                }
            ).audioTracks;
            if (nativeAudio) {
                for (let i = 0; i < nativeAudio.length; i++) {
                    nativeAudio[i].enabled = i === next.index;
                }
                this.changed();
            }
        }
        return next.label;
    }
    cycleSubtitleTrack(): string | null {
        const tracks = this.subtitleTracks;
        if (!tracks.length) return null;
        const current = this.activeSubtitleTrack;
        const nextIndex =
            current === null
                ? tracks[0].index
                : (() => {
                      const idx = tracks.findIndex((t) => t.index === current);
                      return idx < 0 || idx === tracks.length - 1
                          ? null
                          : tracks[idx + 1].index;
                  })();
        if (this.avplay.isActive) {
            this.avplay.selectSubtitleTrack(nextIndex);
        } else if (this.hls) {
            this.hls.subtitleTrack = nextIndex === null ? -1 : nextIndex;
            this.hls.subtitleDisplay = nextIndex !== null;
            this.changed();
        } else {
            const subs = Array.from(this.video.textTracks).filter(
                (t) => t.kind === 'subtitles' || t.kind === 'captions'
            );
            subs.forEach((t, i) => {
                t.mode = nextIndex === i ? 'showing' : 'disabled';
            });
            this.changed();
        }
        return nextIndex === null
            ? null
            : (tracks.find((t) => t.index === nextIndex)?.label ?? null);
    }
    private engine: TvPlayerEngine = 'auto';
    private bufferSeconds: TvBufferSeconds = 5;
    private displayRect?: AvPlayRect;
    private avplay: SamsungAvPlaySession;
    private hls?: Hls;
    private hlsRetryCount = 0;
    private hlsRetryTimer?: ReturnType<typeof setTimeout>;
    private stallTimer?: ReturnType<typeof setInterval>;
    private lastProgressTime = -1;
    private lastProgressAt = 0;
    private stallRecovering = false;
    private recoveryCount = 0;
    configure(options: {
        engine?: TvPlayerEngine;
        bufferSeconds?: TvBufferSeconds;
    }) {
        if (options.engine) this.engine = options.engine;
        if (options.bufferSeconds) this.bufferSeconds = options.bufferSeconds;
    }
    updateDisplayRect(rect: AvPlayRect) {
        this.displayRect = rect;
        this.avplay.setDisplayRect(rect);
    }
    private shouldUseAvPlay() {
        if (this.engine === 'html5') return false;
        return hasSamsungAvPlay();
    }
    private confirmed = false;
    private completed = false;
    /** When the current item was opened, until it plays. */
    private opened = 0;
    private revision = 0;
    private timer?: ReturnType<typeof setInterval>;
    private restore?: {
        target: number;
        deadline: number;
        lastAttempt: number;
        attempted: boolean;
        failed: boolean;
    };
    private restoreTimer?: ReturnType<typeof setInterval>;
    private _embedUrl: string | null = null;
    private generation = 0;
    private handlers: Record<string, () => void>;
    constructor(
        readonly video: HTMLVideoElement,
        private save: (progress: Progress) => Promise<void>,
        private failure: (message: string) => void,
        private changed: () => void,
        private saveFailure: (
            message: string,
            retry: () => Promise<void>,
            progress: Progress
        ) => void = failure,
        private onPlaying: (item: Media) => void = () => undefined
    ) {
        this.avplay = new SamsungAvPlaySession({
            onPlaying: () => {
                if (!this.item) return;
                this.confirmed = true;
                if (this.opened) {
                    tvLog().info(
                        'player',
                        `AVPlay playing after ${((Date.now() - this.opened) / 1000).toFixed(1)} s`
                    );
                    this.opened = 0;
                }
                this.onPlaying(this.item);
                this.persist();
            },
            onTimeUpdate: () => {
                this.changed();
            },
            onEnded: () => {
                if (this.confirmed && this.item?.kind !== 'live') {
                    this.completed = true;
                }
                this.persist();
            },
            onError: (message) => {
                if (!this.item) return;
                this.failure(message);
            },
            onChanged: () => this.changed(),
        });
        this.handlers = {
            playing: () => {
                const source = this.video.getAttribute('src')
                    ? this.video.src
                    : this.video.querySelector('source')?.src;
                if (
                    !this.item ||
                    !source ||
                    this.video.currentSrc !== source ||
                    this.video.readyState < 2 ||
                    this.video.paused ||
                    this.video.ended
                )
                    return;
                this.confirmed = true;
                if (this.opened) {
                    tvLog().info(
                        'player',
                        `Playing after ${((Date.now() - this.opened) / 1000).toFixed(1)} s`
                    );
                    this.opened = 0;
                }
                this.onPlaying(this.item);
                this.tryRestore(true);
                this.persist();
                this.changed();
            },
            loadedmetadata: () => this.tryRestore(),
            durationchange: () => this.tryRestore(),
            canplay: () => this.tryRestore(),
            progress: () => this.tryRestore(),
            seeked: () => {
                this.tryRestore(true);
                this.persist();
                this.changed();
            },
            pause: () => {
                this.persist();
                this.changed();
            },
            ended: () => {
                if (this.confirmed && this.item?.kind !== 'live') {
                    this.completed = true;
                    this.cancelRestore();
                }
                this.persist();
                this.changed();
            },
            error: () => {
                if (!this.item) return;
                const media = this.video.error;
                tvLog().error(
                    'player',
                    `Playback error${media ? ` ${media.code}` : ''}${
                        media?.message ? `: ${media.message}` : ''
                    }`
                );
                this.failure(
                    'This stream could not be played. Check codec, network and provider media headers. The API backend does not relay video.'
                );
            },
            timeupdate: () => {
                this.lastProgressTime = this.video.currentTime;
                this.lastProgressAt = Date.now();
                if (this.stallRecovering) {
                    this.stallRecovering = false;
                }
                this.tryRestore(true);
                this.changed();
            },
        };
        Object.keys(this.handlers).forEach((name) =>
            video.addEventListener(name, this.handlers[name])
        );
        document.addEventListener('visibilitychange', this.visibility);
        window.addEventListener('pagehide', this.visibility);
        this.timer = setInterval(() => this.persist(), 10000);
        // Anti-freeze stall watchdog (IPVIO-Stream pattern): recovers silently if stream stalls >6s.
        this.stallTimer = setInterval(() => this.checkStall(), 2000);
    }
    private checkStall() {
        if (
            !this.item ||
            !this.confirmed ||
            this.avplay.isActive ||
            this.video.paused ||
            this.video.ended ||
            this.video.seeking
        )
            return;
        const now = Date.now();
        if (this.lastProgressAt <= 0) {
            this.lastProgressAt = now;
            this.lastProgressTime = this.video.currentTime;
            return;
        }
        const stalledMs = now - this.lastProgressAt;
        if (
            stalledMs >= 6500 &&
            Math.abs(this.video.currentTime - this.lastProgressTime) < 0.05
        ) {
            this.lastProgressAt = now;
            this.stallRecovering = true;
            this.recoveryCount++;
            tvLog().warn(
                'player',
                `Stream stall detected (${Math.round(stalledMs / 1000)}s); attempting recovery #${this.recoveryCount}`
            );
            if (this.hls) {
                try {
                    this.hls.startLoad();
                } catch {
                    this.hls.recoverMediaError();
                }
            } else if (
                this.item.kind !== 'live' &&
                Number.isFinite(this.video.currentTime)
            ) {
                try {
                    this.video.currentTime = this.video.currentTime + 0.15;
                } catch {
                    // Ignore non-seekable nudge.
                }
            }
            this.changed();
        }
    }
    private visibility = () => {
        this.persist();
        if (this.avplay.isActive) {
            if (document.hidden) this.avplay.suspend();
            else this.avplay.restore();
            return;
        }
        if (document.hidden) this.video.pause();
    };
    get embedUrl(): string | null {
        return this._embedUrl;
    }
    private resolveEmbedUrl(url: string): string | null {
        const customMatch = url.match(/\/([A-Za-z0-9_-]{15,})\.gdrive(?:\?|$)/i);
        if (customMatch) {
            return `https://drive.google.com/file/d/${encodeURIComponent(customMatch[1])}/preview`;
        }
        const driveMatch = url.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{15,})/i);
        if (driveMatch) {
            return `https://drive.google.com/file/d/${encodeURIComponent(driveMatch[1])}/preview`;
        }
        return null;
    }
    async play(item: Media, playback: Playback, resume: number, revision = 0) {
        this.stop();
        const generation = ++this.generation;
        this.item = item;
        this.completed = false;
        this.revision = revision;
        this.lastPlayback = { sourceId: item.sourceId, url: playback.url };
        this.opened = Date.now();
        tvLog().info(
            'player',
            `Opening ${item.kind} (${mediaType(playback.url)})`
        );
        const embed = this.resolveEmbedUrl(playback.url);
        if (embed) {
            this._embedUrl = embed;
            this.confirmed = true;
            this.onPlaying(item);
            this.changed();
            return;
        }
        if (item.kind !== 'live' && Number.isFinite(resume) && resume > 0)
            this.startRestore(resume);
        this.confirmed = false;
        if (this.shouldUseAvPlay()) {
            const started = this.avplay.open(playback.url, {
                isLive: item.kind === 'live',
                resumeSeconds:
                    item.kind !== 'live' && Number.isFinite(resume) && resume > 0
                        ? resume
                        : 0,
                bufferSeconds: this.bufferSeconds,
                rect: this.displayRect,
            });
            if (started) {
                this.changed();
                return;
            }
        }
        this.setSource(playback.url);
        this.video.load();
        try {
            await this.video.play();
        } catch (error) {
            const reason =
                error instanceof DOMException ? error.name : 'MediaError';
            if (this.generation === generation) {
                tvLog().warn('player', `Playback did not start (${reason})`);
                this.failure(
                    `Playback did not start (${reason}). Press Play to retry. This stream may need unsupported media headers or codecs.`
                );
            }
        }
        this.changed();
    }
    private setSource(url: string) {
        let hls = false;
        try {
            hls = /\.m3u8$/i.test(new URL(url).pathname);
        } catch {
            // Keep the native URL handling for sources without a known format.
        }
        if (!hls) {
            this.video.src = url;
            return;
        }
        // Prefer hls.js with TV-safe capped buffer & auto-recovery when MSE is available
        // (NuvioTVSmart pattern); fall back to native <source> on Safari/webOS.
        if (
            typeof Hls?.isSupported === 'function' &&
            Hls.isSupported() &&
            !this.video.canPlayType('application/vnd.apple.mpegurl')
        ) {
            const gen = this.generation;
            const instance = new Hls({
                enableWorker: true,
                lowLatencyMode: false,
                maxBufferLength: Math.max(20, this.bufferSeconds * 4),
                maxMaxBufferLength: 50,
                backBufferLength: 1.5,
                liveSyncDurationCount: 3,
                fragLoadingMaxRetry: 4,
                manifestLoadingMaxRetry: 4,
                levelLoadingMaxRetry: 4,
            });
            this.hls = instance;
            this.hlsRetryCount = 0;
            instance.attachMedia(this.video);
            instance.on(Hls.Events.MEDIA_ATTACHED, () => {
                if (this.generation !== gen) return;
                instance.loadSource(url);
            });
            instance.on(Hls.Events.MANIFEST_PARSED, () => {
                if (this.generation !== gen) return;
                void this.video.play().catch(() => undefined);
                this.changed();
            });
            instance.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => this.changed());
            instance.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () =>
                this.changed()
            );
            instance.on(Hls.Events.LEVEL_SWITCHED, () => this.changed());
            instance.on(Hls.Events.ERROR, (_evt, data) => {
                if (this.generation !== gen || !data.fatal) return;
                if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                    this.recoveryCount++;
                    this.stallRecovering = true;
                    instance.recoverMediaError();
                    this.changed();
                    return;
                }
                if (
                    data.type === Hls.ErrorTypes.NETWORK_ERROR &&
                    this.hlsRetryCount < 3
                ) {
                    const delays = [3000, 5000, 8000];
                    const delay = delays[this.hlsRetryCount] ?? 8000;
                    this.hlsRetryCount++;
                    this.recoveryCount++;
                    this.stallRecovering = true;
                    this.changed();
                    clearTimeout(this.hlsRetryTimer);
                    this.hlsRetryTimer = setTimeout(() => {
                        if (this.generation === gen && this.hls === instance) {
                            instance.startLoad();
                        }
                    }, delay);
                    return;
                }
                this.handlers.error();
            });
            return;
        }
        // webOS / Safari native HLS transport selection.
        const source = this.video.ownerDocument.createElement('source');
        source.src = url;
        source.type = 'application/vnd.apple.mpegurl';
        source.addEventListener('error', () => {
            if (source.parentNode === this.video) this.handlers.error();
        });
        this.video.appendChild(source);
    }
    persist() {
        const item = this.item;
        if (!item || !this.confirmed || this.restore || this.video.seeking)
            return;
        const seconds = this.currentTime;
        const duration = this.duration;
        const progress: Progress = {
            item,
            seconds,
            duration,
            updated: Date.now(),
            revision: this.revision,
            ...(this.completed ? { watched: true } : {}),
        };
        this.save(progress).catch(() =>
            this.saveFailure(
                'Viewing progress could not be saved. Free TV storage and retry.',
                () => this.save(progress),
                progress
            )
        );
    }
    setDisplayMode(mode: 'fit' | 'fill' | 'cinema' | 'stretch') {
        if (this.avplay.isActive) {
            this.avplay.setDisplayMode(
                mode === 'cinema' ? 'fill' : mode
            );
        }
        if (mode === 'fill') {
            this.video.style.objectFit = 'cover';
            this.video.style.transform = 'scale(1.15)';
        } else if (mode === 'cinema') {
            this.video.style.objectFit = 'cover';
            this.video.style.transform = 'scale(1.33)';
        } else if (mode === 'stretch') {
            this.video.style.objectFit = 'fill';
            this.video.style.transform = 'none';
        } else {
            this.video.style.objectFit = 'contain';
            this.video.style.transform = 'none';
        }
    }
    setPlaybackRate(rate: number) {
        if (this.avplay.isActive) {
            this.avplay.setSpeed(rate);
        }
        try {
            this.video.playbackRate = rate;
        } catch {
            // Ignore unsupported playbackRate
        }
    }
    stop() {
        this.persist();
        this.cancelRestore();
        this.item = undefined;
        this.confirmed = false;
        this._embedUrl = null;
        this.stallRecovering = false;
        this.lastProgressAt = 0;
        this.lastProgressTime = -1;
        this.recoveryCount = 0;
        clearTimeout(this.hlsRetryTimer);
        this.hlsRetryTimer = undefined;
        if (this.hls) {
            try {
                this.hls.destroy();
            } catch {
                // Ignore teardown errors.
            }
            this.hls = undefined;
        }
        this.generation++;
        if (this.avplay.isActive) {
            this.avplay.stop();
        }
        this.video.style.transform = 'none';
        this.video.style.objectFit = 'contain';
        this.video.pause();
        this.video.removeAttribute('src');
        this.video
            .querySelectorAll('source')
            .forEach((source) => source.remove());
        this.video.load();
    }
    resume() {
        if (this._embedUrl) return;
        if (this.avplay.isActive) {
            this.avplay.resume();
            return;
        }
        if (this.restore?.failed) this.startRestore(this.restore.target);
        this.video
            .play()
            .catch(() => this.failure('Playback could not resume.'));
    }
    pause() {
        if (this._embedUrl) return;
        if (this.avplay.isActive) {
            this.avplay.pause();
            return;
        }
        this.video.pause();
    }
    toggle() {
        if (this.paused) this.resume();
        else this.pause();
    }
    seek(delta: number) {
        this.seekTo(this.currentTime + delta);
    }
    seekTo(seconds: number) {
        if (
            !this.item ||
            this.item.kind === 'live' ||
            !Number.isFinite(seconds)
        )
            return;
        if (this.avplay.isActive) {
            this.avplay.seekTo(seconds);
            return;
        }
        const target = Math.max(
            0,
            Number.isFinite(this.video.duration) && this.video.duration > 0
                ? Math.min(this.video.duration, seconds)
                : seconds
        );
        if (target > 0) {
            this.startRestore(target);
            this.tryRestore();
        } else {
            try {
                this.video.currentTime = 0;
                this.completed = false;
                this.cancelRestore();
            } catch {
                this.failure(
                    'This stream is not ready to seek. Try again after playback starts.'
                );
            }
        }
        this.changed();
    }
    private cancelRestore() {
        clearInterval(this.restoreTimer);
        this.restoreTimer = undefined;
        this.restore = undefined;
    }
    private startRestore(target: number) {
        this.cancelRestore();
        this.restore = {
            target,
            deadline: Date.now() + 30000,
            lastAttempt: -Infinity,
            attempted: false,
            failed: false,
        };
        this.restoreTimer = setInterval(() => this.tryRestore(), 250);
    }
    private tryRestore(confirm = false) {
        const pending = this.restore;
        const v = this.video;
        if (!pending || pending.failed || !this.item) return;
        // A setter may be accepted before the native pipeline actually seeks.
        // Keep the old saved progress until a media event confirms the result.
        const target =
            Number.isFinite(v.duration) && v.duration > 0
                ? Math.min(pending.target, Math.max(0, v.duration - 1))
                : pending.target;
        if (
            confirm &&
            pending.attempted &&
            !v.seeking &&
            v.readyState >= 2 &&
            Math.abs(v.currentTime - target) <= Math.min(2, target / 4)
        ) {
            this.completed = false;
            this.cancelRestore();
            return;
        }
        if (Date.now() >= pending.deadline) {
            pending.failed = true;
            clearInterval(this.restoreTimer);
            v.pause();
            this.failure(
                'Could not restore the saved position. It is preserved. Retry playback or choose a position on the timeline.'
            );
            this.changed();
            return;
        }
        // webOS may report metadata long before it accepts a VOD seek.
        if (
            !this.confirmed ||
            v.readyState < 2 ||
            v.seeking ||
            Date.now() - pending.lastAttempt < 750
        )
            return;
        let seekable = false;
        for (let i = 0; i < v.seekable.length; i++)
            if (v.seekable.start(i) <= target && v.seekable.end(i) >= target)
                seekable = true;
        if (
            !seekable &&
            (v.seekable.length ||
                v.readyState < 3 ||
                !Number.isFinite(v.duration) ||
                v.duration <= 0)
        )
            return;
        pending.lastAttempt = Date.now();
        try {
            v.currentTime = target;
            pending.attempted = true;
        } catch {
            // Readiness events and the bounded timer retry rejected early seeks.
        }
    }
    dispose() {
        this.stop();
        clearInterval(this.timer);
        clearInterval(this.stallTimer);
        Object.keys(this.handlers).forEach((name) =>
            this.video.removeEventListener(name, this.handlers[name])
        );
        document.removeEventListener('visibilitychange', this.visibility);
        window.removeEventListener('pagehide', this.visibility);
    }
}
