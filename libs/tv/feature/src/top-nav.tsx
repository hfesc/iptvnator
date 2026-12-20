import { tvText, type TvMessageKey } from '@iptvnator/tv/util';
import { TvIcon } from '@iptvnator/tv/ui';
import type { View } from './navigation';
import type { TvModel } from './use-tv';

const PRIMARY_TABS: View[] = ['home', 'live', 'movies', 'series'];

const SHOW_TOP_NAV_VIEWS = new Set<View>([
    'home',
    'live',
    'movies',
    'series',
    'calendar',
    'favorites',
    'history',
    'search',
]);

export function TopNav({
    tv,
    onNavigate,
}: {
    tv: TvModel;
    onNavigate: (view: View) => void;
}) {
    const view = tv.route.view;
    if (!SHOW_TOP_NAV_VIEWS.has(view)) return null;
    const lang = tv.data.language;

    return (
        <div class="top-nav" role="navigation" aria-label="Primary categories">
            <div class="top-nav-tabs" data-tv-horizontal>
                {PRIMARY_TABS.map((tab) => (
                    <button
                        key={tab}
                        class="top-nav-tab"
                        data-focus={`top-nav:${tab}`}
                        aria-current={view === tab ? 'page' : undefined}
                        onClick={() => onNavigate(tab)}
                    >
                        {tvText(lang, `nav.${tab}` as TvMessageKey)}
                    </button>
                ))}
            </div>
            <div class="top-nav-utils" data-tv-horizontal>
                <button
                    class="top-nav-icon-btn"
                    data-focus="top-nav:search"
                    aria-label={lang === 'en' ? 'Search' : 'Buscar'}
                    aria-current={view === 'search' ? 'page' : undefined}
                    onClick={() => onNavigate('search')}
                >
                    <TvIcon name="search" />
                </button>
                <button
                    class="top-nav-icon-btn"
                    data-focus="top-nav:calendar"
                    aria-label={tvText(lang, 'nav.calendar')}
                    aria-current={view === 'calendar' ? 'page' : undefined}
                    onClick={() => onNavigate('calendar')}
                >
                    <TvIcon name="calendar" />
                </button>
                {tv.data.activeProfileName ? (
                    <button
                        class="top-nav-profile"
                        data-focus="top-nav:profiles"
                        aria-current={view === 'profiles' ? 'page' : undefined}
                        onClick={() => onNavigate('profiles')}
                    >
                        <span class="top-nav-avatar" aria-hidden="true">
                            {tv.data.activeProfileName.slice(0, 1).toUpperCase()}
                        </span>
                        <span>{tv.data.activeProfileName}</span>
                    </button>
                ) : null}
            </div>
        </div>
    );
}
