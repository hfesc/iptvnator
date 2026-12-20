import { BackendConnection } from './backend-connection';
import { PhoneSetup } from './phone-setup';
import { normalizeStalkerMacAddress } from '@iptvnator/shared/interfaces';
import { restoreFocus } from '@iptvnator/tv/ui';
import type { JSX } from 'preact';
import { useRef, useState } from 'preact/hooks';
import {
    benchmarkHosts,
    parseMirrorHosts,
    type HostBenchmarkResult,
} from '@iptvnator/tv/data-access';
import {
    httpUrl,
    removeSourceData,
    Source,
    Provider,
    type ListProfile,
    type LiveStreamFormat,
} from '@iptvnator/tv/util';
import { TvModel } from './use-tv';
const STALKER_SERVER_NOTE =
    'Stalker portals need IPTVnator’s home server on this TV. Enter its address under Home server below, or use Find backend.';
const STALKER_SERVER_REQUIRED =
    'Add your home server address under Home server to save a Stalker portal on this TV.';
export function Sources({ tv }: { tv: TvModel }) {
    const [type, setType] = useState<Provider>('xtream');
    const [editing, setEditing] = useState<Source>();
    const [failure, setFailure] = useState('');
    const [saving, setSaving] = useState(false);
    const [benchmarking, setBenchmarking] = useState(false);
    const [benchmarkResults, setBenchmarkResults] = useState<
        HostBenchmarkResult[]
    >([]);
    const formRef = useRef<HTMLFormElement>(null);
    const urlInputRef = useRef<HTMLInputElement>(null);
    const phoneSetupButton = useRef<HTMLButtonElement>(null);
    const firstSourceButton = useRef<HTMLButtonElement>(null);
    // Without a home server this TV requests providers itself, which Stalker cannot use.
    const stalkerNeedsServer =
        type === 'stalker' && tv.backend.withoutServer === 'direct';

    function moveFocus(
        event: KeyboardEvent,
        button: HTMLButtonElement | null | undefined
    ) {
        if (!button || button.disabled) return;
        event.preventDefault();
        event.stopPropagation();
        button.focus();
    }

    function handleSourceRowKeyDown(
        event: JSX.TargetedKeyboardEvent<HTMLDivElement>
    ) {
        const up = event.key === 'ArrowUp' || event.keyCode === 38;
        const down = event.key === 'ArrowDown' || event.keyCode === 40;
        if (!up && !down) return;

        const row = event.currentTarget;
        const adjacentRow = up
            ? row.previousElementSibling
            : row.nextElementSibling;
        if (!adjacentRow) {
            if (up) moveFocus(event, phoneSetupButton.current);
            return;
        }

        const column = Array.from(row.querySelectorAll('button')).findIndex(
            (button) => button === event.target
        );
        const buttons = adjacentRow.querySelectorAll('button');
        const matchingButton = buttons[column];
        moveFocus(
            event,
            matchingButton && !matchingButton.disabled
                ? matchingButton
                : buttons[0]
        );
    }

    function handlePhoneSetupKeyDown(event: KeyboardEvent) {
        if (event.key === 'ArrowDown' || event.keyCode === 40)
            moveFocus(event, firstSourceButton.current);
    }

    function edit(source: Source) {
        setFailure('');
        setBenchmarkResults([]);
        setEditing(source);
        setType(source.provider);
    }
    async function runHostBenchmark() {
        const form = formRef.current;
        if (!form) return;
        const values = new FormData(form);
        const primary = String(values.get('url') ?? '').trim();
        const mirrors = String(values.get('mirrorUrls') ?? '');
        const username = String(values.get('username') ?? '').trim();
        const password = String(values.get('password') ?? '').trim();
        const hosts = parseMirrorHosts(primary, mirrors);
        if (!hosts.length) {
            setFailure('Enter at least one provider URL before testing hosts.');
            return;
        }
        setFailure('');
        setBenchmarking(true);
        try {
            const serverUrl =
                tv.data.library?.url || tv.data.backend || undefined;
            const token =
                tv.data.library?.token || tv.data.backendToken || undefined;
            const response = await benchmarkHosts({
                serverUrl,
                token,
                hosts,
                username: username || undefined,
                password: password || undefined,
            });
            setBenchmarkResults(response.results);
            if (response.bestHost && urlInputRef.current) {
                urlInputRef.current.value = response.bestHost;
            }
        } catch {
            setFailure('Could not benchmark hosts. Check your connection.');
        } finally {
            setBenchmarking(false);
        }
    }
    async function submit(event: SubmitEvent) {
        event.preventDefault();
        setFailure('');
        const values = new FormData(event.currentTarget as HTMLFormElement);
        const rawField = (key: string) => String(values.get(key) ?? '');
        const field = (key: string) => rawField(key).trim();
        const enteredMac = String(values.get('macAddress') ?? '');
        if (stalkerNeedsServer && !field('backend')) {
            setFailure(STALKER_SERVER_REQUIRED);
            restoreFocus('backend:url');
            return;
        }
        try {
            const source: Source = {
                id:
                    editing?.id ??
                    `tv-${Date.now()}-${Math.random().toString(36).slice(2)}`,
                name: field('name'),
                provider: type,
                url: httpUrl(field('url')),
                ...(type !== 'm3u'
                    ? {
                          username: field('username'),
                          password:
                              type === 'stalker'
                                  ? String(values.get('password') ?? '')
                                  : field('password'),
                      }
                    : {}),
                ...(type === 'xtream'
                    ? {
                          listProfile: (field('listProfile') === 'full'
                              ? 'full'
                              : 'optimized') as ListProfile,
                          liveFormat: (field('liveFormat') === 'm3u8' ||
                          field('liveFormat') === 'ts'
                              ? field('liveFormat')
                              : 'auto') as LiveStreamFormat,
                          mirrorUrls: parseMirrorHosts(
                              '',
                              rawField('mirrorUrls')
                          ),
                      }
                    : {}),
                ...(type === 'stalker'
                    ? {
                          macAddress:
                              editing && enteredMac === editing.macAddress
                                  ? editing.macAddress
                                  : (normalizeStalkerMacAddress(enteredMac) ??
                                    field('macAddress')),
                          serialNumber: rawField('serialNumber'),
                          deviceId1: rawField('deviceId1'),
                          deviceId2: rawField('deviceId2'),
                          signature1: rawField('signature1'),
                          signature2: rawField('signature2'),
                      }
                    : {}),
            };
            setSaving(true);
            const server = field('backend');
            await tv.saveSource(source, server ? httpUrl(server) : '');
        } catch {
            setFailure(
                'Check the URL fields. Use HTTP or HTTPS addresses without embedded login credentials.'
            );
        } finally {
            setSaving(false);
        }
    }
    return (
        <>
            <p class="muted">
                Your subscriptions. Server sources are managed in the PWA.
            </p>
            <PhoneSetup
                tv={tv}
                startButtonRef={phoneSetupButton}
                onStartKeyDown={handlePhoneSetupKeyDown}
            />
            <div class="source-list">
                {tv.data.sources.map((source, index) => (
                    <div
                        class="source-row"
                        key={source.id}
                        onKeyDown={handleSourceRowKeyDown}
                    >
                        <button
                            ref={index === 0 ? firstSourceButton : undefined}
                            onClick={() => {
                                void tv.switchSource(source.id);
                            }}
                        >
                            {tv.data.activeId === source.id ? '● ' : ''}
                            {source.name}
                        </button>
                        <button
                            disabled={!!source.libraryId || !!source.m3uItems}
                            onClick={() => edit(source)}
                        >
                            {source.libraryId
                                ? 'Server source'
                                : source.m3uItems
                                  ? 'Stored playlist'
                                  : 'Edit'}
                        </button>
                        <button
                            disabled={!!source.libraryId}
                            onClick={() => {
                                if (
                                    confirm(
                                        `Remove ${source.name} and its local viewing data?`
                                    )
                                )
                                    tv.update((d) =>
                                        removeSourceData(d, source.id)
                                    ).catch(() =>
                                        tv.setError('Source was not removed.')
                                    );
                            }}
                        >
                            Remove
                        </button>
                    </div>
                ))}
            </div>
            <div class="filters">
                {(['xtream', 'stalker', 'm3u'] as Provider[]).map((p) => (
                    <button
                        aria-pressed={type === p}
                        onClick={() => {
                            setFailure('');
                            setType(p);
                            setEditing(undefined);
                        }}
                    >
                        {p.toUpperCase()}
                    </button>
                ))}
            </div>
            <form
                ref={formRef}
                class="source-form"
                onSubmit={submit}
                key={`${type}:${editing?.id ?? 'new'}`}
            >
                <h2>{editing ? 'Edit source' : 'Add a source'}</h2>
                {stalkerNeedsServer && !tv.backend.url.trim() ? (
                    <p role="note">{STALKER_SERVER_NOTE}</p>
                ) : null}
                <BackendConnection tv={tv} />
                <label>
                    Name
                    <input name="name" required defaultValue={editing?.name} />
                </label>
                <label>
                    {type === 'm3u' ? 'Playlist URL' : 'Provider URL'}
                    <input
                        ref={urlInputRef}
                        name="url"
                        type="url"
                        required
                        defaultValue={editing?.url}
                        placeholder="https://provider.example"
                    />
                </label>
                {type !== 'm3u' ? (
                    <>
                        <label>
                            Username{type === 'stalker' ? ' (if required)' : ''}
                            <input
                                name="username"
                                required={type === 'xtream'}
                                defaultValue={editing?.username}
                                autoComplete="off"
                            />
                        </label>
                        <label>
                            Password
                            <input
                                name="password"
                                type="password"
                                required={type === 'xtream'}
                                defaultValue={editing?.password}
                                autoComplete="off"
                            />
                        </label>
                    </>
                ) : null}
                {type === 'xtream' ? (
                    <>
                        <label>
                            Perfil da lista (performance)
                            <select
                                name="listProfile"
                                defaultValue={
                                    editing?.listProfile ?? 'optimized'
                                }
                            >
                                <option value="optimized">
                                    Otimizada · Recomendada (remove SD/ruído/+18)
                                </option>
                                <option value="full">
                                    Completa (todas as categorias)
                                </option>
                            </select>
                        </label>
                        <label>
                            Formato de stream ao vivo
                            <select
                                name="liveFormat"
                                defaultValue={editing?.liveFormat ?? 'auto'}
                            >
                                <option value="auto">
                                    Auto (prioriza HLS .m3u8)
                                </option>
                                <option value="m3u8">
                                    HLS (.m3u8) · Mais estável no AVPlay
                                </option>
                                <option value="ts">
                                    MPEG-TS (.ts) · Troca rápida
                                </option>
                            </select>
                        </label>
                        <label>
                            Mirrors alternativos (opcional, 1 por linha ou vírgula)
                            <input
                                name="mirrorUrls"
                                defaultValue={(editing?.mirrorUrls ?? []).join(
                                    ', '
                                )}
                                placeholder="http://mirror1.example, http://mirror2.example"
                            />
                        </label>
                        <div class="actions" style="margin-bottom: 20px;">
                            <button
                                type="button"
                                disabled={benchmarking}
                                onClick={() => void runHostBenchmark()}
                            >
                                {benchmarking
                                    ? 'Testando hosts…'
                                    : 'Testar hosts e escolher o mais rápido'}
                            </button>
                        </div>
                        {benchmarkResults.length > 0 ? (
                            <div class="backend-results" role="status">
                                {benchmarkResults.map((r) => (
                                    <span key={r.host} class="muted">
                                        {r.ok && r.authOk
                                            ? '✓'
                                            : r.ok
                                              ? '•'
                                              : '✕'}{' '}
                                        {r.host} · {r.latencyMs}ms
                                        {r.httpStatus
                                            ? ` (HTTP ${r.httpStatus})`
                                            : r.error
                                              ? ` (${r.error})`
                                              : ''}
                                    </span>
                                ))}
                            </div>
                        ) : null}
                    </>
                ) : null}
                {type === 'stalker' ? (
                    <>
                        <label>
                            MAC address
                            <input
                                name="macAddress"
                                required
                                defaultValue={editing?.macAddress}
                                placeholder="00:1A:79:00:00:01"
                            />
                        </label>
                        <details>
                            <summary>Existing MAG device identity</summary>
                            <p class="muted">
                                Enter identity values supplied for your account.
                                Values are sent exactly as entered; IDs are
                                never generated automatically.
                            </p>
                            {[
                                ['serialNumber', 'Serial number'],
                                ['deviceId1', 'Device ID'],
                                ['deviceId2', 'Device ID 2'],
                                ['signature1', 'Signature'],
                                ['signature2', 'Signature 2'],
                            ].map(([key, label]) => (
                                <label>
                                    {label}
                                    <input
                                        name={key}
                                        defaultValue={
                                            editing?.[
                                                key as keyof Source
                                            ] as string
                                        }
                                    />
                                </label>
                            ))}
                        </details>
                    </>
                ) : null}
                {failure ? <p role="alert">{failure}</p> : null}
                <button class="primary" disabled={saving}>
                    {saving ? 'Saving…' : 'Save and connect'}
                </button>
            </form>
        </>
    );
}
