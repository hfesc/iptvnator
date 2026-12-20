import { useLayoutEffect, useRef } from 'preact/hooks';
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
    const current = tv.playing;
    const containerRef = useRef<HTMLDivElement>(null);
    const activePlayer = tv.player.current;
    const usingAvPlay = !!activePlayer?.usingAvPlay;
    const isEnded = activePlayer?.ended ?? video.current?.ended ?? false;
    const isPaused = activePlayer?.paused ?? video.current?.paused ?? true;
    const currentTime =
        activePlayer?.currentTime ?? video.current?.currentTime ?? 0;
    const duration = activePlayer?.duration ?? video.current?.duration ?? 0;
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
            ?.name ?? 'Source unavailable';
    const time = (seconds: number) =>
        Number.isFinite(seconds)
            ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
            : 'LIVE';
    // Same action as the Play/Pause button: an ended title starts over.
    const togglePlayback = () =>
        isEnded && current && current.kind !== 'live'
            ? tv.startOver(current)
            : tv.player.current?.toggle();
    // The visible controls layer sits over the video and receives bare picture clicks.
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
                        <button data-focus="player-back" onClick={back}>
                            {tvText(tv.data.language, 'player.back')}
                        </button>
                        {current?.kind === 'live' ? (
                            <div class="actions">
                                {tv.previousChannel ? (
                                    <button
                                        data-focus="player-previous"
                                        disabled={previousChannel.pending}
                                        onClick={previousChannel.play}
                                    >
                                        Previous channel ·{' '}
                                        {tv.previousChannel.title}
                                    </button>
                                ) : null}
                                <button
                                    data-focus="player-channels"
                                    onClick={overlay.openChannels}
                                >
                                    Channels
                                </button>
                                <button
                                    data-focus="player-grid"
                                    onClick={overlay.openGrid}
                                >
                                    TV Guide
                                </button>
                                <button
                                    data-focus="player-guide"
                                    onClick={overlay.openGuide}
                                >
                                    Programme
                                </button>
                            </div>
                        ) : null}
                        <span>
                            {current?.kind === 'live'
                                ? 'LIVE TELEVISION'
                                : 'NOW WATCHING'}
                        </span>
                    </div>
                    <div class="player-bottom">
                        <span class="eyebrow">
                            {current?.season
                                ? `SEASON ${current.season} · EPISODE ${current.episode}`
                                : 'IPTVNATOR TV'}
                        </span>
                        <h1>{current && mediaTitle(current)}</h1>
                        <p class="player-source-name">{sourceName}</p>
                        {current?.kind === 'episode' ? (
                            <p>{current.title}</p>
                        ) : null}
                        {isEnded && current?.kind === 'episode' ? (
                            <p role="status">
                                Episode finished.{' '}
                                {vod.next
                                    ? vod.activating
                                        ? 'Playing the next episode…'
                                        : 'Choose Next episode to continue.'
                                    : vod.busy
                                      ? 'Finding the next episode…'
                                      : vod.failed
                                        ? 'Next episode is unavailable.'
                                        : 'No next episode was supplied.'}
                            </p>
                        ) : null}
                        {current?.kind === 'episode' && vod.failed ? (
                            <button onClick={vod.retry}>
                                Retry next episode
                            </button>
                        ) : null}
                        <div class="actions">
                            {vod.next ? (
                                <button
                                    class={isEnded ? 'primary' : ''}
                                    data-focus="player-next"
                                    disabled={vod.activating}
                                    onClick={() => void vod.playNext()}
                                >
                                    Next episode · {episodeCode(vod.next)} →
                                </button>
                            ) : null}
                            <button
                                data-focus="player-toggle"
                                class="primary"
                                onFocus={controls.reveal}
                                onClick={togglePlayback}
                            >
                                {isEnded && current?.kind !== 'live'
                                    ? 'Watch again ▶'
                                    : isPaused
                                      ? 'Play ▶'
                                      : 'Pause Ⅱ'}
                            </button>
                            {current?.kind === 'episode' ? (
                                <button
                                    data-focus="player-series-details"
                                    disabled={seriesDetails.busy}
                                    onClick={() =>
                                        void seriesDetails.open(current)
                                    }
                                >
                                    {seriesDetails.busy
                                        ? 'Finding series…'
                                        : 'Series details →'}
                                </button>
                            ) : null}
                            {current?.kind !== 'live' ? (
                                <>
                                    <button
                                        onClick={() =>
                                            tv.player.current?.seek(-10)
                                        }
                                    >
                                        −10 sec
                                    </button>
                                    <button
                                        onClick={() =>
                                            tv.player.current?.seek(10)
                                        }
                                    >
                                        +10 sec
                                    </button>
                                    <span>
                                        {time(currentTime)} /{' '}
                                        {time(duration)}
                                    </span>
                                </>
                            ) : null}
                            {current?.kind === 'live' ? (
                                <button
                                    data-focus="player-playlist"
                                    onClick={openPlaylist}
                                >
                                    Go to playlist
                                </button>
                            ) : null}
                            {audioTracks.length > 1 ? (
                                    <button
                                        data-focus="player-audio"
                                        onClick={() =>
                                            tv.player.current?.cycleAudioTrack()
                                        }
                                    >
                                        {tvText(tv.data.language, 'player.audio')}
                                        : {activeAudio?.label ?? 'Default'}
                                    </button>
                                ) : null}
                                {subtitleTracks.length > 0 ? (
                                    <button
                                        data-focus="player-subtitles"
                                        onClick={() =>
                                            tv.player.current?.cycleSubtitleTrack()
                                        }
                                    >
                                        {tvText(
                                            tv.data.language,
                                            'player.subtitles'
                                        )}
                                        :{' '}
                                        {activeSubtitle?.label ??
                                            tvText(
                                                tv.data.language,
                                                'player.off'
                                            )}
                                    </button>
                            ) : null}
                            <button
                                class="tv-toggle"
                                aria-pressed={
                                    !!current && tv.isFavorite(current)
                                }
                                onClick={() => current && tv.favorite(current)}
                            >
                                {current && tv.isFavorite(current)
                                    ? '♥ Saved'
                                    : '♡ Save'}
                            </button>
                        </div>
                        {current?.kind !== 'live' ? (
                            <label class="seek">
                                Playback position
                                <input
                                    aria-label="Playback position"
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
                            </label>
                        ) : null}
                        {bufferingPercent !== null ? (
                            <p role="status">
                                {tvText(tv.data.language, 'player.buffering')}{' '}
                                {bufferingPercent}%
                            </p>
                        ) : null}
                        {tv.player.current?.restoringPosition ? (
                            <p role="status">Restoring saved position…</p>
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
                                    Dismiss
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
