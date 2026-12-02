import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildAvailableRoutes,
    getHreflangUrls,
    getLanguageSwitchTarget,
    resolveLanguagePair
} from '../src/data/locale-routes.js';

const availableRoutes = buildAvailableRoutes([
    [
        { id: 'short-term-rentals-dubai-2025' },
        { id: 'en/post-2' },
        { id: 'unique-russian-post' }
    ],
    [],
    []
]);

test('static pages and Services resolve only when the counterpart exists', () => {
    assert.deepEqual(resolveLanguagePair('/services/', availableRoutes), {
        ruPath: '/services/',
        enPath: '/en/services/',
        currentLanguage: 'ru'
    });
    assert.equal(resolveLanguagePair('/blog/unique-russian-post/', availableRoutes), null);
});

test('explicit translated slugs remain paired in both directions', () => {
    assert.deepEqual(resolveLanguagePair('/blog/short-term-rentals-dubai-2025/', availableRoutes), {
        ruPath: '/blog/short-term-rentals-dubai-2025/',
        enPath: '/en/blog/post-2/',
        currentLanguage: 'ru'
    });
    assert.deepEqual(resolveLanguagePair('/en/blog/post-2/', availableRoutes), {
        ruPath: '/blog/short-term-rentals-dubai-2025/',
        enPath: '/en/blog/post-2/',
        currentLanguage: 'en'
    });
});

test('hreflang and the visual switcher use the same route pair', () => {
    const pair = resolveLanguagePair('/en/services/', availableRoutes);
    const hreflang = getHreflangUrls('/en/services/', availableRoutes, 'https://www.ivandubai.xyz');
    assert.deepEqual(hreflang, [
        { lang: 'ru', url: 'https://www.ivandubai.xyz/services/' },
        { lang: 'en', url: 'https://www.ivandubai.xyz/en/services/' },
        { lang: 'x-default', url: 'https://www.ivandubai.xyz/services/' }
    ]);
    assert.equal(getLanguageSwitchTarget('/en/services/', '#property-inspection', availableRoutes), pair.ruPath + '#property-inspection');
});

test('switching preserves only a known shared Services anchor', () => {
    assert.equal(getLanguageSwitchTarget('/services/', '#property-care', availableRoutes), '/en/services/#property-care');
    assert.equal(getLanguageSwitchTarget('/services/', '#unknown', availableRoutes), '/en/services/');
    assert.equal(getLanguageSwitchTarget('/services/?source=nav', '#real-estate', availableRoutes), '/en/services/#real-estate');
});
