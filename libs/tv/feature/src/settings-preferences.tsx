import { TvSelect } from '@iptvnator/tv/ui';
import {
    extractSyncedSettings,
    pushSyncedSettings,
} from '@iptvnator/tv/data-access';
import { tvText, type UserData } from '@iptvnator/tv/util';
import { useEffect, useState } from 'preact/hooks';
import type { TvModel } from './use-tv';

type Toggle = 'epg' | 'seriesAutoplay' | 'playerUpNextCard';
type Category = 'layout' | 'epg' | 'playback';
type Values = Partial<
    Pick<
        UserData,
        | 'layout'
        | 'language'
        | 'playerEngine'
        | 'avplayBufferSeconds'
        | 'listProfile'
        | 'liveFormat'
        | Toggle
    >
>;

const copy: Record<
    Category,
    {
        title: string;
        description: string;
        toggles: { field: Toggle; label: string }[];
    }
> = {
    layout: {
        title: 'Appearance',
        description: 'Choose how titles appear on Home.',
        toggles: [],
    },
    epg: {
        title: 'Programme guide',
        description: 'Show programme information supplied by your TV provider.',
        toggles: [{ field: 'epg', label: 'Show provider programme guide' }],
    },
    playback: {
        title: 'Playback',
        description:
            'When an episode ends, the next one plays. The Up next card shows it shortly before the end.',
        // Same names, labels and defaults as the desktop and web settings.
        toggles: [
            { field: 'seriesAutoplay', label: 'Autoplay next episode' },
            { field: 'playerUpNextCard', label: '"Up next" card' },
        ],
    },
};

/** The category's switches, read through `value` (no Object.fromEntries on TV). */
function toggleValues(
    category: Category,
    value: (field: Toggle) => boolean
): Values {
    const values: Values = {};
    for (const { field } of copy[category].toggles)
        values[field] = value(field);
    return values;
}

function persistedValues(data: UserData, category: Category): Values {
    if (category === 'layout')
        return { layout: data.layout, language: data.language };
    if (category === 'playback')
        return {
            ...toggleValues(category, (field) => data[field]),
            playerEngine: data.playerEngine,
            avplayBufferSeconds: data.avplayBufferSeconds,
            listProfile: data.listProfile,
            liveFormat: data.liveFormat,
        };
    return toggleValues(category, (field) => data[field]);
}

// Each form owns its category's persisted fields. Saving one category must
// never commit another category's draft, including after a phone settings
// update.
export function SettingsPreferences({
    tv,
    category,
}: {
    tv: TvModel;
    category: Category;
}) {
    const persisted = persistedValues(tv.data, category);
    const persistedKey = JSON.stringify(persisted);
    const [values, setValues] = useState<Values>(persisted);
    const [saved, setSaved] = useState(false);
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        setValues(persisted);
    }, [persistedKey]);
    const change = (next: Values) => {
        setValues((current) => ({ ...current, ...next }));
        setSaved(false);
    };
    const save = (event: SubmitEvent) => {
        event.preventDefault();
        const draft = values;
        const persist = async () => {
            setSaving(true);
            try {
                let nextSnapshot: UserData | undefined;
                await tv.update((data) => {
                    nextSnapshot =
                        category === 'layout'
                            ? {
                                  ...data,
                                  layout:
                                      draft.layout === 'shelf'
                                          ? 'shelf'
                                          : 'cinema',
                                  language:
                                      draft.language === 'en' ? 'en' : 'pt-BR',
                              }
                            : category === 'playback'
                              ? {
                                    ...data,
                                    ...toggleValues(
                                        category,
                                        (field) => draft[field] === true
                                    ),
                                    playerEngine:
                                        draft.playerEngine === 'avplay' ||
                                        draft.playerEngine === 'html5'
                                            ? draft.playerEngine
                                            : 'auto',
                                    avplayBufferSeconds:
                                        draft.avplayBufferSeconds === 2 ||
                                        draft.avplayBufferSeconds === 10
                                            ? draft.avplayBufferSeconds
                                            : 5,
                                    listProfile:
                                        draft.listProfile === 'full'
                                            ? 'full'
                                            : 'optimized',
                                    liveFormat:
                                        draft.liveFormat === 'm3u8' ||
                                        draft.liveFormat === 'ts'
                                            ? draft.liveFormat
                                            : 'auto',
                                }
                              : {
                                    ...data,
                                    ...toggleValues(
                                        category,
                                        (field) => draft[field] === true
                                    ),
                                };
                    return nextSnapshot;
                });
                if (nextSnapshot?.library?.url) {
                    void pushSyncedSettings(
                        nextSnapshot.library.url,
                        nextSnapshot.library.token,
                        extractSyncedSettings(nextSnapshot)
                    );
                }
                setSaved(true);
                tv.setError('');
            } catch {
                tv.setError(
                    'Settings could not be saved.',
                    () => void persist(),
                    'Retry saving settings'
                );
            } finally {
                setSaving(false);
            }
        };
        setSaved(false);
        void persist();
    };
    return (
        <form class="source-form" onSubmit={save}>
            <h2>
                {category === 'layout'
                    ? tvText(tv.data.language, 'settings.appearance')
                    : category === 'epg'
                      ? tvText(tv.data.language, 'settings.epg')
                      : tvText(tv.data.language, 'settings.playback')}
            </h2>
            <p class="muted">
                {category === 'layout'
                    ? tvText(tv.data.language, 'settings.appearanceDesc')
                    : category === 'epg'
                      ? tvText(tv.data.language, 'settings.epgDesc')
                      : tvText(tv.data.language, 'settings.playbackDesc')}
            </p>
            {category === 'layout' ? (
                <>
                    <label>
                        {tvText(tv.data.language, 'settings.language')}
                        <TvSelect
                            label={tvText(
                                tv.data.language,
                                'settings.language'
                            )}
                            focusKey="settings:language:value"
                            value={String(values.language ?? 'pt-BR')}
                            options={[
                                { value: 'pt-BR', label: 'Português (Brasil)' },
                                { value: 'en', label: 'English' },
                            ]}
                            onChange={(next) =>
                                change({
                                    language: next === 'en' ? 'en' : 'pt-BR',
                                })
                            }
                        />
                    </label>
                    <label>
                        {tvText(tv.data.language, 'settings.homeComposition')}
                        <TvSelect
                            label={tvText(
                                tv.data.language,
                                'settings.homeComposition'
                            )}
                            focusKey="settings:layout:value"
                            value={String(values.layout)}
                            options={[
                                { value: 'cinema', label: 'Кинозал · Cinema' },
                                { value: 'shelf', label: 'Витрина · Showcase' },
                            ]}
                            onChange={(next) =>
                                change({
                                    layout:
                                        next === 'shelf' ? 'shelf' : 'cinema',
                                })
                            }
                        />
                    </label>
                </>
            ) : (
                <>
                    {category === 'playback' ? (
                        <>
                            <label>
                                {tvText(tv.data.language, 'settings.playerEngine')}
                                <TvSelect
                                    label={tvText(
                                        tv.data.language,
                                        'settings.playerEngine'
                                    )}
                                    focusKey="settings:playerEngine:value"
                                    value={String(values.playerEngine ?? 'auto')}
                                    options={[
                                        {
                                            value: 'auto',
                                            label: 'Auto (Samsung AVPlay)',
                                        },
                                        {
                                            value: 'avplay',
                                            label: 'Samsung AVPlay',
                                        },
                                        {
                                            value: 'html5',
                                            label: 'HTML5 <video>',
                                        },
                                    ]}
                                    onChange={(next) =>
                                        change({
                                            playerEngine:
                                                next === 'avplay' ||
                                                next === 'html5'
                                                    ? next
                                                    : 'auto',
                                        })
                                    }
                                />
                            </label>
                            <label>
                                {tvText(tv.data.language, 'settings.bufferSize')}
                                <TvSelect
                                    label={tvText(
                                        tv.data.language,
                                        'settings.bufferSize'
                                    )}
                                    focusKey="settings:avplayBufferSeconds:value"
                                    value={String(
                                        values.avplayBufferSeconds ?? 5
                                    )}
                                    options={[
                                        {
                                            value: '2',
                                            label: tvText(
                                                tv.data.language,
                                                'settings.bufferLow'
                                            ),
                                        },
                                        {
                                            value: '5',
                                            label: tvText(
                                                tv.data.language,
                                                'settings.bufferMedium'
                                            ),
                                        },
                                        {
                                            value: '10',
                                            label: tvText(
                                                tv.data.language,
                                                'settings.bufferHigh'
                                            ),
                                        },
                                    ]}
                                    onChange={(next) =>
                                        change({
                                            avplayBufferSeconds:
                                                next === '2'
                                                    ? 2
                                                    : next === '10'
                                                      ? 10
                                                      : 5,
                                        })
                                    }
                                />
                            </label>
                            <label>
                                Perfil da lista (performance)
                                <TvSelect
                                    label="Perfil da lista"
                                    focusKey="settings:listProfile:value"
                                    value={String(
                                        values.listProfile ?? 'optimized'
                                    )}
                                    options={[
                                        {
                                            value: 'optimized',
                                            label: 'Otimizada (Recomendada)',
                                        },
                                        {
                                            value: 'full',
                                            label: 'Completa (todas categorias)',
                                        },
                                    ]}
                                    onChange={(next) =>
                                        change({
                                            listProfile:
                                                next === 'full'
                                                    ? 'full'
                                                    : 'optimized',
                                        })
                                    }
                                />
                            </label>
                            <label>
                                Formato de stream ao vivo
                                <TvSelect
                                    label="Formato de stream ao vivo"
                                    focusKey="settings:liveFormat:value"
                                    value={String(values.liveFormat ?? 'auto')}
                                    options={[
                                        {
                                            value: 'auto',
                                            label: 'Auto (HLS .m3u8)',
                                        },
                                        {
                                            value: 'm3u8',
                                            label: 'HLS (.m3u8) · Estável',
                                        },
                                        {
                                            value: 'ts',
                                            label: 'MPEG-TS (.ts) · Zap rápido',
                                        },
                                    ]}
                                    onChange={(next) =>
                                        change({
                                            liveFormat:
                                                next === 'm3u8' || next === 'ts'
                                                    ? next
                                                    : 'auto',
                                        })
                                    }
                                />
                            </label>
                        </>
                    ) : null}
                    {copy[category].toggles.map(({ field, label }) => {
                        const toggleLabel =
                            field === 'epg'
                                ? tvText(tv.data.language, 'settings.epgShow')
                                : field === 'seriesAutoplay'
                                  ? tvText(
                                        tv.data.language,
                                        'settings.autoplayNext'
                                    )
                                  : field === 'playerUpNextCard'
                                    ? tvText(
                                          tv.data.language,
                                          'settings.upNextCard'
                                      )
                                    : label;
                        return (
                            <label class="check" key={field}>
                                <input
                                    type="checkbox"
                                    name={field}
                                    data-focus={`settings:${field}:value`}
                                    checked={values[field] === true}
                                    onChange={(event) =>
                                        change({
                                            [field]: event.currentTarget.checked,
                                        })
                                    }
                                />
                                {toggleLabel}
                            </label>
                        );
                    })}
                </>
            )}
            <button
                class="primary"
                disabled={saving}
                data-focus={`settings:${category}:save`}
            >
                {saving
                    ? tvText(tv.data.language, 'settings.saving')
                    : tvText(tv.data.language, 'settings.save')}
            </button>
            {saved ? (
                <p role="status">
                    {tvText(tv.data.language, 'settings.saved')}
                </p>
            ) : null}
        </form>
    );
}
