import { useEffect, useState } from 'preact/hooks';
import {
    fetchSeriesCalendar,
    pollTraktDeviceAuth,
    startTraktDeviceAuth,
    type CalendarEpisodeItem,
    type TraktDeviceCode,
} from '@iptvnator/tv/data-access';
import { restoreFocus } from '@iptvnator/tv/ui';
import { tvText } from '@iptvnator/tv/util';
import type { TvModel } from './use-tv';

export function CalendarScreen({ tv }: { tv: TvModel }) {
    const lang = tv.data.language;
    const lib = tv.data.library;
    const [items, setItems] = useState<CalendarEpisodeItem[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [traktConnected, setTraktConnected] = useState(false);
    const [traktCode, setTraktCode] = useState<TraktDeviceCode | null>(null);
    const [traktMessage, setTraktMessage] = useState('');
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        restoreFocus('calendar:refresh', 'nav:calendar');
    }, []);

    useEffect(() => {
        if (!lib?.url) return;
        const abort = new AbortController();
        setLoading(true);
        setError('');

        // Collect series titles from favorites and history for TMDB matching.
        const trackedMap = new Map<
            string,
            { title: string; year?: string; seriesId?: string }
        >();
        for (const fav of tv.data.favorites) {
            if (fav.kind === 'series' || fav.kind === 'episode') {
                const title = fav.seriesTitle ?? fav.title;
                if (title && !trackedMap.has(title)) {
                    trackedMap.set(title, {
                        title,
                        year: fav.year,
                        seriesId: fav.providerId,
                    });
                }
            }
        }
        for (const h of tv.data.history) {
            if (h.item.kind === 'series' || h.item.kind === 'episode') {
                const title = h.item.seriesTitle ?? h.item.title;
                if (title && !trackedMap.has(title)) {
                    trackedMap.set(title, {
                        title,
                        year: h.item.year,
                        seriesId: h.item.providerId,
                    });
                }
            }
        }

        void fetchSeriesCalendar(
            lib.url,
            lib.token,
            Array.from(trackedMap.values()),
            abort.signal
        )
            .then((res) => {
                if (abort.signal.aborted) return;
                setItems(res.items);
                setTraktConnected(res.traktConnected);
                setLoading(false);
            })
            .catch((err: unknown) => {
                if (abort.signal.aborted) return;
                setError(
                    err instanceof Error ? err.message : 'Calendar failed'
                );
                setLoading(false);
            });

        return () => abort.abort();
    }, [lib?.url, lib?.token, refreshKey]);

    useEffect(() => {
        if (!traktCode || !lib?.url) return;
        let stopped = false;
        const timer = setInterval(() => {
            if (stopped) return;
            void pollTraktDeviceAuth(
                lib.url,
                lib.token,
                traktCode.device_code
            ).then((res) => {
                if (stopped) return;
                if (res.status === 'connected') {
                    stopped = true;
                    clearInterval(timer);
                    setTraktCode(null);
                    setTraktConnected(true);
                    setTraktMessage(tvText(lang, 'calendar.traktConnected'));
                    setRefreshKey((k) => k + 1);
                } else if (res.status === 'expired') {
                    stopped = true;
                    clearInterval(timer);
                    setTraktCode(null);
                    setTraktMessage('Trakt code expired. Try again.');
                }
            });
        }, Math.max(5, traktCode.interval || 5) * 1000);
        return () => {
            stopped = true;
            clearInterval(timer);
        };
    }, [traktCode, lib?.url, lib?.token, lang]);

    async function connectTrakt() {
        if (!lib?.url) return;
        setTraktMessage('');
        try {
            const code = await startTraktDeviceAuth(lib.url, lib.token);
            setTraktCode(code);
        } catch (err) {
            setTraktMessage(
                err instanceof Error ? err.message : 'Trakt unavailable'
            );
        }
    }

    const buckets: {
        id: CalendarEpisodeItem['bucket'];
        label: string;
    }[] = [
        { id: 'today', label: tvText(lang, 'calendar.today') },
        { id: 'week', label: tvText(lang, 'calendar.thisWeek') },
        { id: 'upcoming', label: tvText(lang, 'calendar.upcoming') },
        { id: 'recent', label: tvText(lang, 'calendar.recent') },
    ];

    return (
        <section class="calendar-screen">
            <div class="calendar-header">
                <div>
                    <h1>{tvText(lang, 'calendar.title')}</h1>
                    <p class="muted">{tvText(lang, 'calendar.subtitle')}</p>
                </div>
                {lib?.url ? (
                    <div class="actions">
                        <button
                            data-focus="calendar:refresh"
                            onClick={() => setRefreshKey((k) => k + 1)}
                        >
                            {tvText(lang, 'calendar.refresh')}
                        </button>
                        {traktConnected ? (
                            <span class="badge-ok">
                                ✓ {tvText(lang, 'calendar.traktConnected')}
                            </span>
                        ) : (
                            <button
                                data-focus="calendar:trakt"
                                onClick={() => void connectTrakt()}
                            >
                                {tvText(lang, 'calendar.traktConnect')}
                            </button>
                        )}
                    </div>
                ) : null}
            </div>

            {traktCode ? (
                <div class="source-form" role="status">
                    <p>{tvText(lang, 'calendar.traktCodeHint')}</p>
                    <h2>{traktCode.user_code}</h2>
                    <p class="muted">{traktCode.verification_url}</p>
                    <p class="muted">{tvText(lang, 'calendar.traktWaiting')}</p>
                </div>
            ) : null}
            {traktMessage ? <p role="status">{traktMessage}</p> : null}

            {!lib?.url ? (
                <p role="status">{tvText(lang, 'calendar.noLibrary')}</p>
            ) : loading ? (
                <p role="status">{tvText(lang, 'calendar.loading')}</p>
            ) : error ? (
                <p role="alert">{error}</p>
            ) : items.length === 0 ? (
                <p class="muted">{tvText(lang, 'calendar.empty')}</p>
            ) : (
                buckets.map(({ id, label }) => {
                    const group = items.filter((item) => item.bucket === id);
                    if (!group.length) return null;
                    return (
                        <div key={id} class="calendar-bucket">
                            <h2>{label}</h2>
                            <div class="calendar-grid">
                                {group.map((ep) => (
                                    <article
                                        key={`${ep.tmdbId}-${ep.season}-${ep.episode}-${ep.airDate}`}
                                        class="calendar-card"
                                    >
                                        <div class="calendar-meta">
                                            <span class="eyebrow">
                                                {ep.airDate} · S
                                                {String(ep.season).padStart(
                                                    2,
                                                    '0'
                                                )}
                                                E
                                                {String(ep.episode).padStart(
                                                    2,
                                                    '0'
                                                )}
                                            </span>
                                            <strong>{ep.seriesTitle}</strong>
                                            {ep.episodeTitle ? (
                                                <small>{ep.episodeTitle}</small>
                                            ) : null}
                                        </div>
                                        <div class="calendar-badges">
                                            {ep.matches.length > 0 ? (
                                                ep.matches.map((m) => (
                                                    <span
                                                        key={`${m.playlistId}:${m.seriesId}`}
                                                        class="badge-ok"
                                                    >
                                                        {m.available
                                                            ? tvText(
                                                                  lang,
                                                                  'calendar.available'
                                                              )
                                                            : tvText(
                                                                  lang,
                                                                  'calendar.unaired'
                                                              )}{' '}
                                                        ·{' '}
                                                        {m.variant ===
                                                        'subtitled'
                                                            ? tvText(
                                                                  lang,
                                                                  'calendar.subtitled'
                                                              )
                                                            : tvText(
                                                                  lang,
                                                                  'calendar.dubbed'
                                                              )}
                                                    </span>
                                                ))
                                            ) : (
                                                <span class="muted">
                                                    {tvText(
                                                        lang,
                                                        'calendar.unaired'
                                                    )}
                                                </span>
                                            )}
                                        </div>
                                    </article>
                                ))}
                            </div>
                        </div>
                    );
                })
            )}
        </section>
    );
}
