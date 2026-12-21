import { ChannelCard } from './channel-card';
import {
    extractMediaRating,
    getCachedRatings,
    getMediaVariantBadge,
    Media,
} from '@iptvnator/tv/util';
export * from './focus';
export function Poster({
    item,
    open,
    onFocus,
    saved,
    sourceName,
    focusKey,
    ...attributes
}: {
    item: Media;
    open: (m: Media) => void;
    onFocus?: (m: Media) => void;
    saved?: boolean;
    sourceName?: string;
    focusKey?: string;
    'data-virtual-index'?: number;
}) {
    if (item.kind === 'live')
        return (
            <ChannelCard
                item={item}
                open={open}
                sourceName={sourceName}
                focusKey={focusKey}
                {...attributes}
            />
        );
    const rating = extractMediaRating(item);
    const ext = getCachedRatings(item);
    const displayImdb = ext?.imdb || (rating ? rating.toFixed(1) : '');
    const variantBadge = getMediaVariantBadge(item);
    return (
        <button
            {...attributes}
            class="poster-card"
            data-focus={focusKey ?? item.id}
            onClick={() => open(item)}
            onFocus={onFocus ? () => onFocus(item) : undefined}
        >
            <span class="poster-art">
                {item.poster ? (
                    <img
                        src={item.poster}
                        loading="lazy"
                        alt=""
                        onError={(e) => {
                            e.currentTarget.style.display = 'none';
                        }}
                    />
                ) : null}
                <span class="poster-fallback">{item.title}</span>
                {displayImdb || ext?.rottenTomatoes || ext?.metacritic ? (
                    <span class="poster-ratings-stack">
                        {displayImdb ? (
                            <span
                                class="poster-rating"
                                aria-label={`IMDb ${displayImdb}`}
                            >
                                ★ {displayImdb}
                            </span>
                        ) : null}
                        {ext?.rottenTomatoes ? (
                            <span
                                class="poster-rating poster-rating-rt"
                                aria-label={`Rotten Tomatoes ${ext.rottenTomatoes}`}
                            >
                                🍅 {ext.rottenTomatoes}
                            </span>
                        ) : null}
                        {ext?.metacritic ? (
                            <span
                                class="poster-rating poster-rating-mc"
                                aria-label={`Metacritic ${ext.metacritic}`}
                            >
                                MC {ext.metacritic}
                            </span>
                        ) : null}
                    </span>
                ) : null}
                {variantBadge ? <small>{variantBadge}</small> : null}
            </span>
            <strong>{item.title}</strong>
            <span class="muted">
                {sourceName ??
                    (saved ? '♥ Salvo' : item.year || '')}
            </span>
        </button>
    );
}
export function Empty({ children }: { children: preact.ComponentChildren }) {
    return <div class="empty">{children}</div>;
}
