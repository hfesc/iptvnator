import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { restoreFocus } from '@iptvnator/tv/ui';
import { hasSamsungAvPlay } from '@iptvnator/tv/data-access';
import type { RefObject } from 'preact';
import type { VodSequence } from './use-vod-sequence';
import { episodeCode, mediaTitle, tvText } from '@iptvnator/tv/util';
import type { TvModel } from './use-tv';
import type { useLiveOverlay } from './live-overlay';
import type { useSeriesDetails } from './use-series-details';
import { UpNextCard, useUpNext } from './up-next-card';
import type { usePlayerControls } from './player-controls';
import {
    isProgressSaveNoticeFocused,
    ProgressSaveNotice,
} from './progress-save-notice';

type AspectMode = 'fit' | 'fill' | 'stretch';
const ASPECT_ORDER: AspectMode[] = ['fit', 'fill', 'stretch'];
const SPEED_ORDER = [0.75, 1, 1.25, 1.5, 2];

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
    const [clock, setClock] = useState(() => formatClock(new Date()));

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

    useLayoutEffect(() => {
        if (!current || !hasSamsungAvPlay()) return;
        const syncRect = () => {
            if (tv.fullscreen) {
                tv.player.current?.updateDisplayRect({
                    x: 0,
                    y: 0,
                    width: 1920,
                    height: 1080,
                });
                return;
            }
            const box = containerRef.current?.getBoundingClientRect();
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
    }, [current?.id, tv.fullscreen, usingAvPlay]);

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

    const togglePlayback = () =>
        isEnded && current && current.kind !== 'live'
            ? tv.startOver(current)
            : tv.player.current?.toggle();

    const cycleAspect = () => {
        const next =
            ASPECT_ORDER[
                (ASPECT_ORDER.indexOf(aspect) + 1) % ASPECT_ORDER.length
            ];
        setAspect(next);
        tv.player.current?.setDisplayMode(next);
    };

    const cycleSpeed = () => {
        const next =
            SPEED_ORDER[(SPEED_ORDER.indexOf(speed) + 1) % SPEED_ORDER.length];
        setSpeed(next);
        tv.player.current?.setPlaybackRate(next);
    };

    const aspectLabel =
        aspect === 'fill'
            ? tvText(lang, 'player.aspectFill')
            : aspect === 'stretch'
              ? tvText(lang, 'player.aspectStretch')
              : tvText(lang, 'player.aspectFit');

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
            class={`native-player ${tv.fullscreen ? 'fullscreen' : 'preview'} ${usingAvPlay ? 'avplay' : ''}`}
            hidden={!current}
            onClick={clickPicture}
        >
            <video
                ref={video}
                playsInline
                preload="metadata"
                hidden={usingAvPlay}
            />
            {hasSamsungAvPlay() ? (
                <object
                    id="av-player"
                    type="application/avplayer"
                    class="avplay-object"
                    hidden={!usingAvPlay}
                />
            ) : null}
            {tv.fullscreen && upNext.card ? (
                <UpNextCard
                    buttonRef={upNext.buttonRef}
                    card={upNext.card}
                    collapsed={upNext.collapsed}
                    play={upNext.play}
                />
            ) : null}
            {tv.fullscreen ? (
                <div
                    class={`player-controls ${controls.visible || tv.error || hasProgressWarning ? '' : 'dormant'}`}
                    data-controls-idle={
                        !controls.visible && !tv.error ? '' : undefined
                    }
                    hidden={!!overlay.panel}
                >
                    <div class="player-top">
                        <div class="actions">
                            <button data-focus="player-back" onClick={back}>
                                {tvText(lang, 'player.back')}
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
                                        onClick={overlay.openChannels}
                                    >
                                        {tvText(lang, 'player.channels')}
                                    </button>
                                    <button
                                        data-focus="player-grid"
                                        onClick={overlay.openGrid}
                                    >
                                        {tvText(lang, 'player.tvGuide')}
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
                                {usingAvPlay
                                    ? `AVPlay · ${tv.data.avplayBufferSeconds}s`
                                    : 'HTML5'}
                            </span>
                            <span class="player-meta-pill">{clock}</span>
                        </div>
                    </div>

                    {showInfo ? (
                        <div class="player-tech-hud" role="status">
                            <div>
                                <strong>Engine:</strong>{' '}
                                {usingAvPlay
                                    ? `Samsung AVPlay (Buffer ${tv.data.avplayBufferSeconds}s)`
                                    : 'HTML5 <video>'}
                            </div>
                            <div>
                                <strong>Fonte:</strong> {sourceName || '—'}
                            </div>
                            <div>
                                <strong>{tvText(lang, 'player.aspect')}:</strong>{' '}
                                {aspectLabel}
                            </div>
                            {current?.kind !== 'live' ? (
                                <div>
                                    <strong>
                                        {tvText(lang, 'player.speed')}:
                                    </strong>{' '}
                                    {speed}x
                                </div>
                            ) : null}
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
                                    <span>
                                        -{formatDuration(remaining)} /{' '}
                                        {formatDuration(duration)}
                                    </span>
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
                                    onClick={() => tv.startOver(current)}
                                >
                                    {tvText(lang, 'player.restart')}
                                </button>
                            ) : null}
                            {current?.kind !== 'live' ? (
                                <button
                                    onClick={() => tv.player.current?.seek(-15)}
                                >
                                    ↺ −15s
                                </button>
                            ) : null}
                            <button
                                data-focus="player-toggle"
                                class="primary"
                                onFocus={controls.reveal}
                                onClick={togglePlayback}
                            >
                                {isEnded && current?.kind !== 'live'
                                    ? tvText(lang, 'player.watchAgain')
                                    : isPaused
                                      ? tvText(lang, 'player.play')
                                      : tvText(lang, 'player.pause')}
                            </button>
                            {current?.kind !== 'live' ? (
                                <button
                                    onClick={() => tv.player.current?.seek(30)}
                                >
                                    +30s ↻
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
                            {audioTracks.length > 1 ? (
                                <button
                                    data-focus="player-audio"
                                    onClick={() =>
                                        tv.player.current?.cycleAudioTrack()
                                    }
                                >
                                    🔊 {tvText(lang, 'player.audio')}:{' '}
                                    {activeAudio?.label ?? 'Padrão'}
                                </button>
                            ) : null}
                            {subtitleTracks.length > 0 ? (
                                <button
                                    data-focus="player-subtitles"
                                    onClick={() =>
                                        tv.player.current?.cycleSubtitleTrack()
                                    }
                                >
                                    💬 {tvText(lang, 'player.subtitles')}:{' '}
                                    {activeSubtitle?.label ??
                                        tvText(lang, 'player.off')}
                                </button>
                            ) : null}
                            <button
                                data-focus="player-aspect"
                                onClick={cycleAspect}
                            >
                                ⤢ {tvText(lang, 'player.aspect')}:{' '}
                                {aspectLabel}
                            </button>
                            {current?.kind !== 'live' ? (
                                <button
                                    data-focus="player-speed"
                                    onClick={cycleSpeed}
                                >
                                    ⚡ {tvText(lang, 'player.speed')}: {speed}x
                                </button>
                            ) : null}
                            <button
                                data-focus="player-info"
                                aria-pressed={showInfo}
                                onClick={() => setShowInfo((s) => !s)}
                            >
                                ℹ {tvText(lang, 'player.info')}
                            </button>
                            <button
                                class="tv-toggle"
                                aria-pressed={
                                    !!current && tv.isFavorite(current)
                                }
                                onClick={() => current && tv.favorite(current)}
                            >
                                {current && tv.isFavorite(current)
                                    ? tvText(lang, 'player.saved')
                                    : tvText(lang, 'player.save')}
                            </button>
                        </div>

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
