import { HorizontalRail } from '@iptvnator/tv/ui';
import { detailPeople, type Media } from '@iptvnator/tv/util';
import { PersonAvatar } from './person-avatar';

function extractProviderPeople(item: Media) {
    const details = item.raw?.['details'] as
        | { info?: Record<string, unknown> }
        | undefined;
    const info = details?.info ?? item.raw;
    const result: {
        name: string;
        role: string;
        profileUrl: string | null;
        tmdbPersonId?: number;
    }[] = [];
    const directorRaw = String(info?.['director'] ?? '').trim();
    if (directorRaw && directorRaw.toLowerCase() !== 'n/a') {
        for (const name of directorRaw.split(/[,/]/).map((s) => s.trim()).filter(Boolean).slice(0, 2)) {
            result.push({ name, role: 'Direção', profileUrl: null });
        }
    }
    const castRaw = String(info?.['cast'] ?? info?.['actors'] ?? '').trim();
    if (castRaw && castRaw.toLowerCase() !== 'n/a') {
        for (const name of castRaw.split(/[,/]/).map((s) => s.trim()).filter(Boolean).slice(0, 12)) {
            if (!result.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
                result.push({ name, role: 'Elenco', profileUrl: null });
            }
        }
    }
    return result;
}

export function MetadataCredits({
    item,
    open,
}: {
    item: Media;
    open: (person: { tmdbId: number; name: string }) => void;
}) {
    const metadata = item.metadata;
    const tmdbPeople = detailPeople(item);
    const people =
        tmdbPeople.length > 0 ? tmdbPeople : extractProviderPeople(item);
    if (!people.length) return null;
    const heading =
        metadata?.authorRole === 'Creators'
            ? 'Criação e elenco'
            : metadata?.authorRole === 'Directors'
              ? 'Direção e elenco'
              : 'Direção e elenco';
    return (
        <section class="metadata-credits" aria-label="Créditos e elenco">
            <h2>{heading}</h2>
            <HorizontalRail label={heading}>
                <ul class="people-list" data-tv-horizontal>
                    {people.map((person) => (
                        <li key={person.tmdbPersonId ?? person.name}>
                            <button
                                class="person-chip"
                                data-focus={`person:${person.tmdbPersonId ?? person.name}`}
                                disabled={!person.tmdbPersonId}
                                aria-label={`Ver filmografia: ${person.name}`}
                                onClick={() => {
                                    if (person.tmdbPersonId)
                                        open({
                                            tmdbId: person.tmdbPersonId,
                                            name: person.name,
                                        });
                                }}
                            >
                                <PersonAvatar
                                    name={person.name}
                                    photo={person.profileUrl}
                                />
                                <span>
                                    <strong>{person.name}</strong>
                                    <small>{person.role}</small>
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            </HorizontalRail>
        </section>
    );
}
