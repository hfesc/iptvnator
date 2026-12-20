import { isBackKey, tvText } from '@iptvnator/tv/util';
import { LiveChannels } from './live-channels';
import { useLiveBrowse } from './use-live-browse';
import { useEffect, useRef } from 'preact/hooks';
import { TvModel } from './use-tv';
export function Live({
    tv,
    browse,
    overlayOpen,
    openGuide,
    openGrid,
}: {
    tv: TvModel;
    browse: ReturnType<typeof useLiveBrowse>;
    overlayOpen: boolean;
    openGuide: () => void;
    openGrid: () => void;
}) {
    const guide = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (guide.current) guide.current.scrollTop = 0;
    }, [tv.selected?.id]);
    const selected = tv.selected;
    return (
        <div
            class="live-layout"
            onKeyDown={(event) => {
                if (
                    !tv.fullscreen &&
                    !browse.categoriesOpen &&
                    isBackKey(event)
                ) {
                    event.preventDefault();
                    event.stopPropagation();
                    browse.back();
                }
            }}
        >
            {!overlayOpen ? <LiveChannels tv={tv} browse={browse} /> : <div />}
            <section class="live-information">
                <div class="preview-placeholder">
                    {tv.playing ? (
                        <button
                            class="preview-open"
                            data-focus="live-fullscreen"
                            onClick={() => {
                                if (tv.playing) void tv.play(tv.playing);
                            }}
                            aria-label="Open fullscreen"
                        >
                            {tvText(tv.data.language, 'live.fullscreen')}
                        </button>
                    ) : (
                        <span>
                            {tvText(tv.data.language, 'live.selectPreview')}
                        </span>
                    )}
                </div>
                <div class="section-title">
                    <h2>
                        {selected?.title ??
                            tvText(tv.data.language, 'live.guide')}
                    </h2>
                    <p class="muted source-name">
                        {
                            tv.data.sources.find(
                                (source) => source.id === selected?.sourceId
                            )?.name
                        }
                    </p>
                    <div class="actions">
                        <button data-focus="live-grid-guide" onClick={openGrid}>
                            {tvText(tv.data.language, 'live.tvGuide')}
                        </button>
                        <button
                            data-focus="live-expand-guide"
                            onClick={openGuide}
                            disabled={!selected}
                        >
                            {tvText(tv.data.language, 'live.expandGuide')}
                        </button>
                        {selected ? (
                            <button
                                aria-label="Favorite channel"
                                onClick={() => tv.favorite(selected)}
                            >
                                {tv.isFavorite(selected)
                                    ? tvText(tv.data.language, 'player.saved')
                                    : tvText(
                                          tv.data.language,
                                          'live.saveChannel'
                                      )}
                            </button>
                        ) : null}
                    </div>
                </div>
                <div
                    class="programme-list"
                    ref={guide}
                    tabIndex={0}
                    data-tv-scroll
                    data-focus="live-guide"
                    role="region"
                    aria-label="Programme guide"
                    onKeyDown={(event) => {
                        const pane = event.currentTarget;
                        const down =
                            event.key === 'ArrowDown' || event.keyCode === 40;
                        const up =
                            event.key === 'ArrowUp' || event.keyCode === 38;
                        if (down || (up && pane.scrollTop > 0)) {
                            event.preventDefault();
                            event.stopPropagation();
                            pane.scrollTop += down ? 100 : -100;
                        }
                    }}
                >
                    {tv.data.epg ? (
                        <>
                            {tv.epg.slice(0, 12).map((p) => (
                                <div class="programme">
                                    <time>
                                        {new Date(p.start).toLocaleTimeString(
                                            [],
                                            {
                                                hour: '2-digit',
                                                minute: '2-digit',
                                            }
                                        )}
                                    </time>
                                    <div>
                                        <strong>{p.title}</strong>
                                        <small>
                                            {p.start <= Date.now() &&
                                            p.end > Date.now()
                                                ? 'Now playing'
                                                : new Date(
                                                      p.end
                                                  ).toLocaleTimeString([], {
                                                      hour: '2-digit',
                                                      minute: '2-digit',
                                                  })}
                                        </small>
                                    </div>
                                </div>
                            ))}
                            {!tv.epg.length ? (
                                <p class="muted">
                                    {tv.epgError ||
                                        'No programme information supplied.'}
                                </p>
                            ) : null}
                        </>
                    ) : null}
                </div>
            </section>
        </div>
    );
}
