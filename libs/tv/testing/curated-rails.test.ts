import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Media } from '@iptvnator/tv/util';
import {
    buildCatalogShowcaseRails,
    buildHomeRails,
    extractRating,
    extractYear,
    pickLatestReleases,
    pickNewAdded,
    pickPopular,
} from '../feature/src/curated-rails';

function makeItem(overrides: Partial<Media> & { id: string }): Media {
    return {
        sourceId: 'src1',
        providerId: overrides.id,
        kind: 'movie',
        title: `Title ${overrides.id}`,
        raw: {},
        ...overrides,
    };
}

test('extractRating normalizes metadata rating, 10-scale and 5-scale Xtream ratings', () => {
    assert.equal(
        extractRating(makeItem({ id: '1', raw: { rating_5based: 4.5 } })),
        9
    );
    assert.equal(
        extractRating(makeItem({ id: '2', raw: { rating: '8.3' } })),
        8.3
    );
    assert.equal(
        extractRating(
            makeItem({
                id: '3',
                metadata: {
                    tmdbId: 1,
                    cast: [],
                    authors: [],
                    authorRole: 'Directors',
                    rating: 7.6,
                },
            })
        ),
        7.6
    );
});

test('extractYear extracts valid years from metadata, year field, releaseDate or title', () => {
    assert.equal(extractYear(makeItem({ id: '1', year: '2025' })), 2025);
    assert.equal(
        extractYear(makeItem({ id: '2', title: 'Dune Part Two (2024)' })),
        2024
    );
    assert.equal(
        extractYear(
            makeItem({ id: '3', raw: { releaseDate: '2026-03-10' } })
        ),
        2026
    );
});

test('pickPopular, pickNewAdded, and pickLatestReleases rank items properly', () => {
    const items = [
        makeItem({
            id: 'old-hit',
            title: 'Classic (2010)',
            addedAt: 100,
            raw: { rating: '9.2' },
        }),
        makeItem({
            id: 'new-drop',
            title: 'Brand New (2026)',
            addedAt: 500,
            raw: { rating: '6.5' },
        }),
        makeItem({
            id: 'mid',
            title: 'Mid Movie (2023)',
            addedAt: 300,
            raw: { rating: '8.0' },
        }),
    ];

    assert.equal(pickPopular(items)[0].id, 'old-hit');
    assert.equal(pickNewAdded(items)[0].id, 'new-drop');
    assert.equal(pickLatestReleases(items)[0].id, 'new-drop');
});

test('buildHomeRails and buildCatalogShowcaseRails produce localized Netflix sections', () => {
    const home = [
        makeItem({ id: 'm1', kind: 'movie', addedAt: 100, raw: { rating: '9.0' }, year: '2025' }),
        makeItem({ id: 'm2', kind: 'movie', addedAt: 200, raw: { rating: '7.0' }, year: '2026' }),
        makeItem({ id: 's1', kind: 'series', addedAt: 300, raw: { rating: '8.8' }, year: '2025' }),
        makeItem({ id: 'l1', kind: 'live', title: 'SporTV' }),
    ];
    const railsPt = buildHomeRails({ home, favorites: [], language: 'pt-BR' });
    assert.ok(railsPt.some((r) => r.id === 'popular-movies' && r.title === 'Filmes populares'));
    assert.ok(railsPt.some((r) => r.id === 'new-movies' && r.title === 'Novidades em filmes'));
    assert.ok(railsPt.some((r) => r.id === 'popular-series' && r.title === 'Séries populares'));
    assert.ok(railsPt.some((r) => r.id === 'catalog-live' && r.title === 'TV ao vivo agora'));

    const movies = [
        makeItem({ id: 'a', year: '2024', addedAt: 10, raw: { rating: '8.5' } }),
        makeItem({ id: 'b', year: '2026', addedAt: 50, raw: { rating: '7.2' } }),
        makeItem({ id: 'c', year: '2025', addedAt: 30, raw: { rating: '9.1' } }),
        makeItem({ id: 'd', year: '2023', addedAt: 20, raw: { rating: '6.8' } }),
    ];
    const showcase = buildCatalogShowcaseRails('movie', movies, 'pt-BR');
    assert.deepEqual(
        showcase.map((r) => r.id),
        ['movie-popular', 'movie-new', 'movie-releases']
    );
});
