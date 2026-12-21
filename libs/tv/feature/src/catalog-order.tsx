import { TvSelect } from '@iptvnator/tv/ui';
import { useState } from 'preact/hooks';
import { normalizeCatalogSort } from '@iptvnator/tv/util';
import { TvModel } from './use-tv';
export function CatalogOrder({
    tv,
    kind,
}: {
    tv: TvModel;
    kind: 'movie' | 'series';
}) {
    const lang = tv.data.language;
    const isEn = lang === 'en';
    const [saving, setSaving] = useState(false);
    const sort = tv.data.catalogSort[kind];
    return (
        <label>
            {isEn ? 'Sort by' : 'Ordenar por'}
            <TvSelect
                label={isEn ? 'Sort by' : 'Ordenar por'}
                focusKey="catalog-sort"
                value={sort}
                disabled={saving}
                onChange={async (value, control) => {
                    const next = normalizeCatalogSort(value);
                    setSaving(true);
                    try {
                        await tv.update((data) => ({
                            ...data,
                            catalogSort: { ...data.catalogSort, [kind]: next },
                        }));
                        document.querySelector('main')?.scrollTo(0, 0);
                    } catch {
                        tv.setError(
                            isEn
                                ? 'Sort order was not saved. Free TV storage and retry.'
                                : 'Não foi possível salvar a ordenação.'
                        );
                    } finally {
                        setSaving(false);
                        requestAnimationFrame(() => {
                            if (
                                control.isConnected &&
                                document.activeElement === document.body
                            )
                                control.focus();
                        });
                    }
                }}
                options={[
                    {
                        value: 'recent',
                        label: isEn
                            ? 'Date added (latest first)'
                            : 'Adicionados recentemente',
                    },
                    {
                        value: 'release',
                        label: isEn
                            ? 'Release year (newest first)'
                            : 'Ano de lançamento (mais novos)',
                    },
                    {
                        value: 'rating',
                        label: isEn
                            ? 'Top rated (IMDb / TMDB)'
                            : 'Melhor nota (IMDb / TMDB)',
                    },
                    {
                        value: 'title',
                        label: isEn ? 'Title · A–Z' : 'Título · A–Z',
                    },
                    {
                        value: 'provider',
                        label: isEn ? 'Provider order' : 'Ordem do provedor',
                    },
                ]}
            />
        </label>
    );
}
export function CatalogSortNotice({ tv }: { tv: TvModel }) {
    const kind = tv.route.kind;
    if (
        (kind !== 'movie' && kind !== 'series') ||
        tv.data.catalogSort[kind] !== 'recent'
    )
        return null;
    const provider = tv.data.sources.find(
        (s) => s.id === tv.data.activeId
    )?.provider;
    const isEn = tv.data.language === 'en';
    const message =
        provider === 'm3u'
            ? isEn
                ? 'No added dates in M3U; playlist order is used.'
                : 'Sem datas de adição em M3U; usando ordem da lista.'
            : provider === 'xtream' && kind === 'series'
              ? isEn
                  ? 'Uses update dates when added dates are unavailable.'
                  : 'Usa datas de atualização quando a data de adição não está disponível.'
              : '';
    return message ? <p class="muted">{message}</p> : null;
}
