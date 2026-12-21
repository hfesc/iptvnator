import {
    extractMediaRating,
    getMediaVariantBadge,
    mediaTitle,
    progressLabel,
    tvText,
    watchState,
    type Media,
    type Progress,
    type TvLanguage,
} from '@iptvnator/tv/util';
export function Hero({
    item,
    sourceName,
    open,
    play,
    progress,
    index = 0,
    count = 0,
    select,
    compact = false,
    detailsBusy = false,
    language = 'pt-BR',
}: {
    item?: Media;
    sourceName?: string;
    open: (item: Media) => void;
    play: (item: Media) => void;
    progress?: Progress;
    index?: number;
    count?: number;
    select: (index: number) => void;
    compact?: boolean;
    detailsBusy?: boolean;
    language?: TvLanguage;
}) {
    const rating = item ? extractMediaRating(item) : undefined;
    const variantBadge = item ? getMediaVariantBadge(item) : '';
    const year = item?.metadata?.year || item?.year;
    return (
        <section
            class={`hero ${compact ? 'compact' : ''} ${progress ? 'resume' : ''}`}
            aria-label="Featured title"
        >
            <div class="hero-copy">
                <span class="eyebrow">
                    {progress
                        ? tvText(language, 'hero.resumeEyebrow')
                        : tvText(language, 'hero.cinemaEyebrow')}
                </span>
                <h1>{item ? mediaTitle(item) : tvText(language, 'hero.welcome')}</h1>
                {item && (rating || year || variantBadge || sourceName) ? (
                    <div class="hero-meta-pills">
                        {rating ? (
                            <span class="hero-pill hero-pill-rating">
                                ★ {rating.toFixed(1)}
                            </span>
                        ) : null}
                        {year ? (
                            <span class="hero-pill">{year}</span>
                        ) : null}
                        {variantBadge ? (
                            <span class="hero-pill hero-pill-accent">
                                {variantBadge}
                            </span>
                        ) : null}
                        {sourceName ? (
                            <span class="hero-pill hero-pill-muted">
                                {sourceName}
                            </span>
                        ) : null}
                    </div>
                ) : null}
                {progress ? (
                    <div class="hero-position">
                        {progress.item.kind === 'episode' ? (
                            <span class="hero-episode">
                                S{progress.item.season ?? 1} · E
                                {progress.item.episode ?? 1} ·{' '}
                                {progress.item.title}
                            </span>
                        ) : null}
                        <span class="hero-progress">
                            {progress.duration > 0 &&
                            watchState(progress) === 'in-progress' ? (
                                <progress
                                    aria-label="Featured viewing progress"
                                    max={progress.duration}
                                    value={progress.seconds}
                                />
                            ) : null}
                            <span>
                                {progress.item.kind === 'live'
                                    ? tvText(language, 'nav.live')
                                    : watchState(progress) === 'unwatched'
                                      ? tvText(language, 'hero.nextEpisode')
                                      : watchState(progress) === 'watched'
                                        ? tvText(language, 'hero.watched')
                                        : progressLabel(progress)}
                            </span>
                        </span>
                    </div>
                ) : (
                    // The description lives in Details once there is
                    // something to continue, so the rail fits on screen.
                    <p>
                        {item?.description ||
                            tvText(language, 'hero.defaultDesc')}
                    </p>
                )}
                {item ? (
                    <div class="actions">
                        {progress ? (
                            <button
                                class="primary"
                                data-focus="hero-resume"
                                onClick={() => play(progress.item)}
                            >
                                {watchState(progress) === 'in-progress'
                                    ? tvText(language, 'hero.continue')
                                    : tvText(language, 'hero.nextEpisode')}{' '}
                                ▶
                            </button>
                        ) : null}
                        <button
                            class={progress ? 'hero-btn-glass' : 'primary'}
                            data-focus="hero"
                            disabled={detailsBusy}
                            onClick={() => open(item)}
                        >
                            {detailsBusy
                                ? tvText(language, 'hero.findingSeries')
                                : progress
                                  ? tvText(language, 'hero.details')
                                  : `▶ ${tvText(language, 'hero.explore')}`}
                        </button>
                    </div>
                ) : null}
                {count > 1 ? (
                    <div
                        class="hero-switcher"
                        role="group"
                        aria-label="Unfinished titles"
                    >
                        <button
                            data-focus="hero-previous"
                            aria-label="Previous unfinished title"
                            onClick={() => select(index - 1)}
                        >
                            ←
                        </button>
                        <span aria-live="polite" aria-atomic="true">
                            {index + 1} / {count}
                        </span>
                        <button
                            data-focus="hero-next"
                            aria-label="Next unfinished title"
                            onClick={() => select(index + 1)}
                        >
                            →
                        </button>
                    </div>
                ) : null}
            </div>
        </section>
    );
}
