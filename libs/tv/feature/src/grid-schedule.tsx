import {
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'preact/hooks';
import {
    GUIDE_HOUR,
    GUIDE_SPAN,
    gridProgramAt,
    gridTime,
    guideWindow,
} from '@iptvnator/tv/util';
import { restoreFocus } from '@iptvnator/tv/ui';
import { useGridGuide, useGridRows } from './use-grid-guide';
import { useGridNavigation } from './use-grid-navigation';
import { GridGuideRows } from './grid-guide-rows';
import type { useCatalog } from './use-catalog';
import type { TvModel } from './use-tv';

export function GridSchedule({
    tv,
    category,
    catalog,
    close,
}: {
    tv: TvModel;
    category: string;
    catalog: ReturnType<typeof useCatalog>;
    close: () => void;
}) {
    const isEn = tv.data.language === 'en';
    const [now, setNow] = useState(Date.now);
    const [axis, setAxis] = useState(() => guideWindow(Date.now()));
    // Anchor on the currently playing or selected channel so returning to the guide
    // always starts right at that channel in its natural order (or pinned if not yet paged).
    const anchor = useRef(
        tv.playing?.kind === 'live'
            ? tv.playing
            : tv.selected?.kind === 'live'
              ? tv.selected
              : undefined
    );
    const anchorInCatalog = useMemo(
        () =>
            anchor.current
                ? catalog.catalog.items.findIndex(
                      (m) => m.id === anchor.current?.id
                  )
                : -1,
        [catalog.catalog.items]
    );
    const items = useMemo(
        () =>
            anchor.current && anchorInCatalog < 0
                ? [anchor.current, ...catalog.catalog.items]
                : catalog.catalog.items,
        [catalog.catalog.items, anchorInCatalog]
    );
    const [visible, setVisible] = useState<typeof items>([]);
    const guide = useGridGuide(tv.guideClient, visible, tv.data.epg);
    const navigation = useGridNavigation(
        items,
        guide.schedules,
        axis,
        setAxis,
        catalog.loadMore,
        catalog.hasMore
    );
    const initialFocused = useRef(false);
    useEffect(() => {
        if (initialFocused.current || !items.length || !anchor.current) return;
        const idx = items.findIndex((m) => m.id === anchor.current?.id);
        if (idx >= 0) {
            initialFocused.current = true;
            const pane = navigation.list.current;
            if (pane) pane.scrollTop = Math.max(0, idx * 88 - 88);
            navigation.focus(idx, true, Date.now(), axis);
        }
    }, [items]);
    const indices = useGridRows(
        items,
        navigation.scroll,
        navigation.selection.row
    );
    useEffect(() => setVisible(indices.map((i) => items[i])), [items, indices]);
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 30000);
        return () => clearInterval(timer);
    }, []);
    useEffect(() => {
        const pane = navigation.list.current;
        if (
            pane &&
            catalog.hasMore &&
            !catalog.catalogBusy &&
            !catalog.catalogError &&
            pane.scrollTop + pane.clientHeight + 176 >= items.length * 88
        )
            catalog.loadMore();
    }, [
        items.length,
        catalog.hasMore,
        catalog.catalogBusy,
        catalog.catalogError,
    ]);
    const channel = items[navigation.selection.row];
    const schedule = guide.schedules.get(channel?.id);
    const program =
        schedule?.programs.find(
            (p) =>
                p.id === navigation.selection.key &&
                p.start < axis.endMs &&
                p.end > axis.startMs
        ) ??
        gridProgramAt(
            schedule?.programs ?? [],
            axis,
            navigation.selection.time
        );
    const unavailable = !tv.data.epg
        ? isEn
            ? 'Programme guide is disabled in Settings.'
            : 'Guia de programação desativado nas Configurações.'
        : !guide.supported
          ? isEn
              ? 'This source does not supply a programme guide.'
              : 'Esta fonte não fornece guia de programação.'
          : '';
    const shift = (hours: number) =>
        setAxis({
            startMs: axis.startMs + hours * GUIDE_HOUR,
            endMs: axis.endMs + hours * GUIDE_HOUR,
        });
    const shiftDay = (days: number) => {
        const date = new Date(axis.startMs);
        date.setDate(date.getDate() + days);
        setAxis({
            startMs: date.getTime(),
            endMs: date.getTime() + GUIDE_SPAN,
        });
    };
    const mounted = useRef(true);
    const playback = useRef<AbortController>();
    const [starting, setStarting] = useState(false);
    useLayoutEffect(
        () => () => {
            mounted.current = false;
            playback.current?.abort();
        },
        []
    );
    const watch = async () => {
        if (!channel) return;
        setStarting(true);
        playback.current?.abort();
        playback.current = new AbortController();
        const started = await tv.play(
            channel,
            category,
            'live-grid-guide',
            playback.current.signal
        );
        if (!mounted.current) return;
        setStarting(false);
        if (started) {
            tv.setSelected(channel);
            close();
            tv.setFullscreen(true);
            restoreFocus('player-toggle');
        }
    };
    const previewChannel = async () => {
        if (!channel || channel.id === tv.playing?.id) return;
        setStarting(true);
        playback.current?.abort();
        playback.current = new AbortController();
        const started = await tv.play(
            channel,
            category,
            'live-grid-guide',
            playback.current.signal
        );
        if (!mounted.current) return;
        setStarting(false);
        if (started) {
            tv.setSelected(channel);
        }
    };
    const inspect = () => restoreFocus('grid-watch');
    return (
        <>
            <div class="grid-toolbar">
                <button
                    data-focus="grid-now"
                    onClick={() => {
                        setNow(Date.now());
                        const window = guideWindow(Date.now());
                        setAxis(window);
                        navigation.focus(
                            navigation.selection.row,
                            false,
                            Date.now(),
                            window
                        );
                    }}
                >
                    {isEn ? 'Now' : 'Agora'}
                </button>
                <button
                    aria-label={isEn ? 'Previous day' : 'Dia anterior'}
                    onClick={() => shiftDay(-1)}
                >
                    {isEn ? '−1 day' : '−1 dia'}
                </button>
                <button
                    aria-label={
                        isEn ? 'Earlier programmes' : 'Programas anteriores'
                    }
                    onClick={() => shift(-GUIDE_SPAN / GUIDE_HOUR)}
                >
                    {isEn ? '← Earlier' : '← Antes'}
                </button>
                <span class="grid-date">
                    {new Date(axis.startMs).toLocaleDateString([], {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                    })}{' '}
                    · {gridTime(axis.startMs)}–{gridTime(axis.endMs)}
                </span>
                <button
                    aria-label={isEn ? 'Later programmes' : 'Próximos programas'}
                    onClick={() => shift(GUIDE_SPAN / GUIDE_HOUR)}
                >
                    {isEn ? 'Later →' : 'Depois →'}
                </button>
                <button
                    aria-label={isEn ? 'Next day' : 'Próximo dia'}
                    onClick={() => shiftDay(1)}
                >
                    {isEn ? '+1 day' : '+1 dia'}
                </button>
            </div>
            <GridGuideRows
                items={items}
                indices={indices}
                schedules={guide.schedules}
                axis={axis}
                now={now}
                navigation={navigation}
                playingId={tv.playing?.id}
                message={unavailable}
                inspect={inspect}
                loadMore={catalog.loadMore}
                more={catalog.hasMore}
                busy={catalog.catalogBusy}
                error={catalog.catalogError}
            />
            {tv.error ? (
                <p role="alert" class="grid-play-error">
                    {tv.error}
                </p>
            ) : null}
            {starting ? (
                <p role="status">
                    {isEn ? 'Opening channel…' : 'Abrindo canal…'}
                </p>
            ) : null}
            <footer class="grid-details">
                <div
                    class="grid-preview-slot preview-placeholder"
                    aria-label="Prévia do canal"
                >
                    {!tv.playing ? (
                        <span class="grid-preview-empty">
                            {isEn ? 'No active preview' : 'Sem prévia ativa'}
                        </span>
                    ) : null}
                </div>
                <div class="grid-details-copy">
                    <small>
                        {channel?.title ??
                            (isEn ? 'Choose a channel' : 'Escolha um canal')}
                        {program
                            ? ` · ${gridTime(program.start)}–${gridTime(program.end)}`
                            : ''}
                    </small>
                    <h2>{program?.title ?? (isEn ? 'Live TV' : 'TV ao Vivo')}</h2>
                    <div
                        class="grid-description"
                        tabIndex={0}
                        data-tv-scroll
                        data-focus="grid-description"
                        aria-label="Descrição do programa"
                        key={program?.id}
                        onKeyDown={(event) => {
                            if (
                                event.key === 'ArrowDown' ||
                                event.key === 'ArrowUp'
                            ) {
                                event.preventDefault();
                                event.stopPropagation();
                                event.currentTarget.scrollTop +=
                                    event.key === 'ArrowDown' ? 80 : -80;
                            }
                        }}
                    >
                        {schedule?.status === 'error'
                            ? isEn
                                ? 'Programme refresh failed. Use Refresh guide to retry. '
                                : 'Falha ao atualizar programação. Use Atualizar guia. '
                            : ''}
                        {program?.description ||
                            unavailable ||
                            (isEn
                                ? 'Only programmes supplied by this source are shown. Watch live opens the current broadcast.'
                                : 'Mostrando a grade fornecida pela fonte. Assistir ao vivo abre a transmissão atual.')}
                    </div>
                </div>
                <div class="grid-details-actions">
                    <button
                        class="primary"
                        data-focus="grid-watch"
                        disabled={!channel || starting}
                        onClick={watch}
                    >
                        {isEn ? 'Watch live ▶' : 'Assistir ao vivo ▶'}
                    </button>
                    {channel && channel.id !== tv.playing?.id ? (
                        <button
                            data-focus="grid-preview"
                            disabled={starting}
                            onClick={() => void previewChannel()}
                        >
                            {isEn ? 'Preview here' : 'Prévia aqui'}
                        </button>
                    ) : null}
                    <button
                        onClick={() =>
                            navigation.focus(
                                navigation.selection.row,
                                false,
                                navigation.selection.time
                            )
                        }
                    >
                        {isEn ? 'Back to programmes ↑' : 'Voltar à grade ↑'}
                    </button>
                    {!unavailable ? (
                        <button onClick={guide.retry}>
                            {isEn ? 'Refresh guide' : 'Atualizar guia'}
                        </button>
                    ) : null}
                </div>
            </footer>
        </>
    );
}
