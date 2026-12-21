import { Empty, TvSelect, TvDescription } from '@iptvnator/tv/ui';
import { TvModel } from './use-tv';
import { TvMetadata, backendUrl } from '@iptvnator/tv/data-access';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { restoreFocus } from '@iptvnator/tv/ui';
import { EpisodeRail } from './episode-rail';
import { MoreActions, WatchOptions, WatchStatus } from './watch-actions';
import {
    extractMediaRating,
    getMediaVariants,
    mediaTitle,
    parseTitleVariant,
    setCachedRatings,
    tvText,
    watchLabel,
    watchState,
    resumeLabel,
    seriesAction,
    episodeCode,
    type Media,
} from '@iptvnator/tv/util';
import { MetadataCredits } from './metadata-credits';
import { MetadataChips } from './metadata-chips';
import { useEpisodeMetadata } from './use-episode-metadata';
export function Detail({
    tv,
    metadataClient,
    metadataLoading,
    season,
    selectSeason,
}: {
    tv: TvModel;
    metadataClient: TvMetadata;
    metadataLoading: boolean;
    season?: number;
    selectSeason: (season: number) => void;
}) {
    const item = tv.selected ?? tv.route.item;
    const [extRatings, setExtRatings] = useState<{
        imdb?: string;
        rottenTomatoes?: string;
        metacritic?: string;
    } | null>(null);
    useEffect(() => {
        setExtRatings(null);
        const lib = tv.data.library;
        if (!item || !lib?.url || (item.kind !== 'movie' && item.kind !== 'series'))
            return;
        const abort = new AbortController();
        const clean = parseTitleVariant(item.title).cleanTitle;
        const qs = new URLSearchParams({
            title: clean,
            ...(item.year ? { year: item.year } : {}),
            kind: item.kind,
        });
        const base = backendUrl(lib.url);
        void fetch(`${base}/v1/ratings?${qs.toString()}`, {
            signal: abort.signal,
            headers: lib.token ? { Authorization: `Bearer ${lib.token}` } : {},
        })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (!abort.signal.aborted && data) {
                    setExtRatings(data);
                    setCachedRatings(item, data);
                }
            })
            .catch(() => undefined);
        return () => abort.abort();
    }, [item?.id, tv.data.library?.url]);
    const variants: Media[] = (() => {
        if (!item) return [];
        const embedded = getMediaVariants(item);
        if (embedded.length > 1) return embedded;
        const targetKey = parseTitleVariant(item.title).normalizedKey;
        const pool = [...tv.catalog.items, ...tv.home];
        const seen = new Set<string>([item.id]);
        const matches: Media[] = [item];
        for (const candidate of pool) {
            if (
                candidate.kind === item.kind &&
                !seen.has(candidate.id) &&
                parseTitleVariant(candidate.title).normalizedKey === targetKey
            ) {
                seen.add(candidate.id);
                matches.push(candidate);
            }
        }
        return matches.length > 1 ? matches : [];
    })();
    const itemRating = item ? extractMediaRating(item) : undefined;
    const seasons = Array.from(
        new Set(tv.episodes.map((e) => e.season ?? 1))
    ).sort((a, b) => a - b);
    const currentSeason =
        season && seasons.includes(season) ? season : seasons[0];
    const metadata = useEpisodeMetadata(
        item,
        tv.episodes,
        currentSeason,
        metadataClient
    );
    const entryFocus = useRef(true);
    const primary =
        item?.kind === 'series'
            ? seriesAction(item, tv.episodes, tv.data)
            : undefined;
    useLayoutEffect(() => {
        if (!entryFocus.current || !primary || tv.fullscreen) return;
        entryFocus.current = false;
        if (tv.restoreKey.startsWith('person:')) return;
        let owns = true;
        restoreFocus('detail-play', '', undefined, () => owns);
        return () => {
            owns = false;
        };
    }, [!!primary, tv.fullscreen]);
    useEffect(() => {
        if (!tv.busy && !metadataLoading && tv.restoreKey.startsWith('person:'))
            tv.finishFocus();
    }, [tv.busy, metadataLoading, tv.restoreKey, item?.metadata]);
    if (!item || item.sourceId !== tv.data.activeId) return null;
    const episodes = metadata.items.filter(
        (e) => (e.season ?? 1) === currentSeason
    );
    const action = primary;
    const saved = tv.isFavorite(item);
    const position = tv.data.positions[item.id];
    // Rare actions live in ⋯: the title itself, or a series' next episode.
    const options = item.kind === 'series' ? action?.item : item;
    return (
        <>
            <section class="detail-hero">
                <div class="detail-poster">
                    {item.poster ? (
                        <img src={item.poster} alt="" />
                    ) : (
                        <span>{item.title}</span>
                    )}
                </div>
                <div>
                    <span class="eyebrow">
                        {item.kind === 'series'
                            ? tvText(tv.data.language, 'detail.series')
                            : item.kind === 'episode'
                              ? tvText(tv.data.language, 'detail.episode')
                              : tvText(tv.data.language, 'detail.movie')}
                    </span>
                    <h1>{mediaTitle(item)}</h1>
                    {item.kind === 'episode' ? (
                        <div class="muted">
                            S{item.season ?? 1} · E{item.episode ?? 1} ·{' '}
                            {item.title}
                        </div>
                    ) : null}
                    <MetadataChips item={item} />
                    {itemRating ||
                    extRatings?.imdb ||
                    extRatings?.rottenTomatoes ||
                    extRatings?.metacritic ? (
                        <div class="external-ratings" aria-label="Ratings">
                            {extRatings?.imdb ? (
                                <span class="rating-pill rating-imdb">
                                    IMDb {extRatings.imdb}
                                </span>
                            ) : itemRating ? (
                                <span class="rating-pill rating-imdb">
                                    ★ {itemRating.toFixed(1)}
                                </span>
                            ) : null}
                            {extRatings?.rottenTomatoes ? (
                                <span class="rating-pill rating-rt">
                                    🍅 {extRatings.rottenTomatoes}
                                </span>
                            ) : null}
                            {extRatings?.metacritic ? (
                                <span class="rating-pill rating-mc">
                                    MC {extRatings.metacritic}
                                </span>
                            ) : null}
                        </div>
                    ) : null}
                    {item.kind === 'movie' || item.kind === 'series' ? (
                        <div
                            class="variant-selector"
                            role="group"
                            aria-label="Versões disponíveis"
                            data-tv-horizontal
                        >
                            <span class="variant-heading">Versão:</span>
                            {(variants.length > 0 ? variants : [item]).map(
                                (v) => {
                                    const label =
                                        (typeof v.raw?.['__variantLabel'] ===
                                            'string' &&
                                            v.raw['__variantLabel']) ||
                                        parseTitleVariant(v.title).label;
                                    const active = v.id === item.id;
                                    return (
                                        <button
                                            key={v.id}
                                            class="variant-btn"
                                            aria-pressed={
                                                active ? 'true' : 'false'
                                            }
                                            onClick={() => {
                                                if (variants.length <= 1) return;
                                                tv.open({
                                                    ...v,
                                                    raw: {
                                                        ...v.raw,
                                                        __variants: variants,
                                                    },
                                                });
                                            }}
                                        >
                                            {label}
                                        </button>
                                    );
                                }
                            )}
                        </div>
                    ) : null}
                    <TvDescription
                        key={item.id}
                        text={
                            item.description ||
                            tvText(tv.data.language, 'detail.noSynopsis')
                        }
                    />
                    {item.kind !== 'series' ? (
                        <WatchStatus progress={position} />
                    ) : null}
                    <div class="actions">
                        {item.kind === 'series' && action ? (
                            <button
                                class="primary"
                                data-focus="detail-play"
                                onClick={() =>
                                    action.kind === 'caught-up'
                                        ? tv.startOver(action.item)
                                        : tv.play(action.item)
                                }
                            >
                                {action.kind === 'caught-up'
                                    ? tv.data.language === 'en'
                                        ? 'Caught up · Watch again'
                                        : 'Em dia · Assistir novamente'
                                    : action.kind === 'start'
                                      ? tv.data.language === 'en'
                                          ? 'Start'
                                          : 'Iniciar'
                                      : action.kind === 'resume'
                                        ? watchLabel(action.progress)
                                        : tvText(
                                              tv.data.language,
                                              'hero.continue'
                                          )}{' '}
                                · {episodeCode(action.item)} ▶
                            </button>
                        ) : null}
                        {item.kind !== 'series' ? (
                            <button
                                class="primary"
                                data-focus="detail-play"
                                onClick={() => tv.play(item)}
                            >
                                {resumeLabel(position)} ▶
                            </button>
                        ) : null}
                        {item.kind !== 'series' &&
                        watchState(position) === 'in-progress' ? (
                            <button
                                data-focus="detail-start-over"
                                onClick={() => tv.startOver(item)}
                            >
                                {tvText(tv.data.language, 'detail.startOver')}
                            </button>
                        ) : null}
                        <button
                            class="tv-toggle"
                            data-focus="favorite"
                            aria-pressed={saved}
                            onClick={() => tv.favorite(item)}
                        >
                            {saved
                                ? tvText(tv.data.language, 'player.saved')
                                : tvText(tv.data.language, 'detail.addFavorite')}
                        </button>
                        {options ? (
                            <MoreActions
                                title={
                                    options === item
                                        ? mediaTitle(item)
                                        : `${episodeCode(options)} · ${options.title}`
                                }
                                focusKey="detail-more"
                            >
                                {(close) => (
                                    <WatchOptions
                                        tv={tv}
                                        item={options}
                                        close={close}
                                        returnFocus="detail-more"
                                        startOver={options !== item}
                                    />
                                )}
                            </MoreActions>
                        ) : null}
                    </div>
                </div>
            </section>
            {item.kind === 'series' ? (
                <section class="detail-episodes">
                    <div class="section-title">
                        <h2>{tvText(tv.data.language, 'detail.episodes')}</h2>
                        <label>
                            {tvText(tv.data.language, 'detail.season')}
                            <TvSelect
                                label={tvText(tv.data.language, 'detail.season')}
                                value={String(currentSeason)}
                                options={seasons.map((s) => ({
                                    value: String(s),
                                    label: `Season ${s}`,
                                }))}
                                onChange={(value) =>
                                    selectSeason(Number(value))
                                }
                            />
                        </label>
                    </div>
                    {metadata.failed ? (
                        <p role="status" class="metadata-notice">
                            Episode metadata is unavailable. Showing provider
                            episodes.{' '}
                            <button onClick={metadata.retry}>
                                Retry episode metadata
                            </button>
                        </p>
                    ) : null}
                    {episodes.length ? (
                        <EpisodeRail
                            key={`${item.id}:${currentSeason}`}
                            tv={tv}
                            episodes={episodes}
                            initial={
                                episodes.some((e) => e.id === tv.restoreKey)
                                    ? tv.restoreKey
                                    : action?.item.id
                            }
                        />
                    ) : null}
                    {!tv.busy && !episodes.length ? (
                        <Empty>
                            No episodes were supplied for this series.
                        </Empty>
                    ) : null}
                </section>
            ) : null}
            <MetadataCredits item={item} open={tv.openPerson} />
        </>
    );
}
