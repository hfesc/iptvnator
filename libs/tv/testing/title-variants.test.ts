import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    extractMediaRating,
    getMediaVariantBadge,
    getMediaVariants,
    parseTitleVariant,
    unifyMediaVariants,
    type Media,
} from '@iptvnator/tv/util';

function movie(id: string, title: string, raw: Record<string, unknown> = {}): Media {
    return {
        id,
        sourceId: 's1',
        providerId: id,
        kind: 'movie',
        title,
        raw,
    };
}

test('parseTitleVariant extracts clean title, audio/quality labels, and priority', () => {
    const cinema = parseTitleVariant('Vingadores: Doutor Destino [Cinema]');
    assert.equal(cinema.cleanTitle, 'Vingadores: Doutor Destino');
    assert.equal(cinema.isCinema, true);

    const uhd = parseTitleVariant('Vingadores: Doutor Destino [4K]');
    assert.equal(uhd.cleanTitle, 'Vingadores: Doutor Destino');
    assert.equal(uhd.is4k, true);

    const sub = parseTitleVariant('Vingadores: Doutor Destino [L]');
    assert.equal(sub.cleanTitle, 'Vingadores: Doutor Destino');
    assert.equal(sub.isSubtitled, true);

    assert.equal(cinema.normalizedKey, uhd.normalizedKey);
    assert.equal(uhd.normalizedKey, sub.normalizedKey);
    assert.ok(uhd.priority > sub.priority);
    assert.ok(sub.priority > cinema.priority);
});

test('unifyMediaVariants collapses duplicates, picks 4K primary, and keeps all variants', () => {
    const items = [
        movie('1', 'Duna Parte Dois [Cinema]', { rating: '8.5' }),
        movie('2', 'Duna Parte Dois [L]', { rating: '8.5' }),
        movie('3', 'Duna Parte Dois [4K]', { rating: '8.5' }),
        movie('4', 'Matrix (1999)', { rating_5based: 4.4 }),
    ];

    const unified = unifyMediaVariants(items);
    assert.equal(unified.length, 2);
    assert.equal(unified[0].id, '3');
    assert.equal(unified[0].title, 'Duna Parte Dois');
    assert.equal(getMediaVariants(unified[0]).length, 3);
    assert.equal(getMediaVariantBadge(unified[0]), '4K · DUB · LEG');
    assert.equal(extractMediaRating(unified[0]), 8.5);
    assert.equal(extractMediaRating(unified[1]), 8.8);
});
