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
} from './avplay';
import { tvLog } from './tv-log';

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
    get audioTracks() {
        return this.avplay.isActive ? this.avplay.audioTracks : [];
    }
    get subtitleTracks() {
        return this.avplay.isActive ? this.avplay.subtitleTracks : [];
    }
    get activeAudioTrack() {
        return this.avplay.isActive ? this.avplay.activeAudioTrack : null;
    }
    get activeSubtitleTrack() {
        return this.avplay.isActive ? this.avplay.activeSubtitleTrack : null;
    }
    cycleAudioTrack() {
        const tracks = this.audioTracks;
        if (tracks.length < 2) return;
        const idx = tracks.findIndex((t) => t.index === this.activeAudioTrack);
        const next = tracks[(idx + 1) % tracks.length];
        this.avplay.selectAudioTrack(next.index);
    }
    cycleSubtitleTrack() {
        const tracks = this.subtitleTracks;
        if (!tracks.length) return;
        if (this.activeSubtitleTrack === null) {
            this.avplay.selectSubtitleTrack(tracks[0].index);
            return;
        }
        const idx = tracks.findIndex(
            (t) => t.index === this.activeSubtitleTrack
        );
        if (idx < 0 || idx === tracks.length - 1) {
            this.avplay.selectSubtitleTrack(null);
        } else {
            this.avplay.selectSubtitleTrack(tracks[idx + 1].index);
        }
    }
    private engine: TvPlayerEngine = 'auto';
    private bufferSeconds: TvBufferSeconds = 5;
    private displayRect?: AvPlayRect;
    private avplay: SamsungAvPlaySession;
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
        // webOS 5 needs explicit HLS transport selection. Keep the standard
        // <source> path on Tizen too; native Samsung playback needs device acceptance.
        const source = this.video.ownerDocument.createElement('source');
        source.src = url;
        source.type = 'application/vnd.apple.mpegurl';
        source.addEventListener('error', () => {
            // A rejected <source> need not emit an error on <video>.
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
    setDisplayMode(mode: 'fit' | 'fill' | 'stretch') {
        if (this.avplay.isActive) {
            this.avplay.setDisplayMode(mode);
        }
        this.video.style.objectFit =
            mode === 'fill' ? 'cover' : mode === 'stretch' ? 'fill' : 'contain';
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
        this.generation++;
        if (this.avplay.isActive) {
            this.avplay.stop();
        }
        this.video.pause();
        this.video.removeAttribute('src');
        this.video
            .querySelectorAll('source')
            .forEach((source) => source.remove());
        this.video.load();
    }
    resume() {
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
        Object.keys(this.handlers).forEach((name) =>
            this.video.removeEventListener(name, this.handlers[name])
        );
        document.removeEventListener('visibilitychange', this.visibility);
        window.removeEventListener('pagehide', this.visibility);
    }
}
