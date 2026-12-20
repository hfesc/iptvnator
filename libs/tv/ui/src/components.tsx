import { ChannelCard } from './channel-card';
import {
    extractMediaRating,
    getMediaVariantBadge,
    Media,
} from '@iptvnator/tv/util';
export * from './focus';
export function Poster({
    item,
    open,
    saved,
    sourceName,
    focusKey,
    ...attributes
}: {
    item: Media;
    open: (m: Media) => void;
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
    const variantBadge = getMediaVariantBadge(item);
    return (
        <button
            {...attributes}
            class="poster-card"
            data-focus={focusKey ?? item.id}
            onClick={() => open(item)}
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
                {rating ? (
                    <span class="poster-rating" aria-label={`Rating ${rating}`}>
                        ★ {rating.toFixed(1)}
                    </span>
                ) : null}
                {variantBadge ? <small>{variantBadge}</small> : null}
            </span>
            <strong>{item.title}</strong>
            <span class="muted">
                {sourceName ??
                    (saved ? '♥ Saved' : item.year || '')}
            </span>
        </button>
    );
}
export function Empty({ children }: { children: preact.ComponentChildren }) {
    return <div class="empty">{children}</div>;
}
