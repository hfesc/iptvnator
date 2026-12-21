import { TvSelect } from '@iptvnator/tv/ui';
import { tvText } from '@iptvnator/tv/util';
import { TvModel } from './use-tv';
import { FavoriteSources, favoritesFor } from './favorites';
import { useCatalogSync } from './use-catalog-sync';
export function PageHeader({
    tv,
    cancelOpening,
}: {
    tv: TvModel;
    cancelOpening: () => void;
}) {
    const view = tv.route.view;
    const sync = useCatalogSync(
        tv.guideClient,
        view,
        tv.route.kind,
        tv.reloadCatalog
    );
    const lang = tv.data.language;
    const title = {
        movies: tvText(lang, 'nav.movies'),
        series: tvText(lang, 'nav.series'),
        calendar: tvText(lang, 'nav.calendar'),
        favorites: tvText(lang, 'nav.favorites'),
        history: tvText(lang, 'nav.history'),
        search: lang === 'en' ? 'Find your next story.' : 'Buscar no catálogo',
        live: tvText(lang, 'nav.live'),
        sources: tvText(lang, 'nav.sources'),
        profiles: tvText(lang, 'nav.profiles'),
        settings: tvText(lang, 'nav.settings'),
        home: '',
        detail: '',
        person: '',
    }[view];
    const count =
        view === 'favorites'
            ? favoritesFor(tv, tv.route.kind).length
            : ['movies', 'series', 'search', 'live'].includes(view)
              ? tv.catalog.total
              : undefined;
    const isPrimaryTab =
        view === 'home' ||
        view === 'live' ||
        view === 'movies' ||
        view === 'series';
    if (view === 'profiles') return null;
    if (isPrimaryTab && !sync) {
        return null;
    }
    return (
        <header class={`page-header${sync ? ' has-sync' : ''}`}>
            {view === 'detail' || view === 'person' ? (
                <button
                    data-focus={
                        view === 'person' ? 'person-back' : 'detail-back'
                    }
                    onClick={tv.back}
                >
                    {tvText(lang, 'player.back')}
                </button>
            ) : (
                <div class="page-heading">
                    {title ? <h1>{title}</h1> : null}
                    {count !== undefined ? (
                        <span class="catalog-count">
                            {count}{' '}
                            {lang === 'en'
                                ? tv.route.kind === 'live'
                                    ? count === 1
                                        ? 'channel'
                                        : 'channels'
                                    : count === 1
                                      ? 'title'
                                      : 'titles'
                                : tv.route.kind === 'live'
                                  ? count === 1
                                      ? 'canal'
                                      : 'canais'
                                  : count === 1
                                    ? 'título'
                                    : 'títulos'}
                        </span>
                    ) : null}
                </div>
            )}
            {sync ? (
                <div class={`catalog-sync${sync.failed ? ' failed' : ''}`}>
                    <div class="catalog-sync-text" role="status">
                        <span>{sync.updated}</span>
                        <span class="catalog-sync-state">{sync.status}</span>
                    </div>
                    <button
                        data-focus="catalog-update"
                        aria-disabled={sync.busy ? 'true' : undefined}
                        aria-busy={sync.busy ? 'true' : undefined}
                        onClick={sync.update}
                    >
                        {lang === 'en' ? 'Update now' : 'Atualizar agora'}
                    </button>
                </div>
            ) : null}
            {view === 'home' || view === 'history' ? (
                <span class="home-scope">
                    {lang === 'en' ? 'All sources' : 'Todas as fontes'}
                </span>
            ) : view === 'favorites' ? (
                <FavoriteSources tv={tv} cancel={cancelOpening} />
            ) : (
                <TvSelect
                    label={lang === 'en' ? 'Active source' : 'Fonte ativa'}
                    focusKey="source-picker"
                    value={tv.data.activeId}
                    placeholder={
                        lang === 'en'
                            ? 'No source connected'
                            : 'Nenhuma fonte conectada'
                    }
                    options={tv.data.sources.map((s) => ({
                        value: s.id,
                        label: `${s.name} · ${s.provider.toUpperCase()}`,
                    }))}
                    onChange={(value) => {
                        void tv.switchSource(value);
                    }}
                />
            )}
        </header>
    );
}
