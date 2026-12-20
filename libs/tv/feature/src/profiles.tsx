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
                restoreFocus(`profile:${initial.id}`, 'nav:profiles');
            }
        });
        return () => abort.abort();
    }, [lib?.url, lib?.token, lib?.instanceId]);

    async function activateProfile(profile: TvProfile) {
        await tv.update((data) => ({
            ...data,
            activeProfileId: profile.id,
            activeProfileName: profile.name,
        }));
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
        <section class="source-form profiles-screen">
            <h1>{tvText(lang, 'profiles.title')}</h1>
            <p class="muted">{tvText(lang, 'profiles.subtitle')}</p>

            {!lib?.url ? (
                <p role="status">{tvText(lang, 'profiles.none')}</p>
            ) : loading ? (
                <p role="status">…</p>
            ) : selectedPinProfile ? (
                <form class="source-form" onSubmit={(e) => void submitPin(e)}>
                    <h2>
                        {selectedPinProfile.emoji ? `${selectedPinProfile.emoji} ` : ''}
                        {selectedPinProfile.name}
                    </h2>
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
                <div class="profiles-grid">
                    {profiles.map((profile) => {
                        const active = tv.data.activeProfileId === profile.id;
                        return (
                            <button
                                key={profile.id}
                                class={`profile-card ${active ? 'primary' : ''}`}
                                data-focus={`profile:${profile.id}`}
                                onClick={() => chooseProfile(profile)}
                            >
                                <span class="profile-avatar">
                                    {profile.emoji || '👤'}
                                </span>
                                <strong>{profile.name}</strong>
                                {profile.kids ? (
                                    <small>{tvText(lang, 'profiles.kids')}</small>
                                ) : null}
                                {profile.hasPin ? (
                                    <small>
                                        🔒 {tvText(lang, 'profiles.pinProtected')}
                                    </small>
                                ) : null}
                            </button>
                        );
                    })}
                </div>
            )}
            {lib?.url && !selectedPinProfile ? (
                <label class="check" style="margin-top: 28px;">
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
                                                autoSelectLastProfile: checked,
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
            ) : null}
        </section>
    );
}
