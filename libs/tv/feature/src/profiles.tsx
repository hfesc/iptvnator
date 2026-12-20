import { useEffect, useState } from 'preact/hooks';
import {
    extractSyncedSettings,
    fetchServerProfiles,
    pushSyncedSettings,
    unlockServerProfile,
    type TvProfile,
} from '@iptvnator/tv/data-access';
import { restoreFocus } from '@iptvnator/tv/ui';
import { tvText } from '@iptvnator/tv/util';
import type { TvModel } from './use-tv';

const AVATAR_GRADIENTS = [
    'linear-gradient(135deg, #e50914, #8b0000)',
    'linear-gradient(135deg, #2563eb, #1e3a8a)',
    'linear-gradient(135deg, #10b981, #065f46)',
    'linear-gradient(135deg, #f59e0b, #b45309)',
    'linear-gradient(135deg, #8b5cf6, #4c1d95)',
    'linear-gradient(135deg, #ec4899, #831843)',
];

function avatarBackground(profile: TvProfile, index: number): string {
    if (profile.colour && /^#[0-9a-f]{3,8}$/i.test(profile.colour)) {
        return `linear-gradient(135deg, ${profile.colour}, rgba(10, 10, 10, 0.85))`;
    }
    return AVATAR_GRADIENTS[index % AVATAR_GRADIENTS.length];
}

export function ProfilesScreen({ tv }: { tv: TvModel }) {
    const lang = tv.data.language;
    const lib = tv.data.library;
    const [profiles, setProfiles] = useState<TvProfile[]>([]);
    const [loading, setLoading] = useState(false);
    const [selectedPinProfile, setSelectedPinProfile] =
        useState<TvProfile | null>(null);
    const [pin, setPin] = useState('');
    const [pinError, setPinError] = useState('');
    const [unlocking, setUnlocking] = useState(false);

    useEffect(() => {
        if (!lib?.url || !lib.instanceId) return;
        const abort = new AbortController();
        setLoading(true);
        void fetchServerProfiles(
            lib.url,
            lib.token,
            lib.instanceId,
            abort.signal
        ).then((snap) => {
            if (abort.signal.aborted) return;
            const list = snap?.profiles ?? [];
            setProfiles(list);
            setLoading(false);
            if (list.length) {
                const initial =
                    list.find((p) => p.id === tv.data.activeProfileId) ??
                    list[0];
                restoreFocus(`profile:${initial.id}`, 'profiles:skip');
            }
        });
        return () => abort.abort();
    }, [lib?.url, lib?.token, lib?.instanceId]);

    async function activateProfile(profile: TvProfile) {
        await tv.update((data) => {
            const currentId = data.activeProfileId || 'default';
            if (currentId === profile.id) {
                return {
                    ...data,
                    activeProfileId: profile.id,
                    activeProfileName: profile.name,
                };
            }
            // Isolate per-profile favorites, history, recent channels & resume positions.
            const nextStates = {
                ...(data.profileStates ?? {}),
                [currentId]: {
                    favorites: data.favorites,
                    history: data.history,
                    positions: data.positions,
                },
            };
            const targetState = nextStates[profile.id] ?? {
                favorites: [],
                history: [],
                positions: {},
            };
            return {
                ...data,
                activeProfileId: profile.id,
                activeProfileName: profile.name,
                favorites: targetState.favorites,
                history: targetState.history,
                positions: targetState.positions,
                profileStates: nextStates,
            };
        });
        tv.navigate('home');
    }

    function chooseProfile(profile: TvProfile) {
        if (profile.hasPin) {
            setSelectedPinProfile(profile);
            setPin('');
            setPinError('');
            return;
        }
        void activateProfile(profile);
    }

    async function submitPin(event: SubmitEvent) {
        event.preventDefault();
        if (!selectedPinProfile || !lib) return;
        setUnlocking(true);
        setPinError('');
        const result = await unlockServerProfile(
            lib.url,
            lib.token,
            lib.instanceId,
            selectedPinProfile.id,
            pin
        );
        setUnlocking(false);
        if (!result.ok) {
            setPinError(result.error ?? tvText(lang, 'profiles.wrongPin'));
            return;
        }
        const target = selectedPinProfile;
        setSelectedPinProfile(null);
        await activateProfile(target);
    }

    return (
        <section class="nuvio-profiles">
            <div class="nuvio-profiles-brand">
                ip<span>tv</span>nator
            </div>
            <h1>{tvText(lang, 'profiles.title')}</h1>
            <p class="nuvio-profiles-sub">{tvText(lang, 'profiles.subtitle')}</p>

            {!lib?.url ? (
                <div class="nuvio-profiles-empty">
                    <p role="status">{tvText(lang, 'profiles.none')}</p>
                    <button
                        class="primary"
                        data-focus="profiles:skip"
                        onClick={() => tv.navigate('home')}
                    >
                        {tvText(lang, 'nav.home')}
                    </button>
                </div>
            ) : loading ? (
                <p role="status" class="nuvio-profiles-sub">
                    …
                </p>
            ) : selectedPinProfile ? (
                <form
                    class="nuvio-pin-card"
                    onSubmit={(e) => void submitPin(e)}
                >
                    <div
                        class="nuvio-avatar"
                        style={`background: ${avatarBackground(selectedPinProfile, 0)}`}
                    >
                        {selectedPinProfile.emoji ||
                            selectedPinProfile.name.slice(0, 1).toUpperCase()}
                    </div>
                    <h2>{selectedPinProfile.name}</h2>
                    <label>
                        {tvText(lang, 'profiles.enterPin')}
                        <input
                            type="password"
                            inputMode="numeric"
                            value={pin}
                            autoFocus
                            onInput={(e) => setPin(e.currentTarget.value)}
                        />
                    </label>
                    {pinError ? <p role="alert">{pinError}</p> : null}
                    <div class="actions">
                        <button
                            type="submit"
                            class="primary"
                            disabled={unlocking}
                        >
                            {tvText(lang, 'profiles.unlock')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setSelectedPinProfile(null)}
                        >
                            {tvText(lang, 'profiles.cancel')}
                        </button>
                    </div>
                </form>
            ) : (
                <div class="nuvio-profiles-row" data-tv-horizontal>
                    {profiles.map((profile, index) => {
                        const active = tv.data.activeProfileId === profile.id;
                        return (
                            <button
                                key={profile.id}
                                class={`nuvio-profile-tile ${active ? 'is-active' : ''}`}
                                data-focus={`profile:${profile.id}`}
                                onClick={() => chooseProfile(profile)}
                            >
                                <span
                                    class="nuvio-avatar"
                                    style={`background: ${avatarBackground(profile, index)}`}
                                >
                                    {profile.emoji ||
                                        profile.name.slice(0, 1).toUpperCase()}
                                </span>
                                <strong class="nuvio-profile-name">
                                    {profile.name}
                                </strong>
                                <span class="nuvio-profile-badges">
                                    {profile.kids
                                        ? tvText(lang, 'profiles.kids')
                                        : ''}
                                    {profile.hasPin
                                        ? ` 🔒 ${tvText(lang, 'profiles.pinProtected')}`
                                        : ''}
                                </span>
                            </button>
                        );
                    })}
                </div>
            )}

            {lib?.url && !selectedPinProfile ? (
                <div class="nuvio-profiles-footer">
                    <label class="check nuvio-auto-toggle">
                        <input
                            type="checkbox"
                            checked={tv.data.autoSelectLastProfile}
                            data-focus="profiles:auto-select"
                            onChange={(event) => {
                                const checked = event.currentTarget.checked;
                                void tv
                                    .update((d) => ({
                                        ...d,
                                        autoSelectLastProfile: checked,
                                    }))
                                    .then(() => {
                                        if (lib?.url) {
                                            void pushSyncedSettings(
                                                lib.url,
                                                lib.token,
                                                extractSyncedSettings({
                                                    ...tv.data,
                                                    autoSelectLastProfile:
                                                        checked,
                                                })
                                            );
                                        }
                                    });
                            }}
                        />
                        {lang === 'en'
                            ? 'Auto-enter last selected profile on startup'
                            : 'Entrar direto no último perfil selecionado ao abrir'}
                    </label>
                </div>
            ) : null}
        </section>
    );
}
