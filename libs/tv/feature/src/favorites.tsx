import { storedMediaPoster } from '@iptvnator/tv/data-access';
import {
    Empty,
    Poster,
    TvSelect,
    VirtualCollection,
    restoreFocus,
} from '@iptvnator/tv/ui';
import { Kind, Media } from '@iptvnator/tv/util';
import { TvModel } from './use-tv';
export function favoritesFor(tv: TvModel, kind: Kind) {
    return tv.favoriteItems().filter(
        (item) =>
            (tv.data.favoriteScope === 'all' ||
                item.sourceId === tv.data.activeId) &&
            (item.kind === kind ||
                (kind === 'series' && item.kind === 'episode'))
    );
}
const tabs = [
    ['movie', 'Movies'],
    ['series', 'Series'],
    ['live', 'TV'],
] as const;
async function saveScope(
    tv: TvModel,
    value: 'all' | 'current',
    cancel: () => void
) {
    cancel();
    const picker = document.querySelector<HTMLElement>(
        '[data-focus="favorite-sources"]'
    );
    try {
        await tv.update((data) => ({ ...data, favoriteScope: value }));
        tv.clearError('Retry favorite filter');
        document.querySelector('main')?.scrollTo(0, 0);
        restoreFocus(
            'favorite-sources',
            '',
            undefined,
            () =>
                !!picker?.isConnected &&
                document.activeElement === document.body &&
                !document.querySelector('[data-tv-modal]')
        );
    } catch {
        tv.setError(
            'Favorite filter was not saved. Free TV storage and retry.',
            () => void saveScope(tv, value, cancel),
            'Retry favorite filter'
        );
    }
}
export function FavoriteSources({
    tv,
    cancel,
}: {
    tv: TvModel;
    cancel: () => void;
}) {
    const isEn = tv.data.language === 'en';
    const source = tv.data.sources.find((s) => s.id === tv.data.activeId);
    return (
        <TvSelect
            label={isEn ? 'Favorite sources' : 'Fontes dos favoritos'}
            focusKey="favorite-sources"
            value={tv.data.favoriteScope}
            options={[
                { value: 'all', label: isEn ? 'All playlists' : 'Todas as listas' },
                {
                    value: 'current',
                    label: `${isEn ? 'Current' : 'Atual'} · ${source?.name ?? (isEn ? 'No playlist selected' : 'Nenhuma lista selecionada')}`,
                },
            ]}
            onChange={(value) =>
                void saveScope(tv, value as 'all' | 'current', cancel)
            }
        />
    );
}
export function Favorites({
    tv,
    actions,
}: {
    tv: TvModel;
    actions: { open: (item: Media) => void; leave: () => void };
}) {
    const isEn = tv.data.language === 'en';
    const kind = tv.route.kind;
    const items = favoritesFor(tv, kind);
    const localizedTabs = [
        ['movie', isEn ? 'Movies' : 'Filmes'],
        ['series', isEn ? 'Series' : 'Séries'],
        ['live', isEn ? 'TV' : 'TV ao Vivo'],
    ] as const;
    return (
        <>
            <div class="favorite-types" role="group" aria-label="Favorite type">
                {localizedTabs.map(([value, label]) => (
                    <button
                        data-focus={`favorites:${value}`}
                        aria-pressed={kind === value}
                        disabled={
                            kind !== value && !favoritesFor(tv, value).length
                        }
                        onClick={() => {
                            actions.leave();
                            tv.setRoute({ ...tv.route, kind: value, page: 0 });
                            document.querySelector('main')?.scrollTo(0, 0);
                        }}
                    >
                        {label} <span>{favoritesFor(tv, value).length}</span>
                    </button>
                ))}
            </div>
            <VirtualCollection
                key={`${tv.data.favoriteScope === 'current' ? tv.data.activeId : 'all'}:${kind}`}
                items={items}
                layout={kind === 'live' ? 'stations' : 'posters'}
                restoreKey={tv.restoreKey}
                restoreScroll={tv.restoreScroll}
                render={(item) => (
                    <Poster
                        item={{
                            ...item,
                            poster: storedMediaPoster(
                                item,
                                tv.data.sources.find(
                                    (s) => s.id === item.sourceId
                                )
                            ),
                        }}
                        open={actions.open}
                        sourceName={
                            tv.data.sources.find(
                                (source) => source.id === item.sourceId
                            )?.name ?? 'Source unavailable'
                        }
                        saved
                    />
                )}
            />
            {!items.length ? (
                <Empty>
                    {tv.data.favoriteScope === 'current' ? (
                        <>
                            <p>
                                {isEn
                                    ? 'No favorites in this playlist.'
                                    : 'Nenhum favorito nesta lista.'}
                            </p>
                            <button
                                onClick={() =>
                                    void saveScope(tv, 'all', actions.leave)
                                }
                            >
                                {isEn
                                    ? 'Show all playlists'
                                    : 'Mostrar todas as listas'}
                            </button>
                        </>
                    ) : kind === 'live' ? (
                        isEn
                            ? 'Save a channel to see it here.'
                            : 'Salve um canal para vê-lo aqui.'
                    ) : kind === 'series' ? (
                        isEn
                            ? 'Save a series or episode to see it here.'
                            : 'Salve uma série ou episódio para vê-lo aqui.'
                    ) : isEn ? (
                        'Save a movie to see it here.'
                    ) : (
                        'Salve um filme para vê-lo aqui.'
                    )}
                </Empty>
            ) : null}
        </>
    );
}
