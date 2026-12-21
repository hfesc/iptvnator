import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { currentTvPlatform, restoreFocus } from '@iptvnator/tv/ui';
import { hasSamsungAvPlay } from '@iptvnator/tv/data-access';
import type { RefObject } from 'preact';
import type { VodSequence } from './use-vod-sequence';
import {
    episodeCode,
    getMediaVariants,
    mediaTitle,
    tvText,
} from '@iptvnator/tv/util';
import type { TvModel } from './use-tv';
import type { useLiveOverlay } from './live-overlay';
import type { useSeriesDetails } from './use-series-details';
import { UpNextCard, useUpNext } from './up-next-card';
import type { usePlayerControls } from './player-controls';
import {
    isProgressSaveNoticeFocused,
    ProgressSaveNotice,
} from './progress-save-notice';

type AspectMode = 'fit' | 'fill' | 'cinema' | 'stretch';
type TimeMode = 'remaining' | 'endsAt' | 'duration';
const SPEED_ORDER = [0.75, 1, 1.25, 1.5, 2];

function PlayerIcon({
    name,
}: {
    name:
        | 'back'
        | 'play'
        | 'pause'
        | 'rewind'
        | 'forward'
        | 'restart'
        | 'audio'
        | 'subtitles'
        | 'aspect'
        | 'speed'
        | 'info'
        | 'heart'
        | 'heartFilled'
        | 'channels'
        | 'guide'
        | 'variant';
}) {
    const paths: Record<typeof name, string> = {
        back: 'M15 18l-6-6 6-6',
        play: 'M7 5l12 7-12 7V5z',
        pause: 'M7 5h4v14H7V5zm6 0h4v14h-4V5z',
        rewind: 'M11 17l-6-5 6-5v10zm8 0l-6-5 6-5v10z',
        forward: 'M5 17l6-5-6-5v10zm8 0l6-5-6-5v10z',
        restart: 'M4 12a8 8 0 1 1 2.3 5.6M4 12V7m0 5h5',
        audio: 'M11 5L6 9H3v6h3l5 4V5zm4.5 3.5a5 5 0 0 1 0 7m2.8-9.8a9 9 0 0 1 0 12.6',
        subtitles: 'M4 6h16v12H4V6zm3 7h4m2 0h4m-10 3h7',
        aspect: 'M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4',
        speed: 'M13 3L4 14h7l-1 7 9-11h-7l1-7z',
        info: 'M12 16v-4m0-4h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
        heart: 'M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z',
        heartFilled:
            'M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z',
        channels: 'M4 7h16M4 12h16M4 17h10',
        guide: 'M4 5h16v14H4V5zm0 5h16M9 10v9',
        variant: 'M4 6h16v12H4V6zm4 0v12m8-12v12',
    };
    const filled = name === 'play' || name === 'pause' || name === 'heartFilled';
    return (
        <svg
            class="player-btn-icon"
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill={filled ? 'currentColor' : 'none'}
            stroke={filled ? 'none' : 'currentColor'}
            stroke-width="2.1"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            <path d={paths[name]} />
        </svg>
    );
}

function formatEndsAt(remainingSeconds: number): string {
    if (!Number.isFinite(remainingSeconds) || remainingSeconds <= 0) return '--:--';
    const ends = new Date(Date.now() + remainingSeconds * 1000);
    return ends.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatClock(date: Date): string {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDuration(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const total = Math.floor(seconds);
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hrs > 0) {
        return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function NativePlayerView({
    tv,
    video,
    controls,
    overlay,
    seriesDetails,
    back,
    openPlaylist,
    vod,
    previousChannel,
}: {
    tv: TvModel;
    video: RefObject<HTMLVideoElement>;
    controls: ReturnType<typeof usePlayerControls>;
    overlay: ReturnType<typeof useLiveOverlay>;
    seriesDetails: ReturnType<typeof useSeriesDetails>;
    back: () => void;
    openPlaylist: () => void;
    vod: VodSequence;
    previousChannel: { play: () => void; pending: boolean };
}) {
    const lang = tv.data.language;
    const current = tv.playing;
    const containerRef = useRef<HTMLDivElement>(null);
    const [aspect, setAspect] = useState<AspectMode>('fit');
    const [speed, setSpeed] = useState<number>(1);
    const [showInfo, setShowInfo] = useState(false);
    const [timeMode, setTimeMode] = useState<TimeMode>('remaining');
    const [indicator, setIndicator] = useState('');
    const indicatorTimer = useRef<ReturnType<typeof setTimeout>>();
    const [clock, setClock] = useState(() => formatClock(new Date()));

    const flashIndicator = (text: string) => {
        setIndicator(text);
        clearTimeout(indicatorTimer.current);
        indicatorTimer.current = setTimeout(() => setIndicator(''), 1100);
    };

    useEffect(() => {
        const onInfoKey = () => {
            if (tv.fullscreen) setShowInfo((s) => !s);
        };
        window.addEventListener('tv-player-info-toggle', onInfoKey);
        return () => {
            window.removeEventListener('tv-player-info-toggle', onInfoKey);
            clearTimeout(indicatorTimer.current);
        };
    }, [tv.fullscreen]);

    const platform = currentTvPlatform();
    const allowedAspects: AspectMode[] =
        platform === 'webos'
            ? []
            : platform === 'tizen'
              ? ['fit', 'fill', 'stretch']
              : ['fit', 'fill', 'cinema', 'stretch'];
    const variants = current ? getMediaVariants(current) : [];

    useEffect(() => {
        if (!tv.fullscreen) return;
        setClock(formatClock(new Date()));
        const timer = setInterval(() => setClock(formatClock(new Date())), 30000);
        return () => clearInterval(timer);
    }, [tv.fullscreen]);

    useEffect(() => {
        setAspect('fit');
        setSpeed(1);
        setShowInfo(false);
    }, [current?.id]);

    const activePlayer = tv.player.current;
    const embedUrl = activePlayer?.embedUrl ?? null;
    const streamInfo = activePlayer?.streamInfo;
    const isRecovering = !!activePlayer?.recovering;
    const usingAvPlay = !!activePlayer?.usingAvPlay;
    const isEnded = activePlayer?.ended ?? video.current?.ended ?? false;
    const isPaused = activePlayer?.paused ?? video.current?.paused ?? true;
    const currentTime =
        activePlayer?.currentTime ?? video.current?.currentTime ?? 0;
    const duration = activePlayer?.duration ?? video.current?.duration ?? 0;
    const remaining =
        Number.isFinite(duration) && duration > currentTime
            ? duration - currentTime
            : 0;
    const bufferingPercent = activePlayer?.bufferingPercent ?? null;
    const audioTracks = activePlayer?.audioTracks ?? [];
    const subtitleTracks = activePlayer?.subtitleTracks ?? [];
    const activeAudio = audioTracks.find(
        (t) => t.index === activePlayer?.activeAudioTrack
    );
    const activeSubtitle = subtitleTracks.find(
        (t) => t.index === activePlayer?.activeSubtitleTrack
    );
    const hasProgressWarning = !!tv.progressSaveNotice.message;

    const inGridPip = overlay.panel === 'grid' && !!current;
    useLayoutEffect(() => {
        if (!current || !hasSamsungAvPlay()) return;
        const syncRect = () => {
            if (tv.fullscreen && !inGridPip) {
                tv.player.current?.updateDisplayRect({
                    x: 0,
                    y: 0,
                    width: 1920,
                    height: 1080,
                });
                return;
            }
            const box = (
                inGridPip
                    ? document.querySelector('.grid-preview-slot')
                    : containerRef.current
            )?.getBoundingClientRect();
            const vw = window.innerWidth || 1920;
            const vh = window.innerHeight || 1080;
            if (!box || box.width <= 0 || box.height <= 0) return;
            const scaleX = 1920 / vw;
            const scaleY = 1080 / vh;
            tv.player.current?.updateDisplayRect({
                x: box.left * scaleX,
                y: box.top * scaleY,
                width: box.width * scaleX,
                height: box.height * scaleY,
            });
        };
        syncRect();
        window.addEventListener('resize', syncRect);
        return () => window.removeEventListener('resize', syncRect);
    }, [current?.id, tv.fullscreen, usingAvPlay, inGridPip]);

    const upNext = useUpNext(
        tv,
        video,
        vod,
        !!overlay.panel,
        controls.reveal,
        seriesDetails.busy
    );

    useLayoutEffect(() => {
        if (
            !isEnded ||
            !vod.next ||
            !tv.fullscreen ||
            isProgressSaveNoticeFocused()
        )
            return;
        let owns = true;
        restoreFocus(
            'player-next',
            '',
            undefined,
            () => owns && !isProgressSaveNoticeFocused()
        );
        return () => {
            owns = false;
        };
    }, [isEnded, vod.next?.id, tv.fullscreen]);

    const sourceName =
        tv.data.sources.find((source) => source.id === current?.sourceId)
            ?.name ?? '';

    const togglePlayback = () => {
        if (isEnded && current && current.kind !== 'live') {
            flashIndicator('↺ Reiniciando');
            tv.startOver(current);
            return;
        }
        flashIndicator(isPaused ? '▶ Reproduzir' : '⏸ Pausado');
        tv.player.current?.toggle();
    };

    const aspectName = (mode: AspectMode) =>
        mode === 'fill'
            ? 'Zoom 1.15x'
            : mode === 'cinema'
              ? 'Cinema 1.33x'
              : mode === 'stretch'
                ? tvText(lang, 'player.aspectStretch')
                : tvText(lang, 'player.aspectFit');

    const cycleAspect = () => {
        if (!allowedAspects.length) return;
        const next =
            allowedAspects[
                (allowedAspects.indexOf(aspect) + 1) % allowedAspects.length
            ];
        setAspect(next);
        tv.player.current?.setDisplayMode(next);
        flashIndicator(`⤢ ${aspectName(next)}`);
    };

    const handleCycleAudio = () => {
        const label = tv.player.current?.cycleAudioTrack();
        flashIndicator(label ? `🔊 ${label}` : '🔊 Faixa única');
    };

    const handleCycleSubtitle = () => {
        if (!subtitleTracks.length) {
            flashIndicator('💬 Sem legendas no stream');
            return;
        }
        const label = tv.player.current?.cycleSubtitleTrack();
        flashIndicator(
            label ? `💬 ${label}` : `💬 ${tvText(lang, 'player.off')}`
        );
    };

    const cycleSpeed = () => {
        const next =
            SPEED_ORDER[(SPEED_ORDER.indexOf(speed) + 1) % SPEED_ORDER.length];
        setSpeed(next);
        tv.player.current?.setPlaybackRate(next);
        flashIndicator(`⚡ ${next}x`);
    };

    const cycleVariant = () => {
        if (variants.length < 2 || !current) return;
        const idx = variants.findIndex((v) => v.id === current.id);
        const next = variants[(idx + 1) % variants.length];
        const nextWithVariants = {
            ...next,
            raw: { ...next.raw, __variants: variants },
        };
        const label = String(next.raw?.['__variantLabel'] ?? next.title);
        flashIndicator(`🎞 ${label}`);
        void tv.play(nextWithVariants);
    };

    const cycleTimeMode = () => {
        setTimeMode((m) =>
            m === 'remaining'
                ? 'endsAt'
                : m === 'endsAt'
                  ? 'duration'
                  : 'remaining'
        );
    };

    const aspectLabel = aspectName(aspect);

    const clickPicture = (event: MouseEvent) => {
        if (
            !tv.fullscreen ||
            overlay.panel ||
            !(event.target as Element | null)?.matches?.(
                'video, .player-controls'
            )
        )
            return;
        togglePlayback();
    };

    return (
        <div
            ref={containerRef}
            class={`native-player ${inGridPip ? 'grid-pip' : tv.fullscreen ? 'fullscreen' : 'preview'} ${usingAvPlay ? 'avplay' : ''}`}
            hidden={!current}
            onClick={clickPicture}
        >
            <video
                ref={video}
                playsInline
                preload="metadata"
                hidden={usingAvPlay || !!embedUrl}
            />
            {embedUrl ? (
                <iframe
                    class="player-embed-iframe"
                    src={embedUrl}
                    allow="autoplay; fullscreen; encrypted-media"
                    allowFullScreen
                    frameBorder="0"
                    title={current ? mediaTitle(current) : 'Google Drive Preview'}
                />
            ) : null}
            {hasSamsungAvPlay() ? (
                <object
                    id="av-player"
                    type="application/avplayer"
                    class="avplay-object"
                    hidden={!usingAvPlay || !!embedUrl}
                />
            ) : null}
            {tv.fullscreen && indicator ? (
                <div class="player-indicator-pill" role="status">
                    {indicator}
                </div>
            ) : null}
            {tv.fullscreen && upNext.card ? (
                <UpNextCard
                    buttonRef={upNext.buttonRef}
                    card={upNext.card}
                    collapsed={upNext.collapsed}
                    play={upNext.play}
                />
            ) : null}
            {tv.fullscreen && embedUrl ? (
                <div class="player-embed-bar">
                    <div class="actions">
                        <button
                            data-focus="player-back"
                            class="player-icon-btn"
                            aria-label={tvText(lang, 'player.back')}
                            onClick={back}
                        >
                            <PlayerIcon name="back" />
                            <span>{tvText(lang, 'player.back')}</span>
                        </button>
                        {vod.next ? (
                            <button
                                data-focus="player-next"
                                class="player-icon-btn"
                                onClick={() => vod.playNext()}
                            >
                                <span>
                                    {tvText(lang, 'player.nextEpisode')}
                                </span>
                            </button>
                        ) : null}
                        <span class="player-embed-title">
                            {current ? mediaTitle(current) : ''}
                            {current?.kind === 'episode' && episodeCode(current)
                                ? ` · ${episodeCode(current)}`
                                : ''}
                        </span>
                    </div>
                    <span class="player-meta-pill">Google Drive Preview</span>
                </div>
            ) : tv.fullscreen ? (
                <div
                    class={`player-controls ${controls.visible || tv.error || hasProgressWarning ? '' : 'dormant'}`}
                    data-controls-idle={
                        !controls.visible && !tv.error ? '' : undefined
                    }
                    hidden={!!overlay.panel}
                >
                    <div class="player-top">
                        <div class="actions">
                            <button
                                data-focus="player-back"
                                class="player-icon-btn"
                                aria-label={tvText(lang, 'player.back')}
                                onClick={back}
                            >
                                <PlayerIcon name="back" />
                                <span>{tvText(lang, 'player.back')}</span>
                            </button>
                            {current?.kind === 'live' ? (
                                <>
                                    {tv.previousChannel ? (
                                        <button
                                            data-focus="player-previous"
                                            disabled={previousChannel.pending}
                                            onClick={previousChannel.play}
                                        >
                                            {tvText(
                                                lang,
                                                'player.previousChannel'
                                            )}{' '}
                                            · {tv.previousChannel.title}
                                        </button>
                                    ) : null}
                                    <button
                                        data-focus="player-channels"
                                        class="player-icon-btn"
                                        onClick={overlay.openChannels}
                                    >
                                        <PlayerIcon name="channels" />
                                        <span>
                                            {tvText(lang, 'player.channels')}
                                        </span>
                                    </button>
                                    <button
                                        data-focus="player-grid"
                                        class="player-icon-btn"
                                        onClick={overlay.openGrid}
                                    >
                                        <PlayerIcon name="guide" />
                                        <span>
                                            {tvText(lang, 'player.tvGuide')}
                                        </span>
                                    </button>
                                    <button
                                        data-focus="player-guide"
                                        onClick={overlay.openGuide}
                                    >
                                        {tvText(lang, 'player.programme')}
                                    </button>
                                </>
                            ) : null}
                        </div>
                        <div class="player-top-badges">
                            <span
                                class={
                                    current?.kind === 'live'
                                        ? 'player-live-pill'
                                        : 'player-meta-pill'
                                }
                            >
                                {current?.kind === 'live'
                                    ? `● ${tvText(lang, 'player.liveBadge')}`
                                    : tvText(lang, 'player.vodBadge')}
                            </span>
                            <span class="player-meta-pill">
                                {streamInfo
                                    ? `${streamInfo.engine}${streamInfo.resolution !== '—' && streamInfo.resolution !== 'Hardware AVPlay' ? ` · ${streamInfo.resolution}` : ''}`
                                    : usingAvPlay
                                      ? `AVPlay · ${tv.data.avplayBufferSeconds}s`
                                      : 'HTML5'}
                            </span>
                            {streamInfo && streamInfo.bufferAhead > 0 ? (
                                <span class="player-meta-pill">
                                    Buffer {streamInfo.bufferAhead.toFixed(1)}s
                                </span>
                            ) : null}
                            <span class="player-meta-pill">{clock}</span>
                        </div>
                    </div>

                    {showInfo ? (
                        <div class="player-tech-hud" role="status">
                            <div>
                                <strong>Engine:</strong>{' '}
                                {streamInfo?.engine ??
                                    (usingAvPlay ? 'Samsung AVPlay' : 'HTML5')}{' '}
                                ({streamInfo?.format ?? '—'})
                            </div>
                            <div>
                                <strong>Resolução:</strong>{' '}
                                {streamInfo?.resolution ?? '—'}
                            </div>
                            <div>
                                <strong>Buffer à frente:</strong>{' '}
                                {streamInfo
                                    ? `${streamInfo.bufferAhead.toFixed(1)}s`
                                    : `${tv.data.avplayBufferSeconds}s`}
                            </div>
                            {streamInfo?.bitrateKbps ? (
                                <div>
                                    <strong>Bitrate:</strong>{' '}
                                    {(streamInfo.bitrateKbps / 1000).toFixed(2)}{' '}
                                    Mbps
                                </div>
                            ) : null}
                            <div>
                                <strong>Codecs:</strong>{' '}
                                {streamInfo?.codecs || 'Auto'}
                            </div>
                            {streamInfo?.droppedFrames !== null &&
                            streamInfo?.droppedFrames !== undefined ? (
                                <div>
                                    <strong>Quadros perdidos:</strong>{' '}
                                    {streamInfo.droppedFrames}
                                </div>
                            ) : null}
                            <div>
                                <strong>Anti-travamento:</strong>{' '}
                                {streamInfo?.recoveries ?? 0} recuperações
                            </div>
                            <div>
                                <strong>Fonte:</strong> {sourceName || '—'}
                            </div>
                            <div>
                                <strong>{tvText(lang, 'player.aspect')}:</strong>{' '}
                                {aspectLabel}
                            </div>
                            <div>
                                <strong>{tvText(lang, 'player.audio')}:</strong>{' '}
                                {activeAudio?.label ?? 'Padrão'} (
                                {audioTracks.length || 1})
                            </div>
                            <div>
                                <strong>
                                    {tvText(lang, 'player.subtitles')}:
                                </strong>{' '}
                                {activeSubtitle?.label ??
                                    tvText(lang, 'player.off')}{' '}
                                ({subtitleTracks.length})
                            </div>
                        </div>
                    ) : null}

                    <div class="player-bottom">
                        <span class="eyebrow">
                            {current?.season
                                ? `T${current.season} · E${current.episode}`
                                : sourceName || 'IPTVNATOR TV'}
                        </span>
                        <h1>{current && mediaTitle(current)}</h1>
                        {current?.kind === 'episode' ? (
                            <p class="muted">{current.title}</p>
                        ) : null}

                        {current?.kind !== 'live' ? (
                            <div class="player-scrubber">
                                <div class="player-scrubber-times">
                                    <span>{formatDuration(currentTime)}</span>
                                    <button
                                        type="button"
                                        class="player-time-toggle"
                                        data-tv-pointer-only
                                        onClick={cycleTimeMode}
                                    >
                                        {timeMode === 'endsAt'
                                            ? `${lang === 'en' ? 'Ends at' : 'Termina às'} ${formatEndsAt(remaining)}`
                                            : timeMode === 'duration'
                                              ? formatDuration(duration)
                                              : `-${formatDuration(remaining)} / ${formatDuration(duration)}`}
                                    </button>
                                </div>
                                <input
                                    aria-label={tvText(lang, 'player.position')}
                                    type="range"
                                    min="0"
                                    max={
                                        Number.isFinite(duration) ? duration : 0
                                    }
                                    value={currentTime}
                                    onInput={(e) => {
                                        tv.player.current?.seekTo(
                                            Number(e.currentTarget.value)
                                        );
                                    }}
                                />
                            </div>
                        ) : null}

                        <div class="actions">
                            {current?.kind !== 'live' && current ? (
                                <button
                                    class="player-icon-btn"
                                    aria-label={tvText(lang, 'player.restart')}
                                    onClick={() => tv.startOver(current)}
                                >
                                    <PlayerIcon name="restart" />
                                    <span>{tvText(lang, 'player.restart')}</span>
                                </button>
                            ) : null}
                            {current?.kind !== 'live' ? (
                                <button
                                    class="player-icon-btn"
                                    aria-label="Voltar 15 segundos"
                                    onClick={() => {
                                        flashIndicator('↺ −15s');
                                        tv.player.current?.seek(-15);
                                    }}
                                >
                                    <PlayerIcon name="rewind" />
                                    <span>−15s</span>
                                </button>
                            ) : null}
                            <button
                                data-focus="player-toggle"
                                class="primary player-icon-btn"
                                aria-label={
                                    isPaused
                                        ? tvText(lang, 'player.play')
                                        : tvText(lang, 'player.pause')
                                }
                                onFocus={controls.reveal}
                                onClick={togglePlayback}
                            >
                                <PlayerIcon
                                    name={
                                        isEnded && current?.kind !== 'live'
                                            ? 'restart'
                                            : isPaused
                                              ? 'play'
                                              : 'pause'
                                    }
                                />
                                <span>
                                    {isEnded && current?.kind !== 'live'
                                        ? tvText(lang, 'player.watchAgain')
                                        : isPaused
                                          ? tvText(lang, 'player.play')
                                          : tvText(lang, 'player.pause')}
                                </span>
                            </button>
                            {current?.kind !== 'live' ? (
                                <button
                                    class="player-icon-btn"
                                    aria-label="Avançar 30 segundos"
                                    onClick={() => {
                                        flashIndicator('+30s ↻');
                                        tv.player.current?.seek(30);
                                    }}
                                >
                                    <PlayerIcon name="forward" />
                                    <span>+30s</span>
                                </button>
                            ) : null}
                            {vod.next ? (
                                <button
                                    class={isEnded ? 'primary' : ''}
                                    data-focus="player-next"
                                    disabled={vod.activating}
                                    onClick={() => void vod.playNext()}
                                >
                                    {tvText(lang, 'player.nextEpisode')} ·{' '}
                                    {episodeCode(vod.next)} →
                                </button>
                            ) : null}
                            {current?.kind === 'episode' ? (
                                <button
                                    data-focus="player-series-details"
                                    disabled={seriesDetails.busy}
                                    onClick={() =>
                                        void seriesDetails.open(current)
                                    }
                                >
                                    {seriesDetails.busy
                                        ? tvText(lang, 'hero.findingSeries')
                                        : tvText(lang, 'player.seriesDetails')}
                                </button>
                            ) : null}
                            {current?.kind === 'live' ? (
                                <button
                                    data-focus="player-playlist"
                                    onClick={openPlaylist}
                                >
                                    {tvText(lang, 'player.goToPlaylist')}
                                </button>
                            ) : null}
                        </div>

                        <div class="player-pro-bar">
                            <button
                                data-focus="player-audio"
                                class="player-icon-btn"
                                aria-label={tvText(lang, 'player.audio')}
                                onClick={handleCycleAudio}
                            >
                                <PlayerIcon name="audio" />
                                <span>
                                    {activeAudio?.label ?? 'Padrão'}
                                </span>
                            </button>
                            <button
                                data-focus="player-subtitles"
                                class="player-icon-btn"
                                aria-label={tvText(lang, 'player.subtitles')}
                                onClick={handleCycleSubtitle}
                            >
                                <PlayerIcon name="subtitles" />
                                <span>
                                    {activeSubtitle?.label ??
                                        tvText(lang, 'player.off')}
                                </span>
                            </button>
                            {variants.length > 1 ? (
                                <button
                                    data-focus="player-variant"
                                    class="player-icon-btn"
                                    aria-label="Trocar versão"
                                    onClick={cycleVariant}
                                >
                                    <PlayerIcon name="variant" />
                                    <span>
                                        {String(
                                            current?.raw?.['__variantLabel'] ??
                                                'Versão'
                                        )}
                                    </span>
                                </button>
                            ) : null}
                            {allowedAspects.length > 0 ? (
                                <button
                                    data-focus="player-aspect"
                                    class="player-icon-btn"
                                    aria-label={tvText(lang, 'player.aspect')}
                                    onClick={cycleAspect}
                                >
                                    <PlayerIcon name="aspect" />
                                    <span>{aspectLabel}</span>
                                </button>
                            ) : null}
                            {current?.kind !== 'live' ? (
                                <button
                                    data-focus="player-speed"
                                    class="player-icon-btn"
                                    aria-label={tvText(lang, 'player.speed')}
                                    onClick={cycleSpeed}
                                >
                                    <PlayerIcon name="speed" />
                                    <span>{speed}x</span>
                                </button>
                            ) : null}
                            <button
                                data-focus="player-info"
                                class="player-icon-btn"
                                aria-label={tvText(lang, 'player.info')}
                                aria-pressed={showInfo}
                                onClick={() => setShowInfo((s) => !s)}
                            >
                                <PlayerIcon name="info" />
                                <span>{tvText(lang, 'player.info')}</span>
                            </button>
                            <button
                                class="tv-toggle player-icon-btn"
                                aria-label={
                                    current && tv.isFavorite(current)
                                        ? tvText(lang, 'player.saved')
                                        : tvText(lang, 'player.save')
                                }
                                aria-pressed={
                                    !!current && tv.isFavorite(current)
                                }
                                onClick={() => current && tv.favorite(current)}
                            >
                                <PlayerIcon
                                    name={
                                        current && tv.isFavorite(current)
                                            ? 'heartFilled'
                                            : 'heart'
                                    }
                                />
                                <span>
                                    {current && tv.isFavorite(current)
                                        ? tvText(lang, 'player.saved')
                                        : tvText(lang, 'player.save')}
                                </span>
                            </button>
                        </div>

                        {isRecovering ? (
                            <p role="status">
                                Recuperando transmissão automaticamente…
                            </p>
                        ) : null}

                        {bufferingPercent !== null ? (
                            <p role="status">
                                {tvText(lang, 'player.buffering')}{' '}
                                {bufferingPercent}%
                            </p>
                        ) : null}
                        {tv.player.current?.restoringPosition ? (
                            <p role="status">
                                {tvText(lang, 'player.restoring')}
                            </p>
                        ) : null}
                        {tv.error ? (
                            <div role="alert" class="error">
                                {tv.error}
                                {tv.errorRetry ? (
                                    <button onClick={tv.errorRetry}>
                                        {tv.errorRetryLabel}
                                    </button>
                                ) : null}
                                <button onClick={() => tv.setError('')}>
                                    {tvText(lang, 'player.dismiss')}
                                </button>
                            </div>
                        ) : null}
                        <ProgressSaveNotice
                            notice={tv.progressSaveNotice}
                            focusFallback="player-toggle"
                        />
                    </div>
                </div>
            ) : null}
        </div>
    );
}
