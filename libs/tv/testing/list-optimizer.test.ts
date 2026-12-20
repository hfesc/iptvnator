import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    isNoisyCategory,
    optimizeCategories,
    parseMirrorHosts,
} from '@iptvnator/tv/data-access';

test('isNoisyCategory flags adult, SD-only, and foreign categories while keeping BR/FHD/4K', () => {
    assert.equal(isNoisyCategory('ADULTOS +18'), true);
    assert.equal(isNoisyCategory('XXX Channels'), true);
    assert.equal(isNoisyCategory('CANAIS | ESPORTES SD'), true);
    assert.equal(isNoisyCategory('AR | SPORTS'), true);
    assert.equal(isNoisyCategory('DE | MOVIES'), true);

    assert.equal(isNoisyCategory('CANAIS | ESPORTES FHD'), false);
    assert.equal(isNoisyCategory('CANAIS | ESPORTES 4K'), false);
    assert.equal(isNoisyCategory('FILMES | LANCAMENTOS'), false);
    assert.equal(isNoisyCategory('BR | CANAIS SD / FHD'), false);
    assert.equal(isNoisyCategory('SERIES | NETFLIX'), false);
});

test('optimizeCategories filters noisy categories in optimized mode and keeps all in full mode', () => {
    const categories = [
        { id: '1', name: 'FILMES | LANCAMENTOS' },
        { id: '2', name: 'SERIES | NETFLIX' },
        { id: '3', name: 'CANAIS | ESPORTES FHD' },
        { id: '4', name: 'CANAIS | ESPORTES SD' },
        { id: '5', name: 'ADULTOS +18' },
        { id: '6', name: 'DE | MOVIES' },
    ];

    const opt = optimizeCategories(categories, 'optimized');
    assert.deepEqual(
        opt.categories.map((c) => c.id),
        ['1', '2', '3']
    );
    assert.equal(opt.hiddenCount, 3);
    assert.equal(opt.allowedIds?.has('1'), true);
    assert.equal(opt.allowedIds?.has('4'), false);

    const full = optimizeCategories(categories, 'full');
    assert.equal(full.categories.length, 6);
    assert.equal(full.allowedIds, null);
});

test('optimizeCategories safety guard preserves list if >85% would be dropped', () => {
    const onlyForeign = [
        { id: '1', name: 'DE | SPORTS' },
        { id: '2', name: 'FR | CINEMA' },
        { id: '3', name: 'IT | NEWS' },
    ];
    const result = optimizeCategories(onlyForeign, 'optimized');
    assert.equal(result.categories.length, 3);
    assert.equal(result.allowedIds, null);
});

test('parseMirrorHosts deduplicates and splits by newline, comma, or semicolon', () => {
    const hosts = parseMirrorHosts(
        'http://pfast27.com',
        'http://mirror1.example, http://pfast27.com\nhttp://mirror2.example; http://mirror3.example'
    );
    assert.deepEqual(hosts, [
        'http://pfast27.com',
        'http://mirror1.example',
        'http://mirror2.example',
        'http://mirror3.example',
    ]);
});
