import { useEffect, useRef, useState } from 'preact/hooks';
import { RecentChannels } from './recent-channels';
import type { HomeFeature } from './use-home-feature';
import { storedMediaPoster } from '@iptvnator/tv/data-access';
import { CatalogOrder, CatalogSortNotice } from './catalog-order';
import {
    Empty,
    HorizontalRail,
    TvSelect,
    Hero,
    VirtualCollection,
    Poster,
} from '@iptvnator/tv/ui';
import {
    mediaTitle,
    Media,
    tvText,
    unifyMediaVariants,
} from '@iptvnator/tv/util';
import { TvModel } from './use-tv';
import { ViewingCard } from './viewing-card';
import {
    buildCatalogShowcaseRails,
    buildHomeRails,
    extractYear,
} from './curated-rails';

function matchesYearFilter(year: number, filter: string): boolean {
    if (!filter) return true;
    if (filter === '2020-2022') return year >= 2020 && year <= 2022;
    if (filter === '2010-2019') return year >= 2010 && year <= 2019;
    if (filter === 'classic') return year > 0 && year < 2010;
    const exact = Number.parseInt(filter, 10);
    return Number.isFinite(exact) ? year === exact : true;
}
export function Home({
    tv,
    feature,
    actions,
    detailsBusy,
}: {
    tv: TvModel;
    feature: HomeFeature;
    actions: {
        open: (item: Media) => void;
        play: (item: Media) => void;
        leave: () => void;
    };
    detailsBusy: boolean;
}) {
    const sourceName = (item: Media) =>
        tv.data.sources.find((s) => s.id === item.sourceId)?.name ??
        'Source unavailable';
    const history = feature.history;
    const lang = tv.data.language;
    const rails = buildHomeRails({
        home: tv.home,
        favorites: tv.favoriteItems(),
        language: lang,
    });
    return (
        <>
            <Hero
                item={feature.item}
                progress={feature.progress}
                play={actions.play}
                index={feature.index}
                count={feature.count}
                select={feature.select}
                open={actions.open}
                sourceName={feature.item ? sourceName(feature.item) : undefined}
                detailsBusy={detailsBusy}
                compact={tv.data.layout === 'shelf'}
                language={lang}
            />
            {history.length ? (
                <section>
                    <h2>{tvText(lang, 'rails.continueWatching')}</h2>
                    <HorizontalRail label={tvText(lang, 'rails.continueWatching')}>
                        <div class="rail" data-tv-horizontal>
                            {history.map((p) => (
                                <ViewingCard
                                    key={p.item.id}
                                    tv={tv}
                                    progress={p}
                                    actions={actions}
                                />
                            ))}
                        </div>
                    </HorizontalRail>
                </section>
            ) : null}
            <RecentChannels data={tv.data} play={actions.play} />
            {rails.map((rail) => (
                <section key={rail.id}>
                    <h2>{rail.title}</h2>
                    <HorizontalRail label={rail.title}>
                        <div class="rail" data-tv-horizontal>
                            {rail.items.map((item) => (
                                <Poster
                                    key={item.id}
                                    focusKey={JSON.stringify([
                                        'home',
                                        rail.id,
                                        item.id,
                                    ])}
                                    item={{
                                        ...item,
                                        title: mediaTitle(item),
                                        poster: storedMediaPoster(
                                            item,
                                            tv.data.sources.find(
                                                (s) => s.id === item.sourceId
                                            ),
                                            [...tv.home, ...tv.favoriteItems()]
                                        ),
                                    }}
                                    open={() => actions.open(item)}
                                    sourceName={sourceName(item)}
                                />
                            ))}
                        </div>
                    </HorizontalRail>
                </section>
            ))}
            {!history.length &&
            !tv.favoriteItems().length &&
            !tv.home.length &&
            !tv.busy ? (
                <Empty>
                    {tv.data.sources.length ? (
                        <>
                            <p>
                                {lang === 'en'
                                    ? 'Watch a title or save a favorite to see it here, across all your sources.'
                                    : 'Assista a um título ou salve um favorito para vê-lo aqui.'}
                            </p>
                            <button
                                class="primary"
                                onClick={() => tv.navigate('movies')}
                            >
                                {lang === 'en'
                                    ? 'Browse movies'
                                    : 'Explorar filmes'}
                            </button>
                        </>
                    ) : (
                        <>
                            <h2>
                                {lang === 'en'
                                    ? 'Your screen, your sources.'
                                    : 'Sua tela, suas fontes.'}
                            </h2>
                            <button
                                class="primary"
                                onClick={() => tv.navigate('sources')}
                            >
                                {lang === 'en'
                                    ? 'Add your first source'
                                    : 'Adicionar primeira fonte'}
                            </button>
                        </>
                    )}
                </Empty>
            ) : null}
        </>
    );
}
export function CatalogScreen({ tv }: { tv: TvModel }) {
    const r = tv.route;
    const rawList = tv.catalog.items;
    const [yearFilter, setYearFilter] = useState('');
    useEffect(() => {
        setYearFilter('');
    }, [r.view, r.kind]);
    const shouldUnify = tv.data.uiFlags?.unifyVariants !== false;
    const unifiedList =
        shouldUnify && (r.kind === 'movie' || r.kind === 'series')
            ? unifyMediaVariants(rawList)
            : rawList;
    const list =
        yearFilter && (r.kind === 'movie' || r.kind === 'series')
            ? unifiedList.filter((item) =>
                  matchesYearFilter(extractYear(item), yearFilter)
              )
            : unifiedList;
    const lang = tv.data.language;
    const isBrowseTab = r.view === 'movies' || r.view === 'series';
    const showShowcase =
        isBrowseTab &&
        !r.query &&
        !r.category &&
        !yearFilter &&
        (r.kind === 'movie' || r.kind === 'series');
    const showcaseRails = showShowcase
        ? buildCatalogShowcaseRails(r.kind as 'movie' | 'series', list, lang)
        : [];
    const defaultHero = showShowcase
        ? (showcaseRails[0]?.items[0] ?? list[0])
        : undefined;
    // IPVIO-Stream BillboardSettleLogic: 300ms focus settle debounce prevents backdrop flicker.
    const [focusedHero, setFocusedHero] = useState<Media | undefined>(
        undefined
    );
    const heroDebounceRef = useRef<ReturnType<typeof setTimeout>>();
    useEffect(() => {
        setFocusedHero(undefined);
        clearTimeout(heroDebounceRef.current);
        return () => clearTimeout(heroDebounceRef.current);
    }, [r.view, r.kind, r.category, r.query]);
    const scheduleHeroPreview = (item: Media) => {
        clearTimeout(heroDebounceRef.current);
        heroDebounceRef.current = setTimeout(() => setFocusedHero(item), 300);
    };
    const heroItem = showShowcase ? (focusedHero ?? defaultHero) : undefined;
    const quickCategories = tv.catalog.categories.slice(0, 12);

    return (
        <>
            {heroItem ? (
                <Hero
                    item={heroItem}
                    play={(item) => tv.open(item)}
                    open={(item) => tv.open(item)}
                    select={() => undefined}
                    compact={tv.data.layout === 'shelf'}
                    language={lang}
                />
            ) : null}
            {isBrowseTab && quickCategories.length > 0 ? (
                <div
                    class="category-chips"
                    role="group"
                    aria-label="Quick categories"
                    data-tv-horizontal
                >
                    <button
                        class="category-chip"
                        aria-pressed={r.category === '' ? 'true' : 'false'}
                        onClick={() =>
                            tv.setRoute({ ...r, category: '', page: 0 })
                        }
                    >
                        {tvText(lang, 'rails.allCategories')}
                    </button>
                    {quickCategories.map((cat) => (
                        <button
                            key={cat.id}
                            class="category-chip"
                            aria-pressed={
                                r.category === cat.id ? 'true' : 'false'
                            }
                            onClick={() =>
                                tv.setRoute({ ...r, category: cat.id, page: 0 })
                            }
                        >
                            {cat.name}
                        </button>
                    ))}
                </div>
            ) : null}
            {showcaseRails.map((rail) => (
                <section key={rail.id} class="showcase-section">
                    <h2>{rail.title}</h2>
                    <HorizontalRail label={rail.title}>
                        <div class="rail" data-tv-horizontal>
                            {rail.items.map((item) => (
                                <Poster
                                    key={item.id}
                                    focusKey={JSON.stringify([
                                        'showcase',
                                        rail.id,
                                        item.id,
                                    ])}
                                    item={{
                                        ...item,
                                        title: mediaTitle(item),
                                    }}
                                    open={() => tv.open(item)}
                                    onFocus={scheduleHeroPreview}
                                />
                            ))}
                        </div>
                    </HorizontalRail>
                </section>
            ))}
            {showShowcase && showcaseRails.length > 0 ? (
                <h2 class="catalog-grid-heading">
                    {tvText(lang, 'rails.browseAll')}
                </h2>
            ) : null}
            <div class="catalog-filters">
                <label>
                    {tvText(lang, 'catalog.search')}
                    <input
                        type="search"
                        aria-label={tvText(lang, 'catalog.search')}
                        value={r.query}
                        onInput={(e) =>
                            tv.setRoute({
                                ...r,
                                query: e.currentTarget.value,
                                page: 0,
                            })
                        }
                    />
                </label>
                {r.view === 'search' ? (
                    <label>
                        {tvText(lang, 'catalog.content')}
                        <TvSelect
                            label={tvText(lang, 'catalog.content')}
                            value={r.kind}
                            options={[
                                { value: 'movie', label: tvText(lang, 'nav.movies') },
                                { value: 'series', label: tvText(lang, 'nav.series') },
                                { value: 'live', label: tvText(lang, 'nav.live') },
                            ]}
                            onChange={(value) =>
                                tv.setRoute({
                                    ...r,
                                    kind: value as typeof r.kind,
                                    page: 0,
                                    category: '',
                                })
                            }
                        />
                    </label>
                ) : null}
                <label>
                    {tvText(lang, 'catalog.category')}
                    <TvSelect
                        label={tvText(lang, 'catalog.category')}
                        value={r.category}
                        options={[
                            { value: '', label: tvText(lang, 'catalog.allCategories') },
                            ...tv.catalog.categories.map((c) => ({
                                value: c.id,
                                label: c.name,
                            })),
                        ]}
                        onChange={(value) =>
                            tv.setRoute({ ...r, category: value, page: 0 })
                        }
                    />
                </label>
                {r.kind === 'movie' || r.kind === 'series' ? (
                    <>
                        <label>
                            {lang === 'en' ? 'Release year' : 'Ano'}
                            <TvSelect
                                label={lang === 'en' ? 'Release year' : 'Ano'}
                                focusKey="catalog-year"
                                value={yearFilter}
                                options={[
                                    {
                                        value: '',
                                        label:
                                            lang === 'en'
                                                ? 'All years'
                                                : 'Todos os anos',
                                    },
                                    { value: '2026', label: '2026' },
                                    { value: '2025', label: '2025' },
                                    { value: '2024', label: '2024' },
                                    { value: '2023', label: '2023' },
                                    { value: '2020-2022', label: '2020 – 2022' },
                                    { value: '2010-2019', label: '2010 – 2019' },
                                    {
                                        value: 'classic',
                                        label:
                                            lang === 'en'
                                                ? 'Classics (<2010)'
                                                : 'Clássicos (<2010)',
                                    },
                                ]}
                                onChange={(value) => setYearFilter(value)}
                            />
                        </label>
                        <CatalogOrder tv={tv} kind={r.kind} />
                    </>
                ) : null}
            </div>
            <CatalogSortNotice tv={tv} />
            <VirtualCollection
                key={tv.catalogKey}
                layout={r.kind === 'live' ? 'stations' : 'posters'}
                items={list}
                more={tv.hasMore}
                busy={tv.catalogBusy}
                error={tv.catalogError}
                loadMore={tv.loadMore}
                restoreKey={tv.restoreKey}
                restoreScroll={tv.restoreScroll}
                render={(item) => <Poster item={item} open={tv.open} />}
            />
            {!tv.busy && !list.length ? (
                <Empty>{tvText(lang, 'catalog.empty')}</Empty>
            ) : null}
        </>
    );
}
