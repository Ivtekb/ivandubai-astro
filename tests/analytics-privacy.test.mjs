import test from 'node:test';
import assert from 'node:assert/strict';
import {
    analyticsCookieNames,
    brochureCampaign,
    brochureDownload,
    consentExpiry,
    emitMetricoolPageView,
    sanitizePageUrl,
    sanitizeReferrer,
    sanitizeUtm
} from '../src/scripts/analytics-privacy.js';

test('retains only approved source, medium and safe dynamic campaign/content UTM values', () => {
    const input = new URLSearchParams('utm_source=Facebook&utm_medium=social&utm_campaign=post-28-ru&utm_content=fb_v1&email=person%40example.com');
    assert.equal(sanitizeUtm(input).toString(), 'utm_source=facebook&utm_medium=social&utm_campaign=post-28-ru&utm_content=fb_v1');
});

test('preserves confirmed search, AI and social source labels', () => {
    for (const source of ['google.com', 'bing.com', 'yandex.ru', 'chatgpt.com', 'gemini.google.com', 'perplexity.ai', 'claude.ai', 'facebook', 'linkedin', 'x', 'instagram', 'telegram']) {
        assert.equal(sanitizeUtm(new URLSearchParams(`utm_source=${source}&utm_medium=social`)).get('utm_source'), source);
    }
});

test('drops unknown sources, invalid format, contact-like values and duplicate UTM keys', () => {
    const input = new URLSearchParams('utm_source=person.example&utm_medium=social&utm_campaign=person%40example.com&utm_content=post%20one&utm_source=facebook');
    assert.equal(sanitizeUtm(input).toString(), 'utm_medium=social');
});

test('sanitizes page URLs to the local path and checked UTM keys', () => {
    assert.equal(
        sanitizePageUrl('https://www.ivandubai.xyz/en/contact/?success=true&utm_source=linkedin&utm_medium=social&email=a%40b.com&token=secret'),
        'https://www.ivandubai.xyz/en/contact/?utm_source=linkedin&utm_medium=social'
    );
});

test('keeps approved same-site referrer path and safe UTM values', () => {
    assert.equal(sanitizeReferrer('https://www.ivandubai.xyz/blog/post-28/?email=a%40b.com'), 'https://www.ivandubai.xyz/blog/post-28/');
    assert.equal(sanitizeReferrer('https://www.ivandubai.xyz/blog/post-28/?utm_source=facebook&utm_medium=social&email=a%40b.com'), 'https://www.ivandubai.xyz/blog/post-28/?utm_source=facebook&utm_medium=social');
});

test('keeps an approved external referrer origin only, stripping path, query and fragment', () => {
    assert.equal(sanitizeReferrer('https://chatgpt.com/share/abc123?email=a%40b.com#private'), 'https://chatgpt.com/');
    assert.equal(sanitizeReferrer('https://www.google.com/search?q=private'), 'https://www.google.com/');
    assert.equal(sanitizeReferrer('https://gemini.google.com/app/123?prompt=private'), 'https://gemini.google.com/');
});

test('rejects unknown, identifying and insecure external referrers', () => {
    assert.equal(sanitizeReferrer('https://social.example/post?user=secret'), '');
    assert.equal(sanitizeReferrer('https://chatgpt.com.evil.example/path'), '');
    assert.equal(sanitizeReferrer('https://person@chatgpt.com/path'), '');
    assert.equal(sanitizeReferrer('http://chatgpt.com/path'), '');
    assert.equal(sanitizeReferrer('https://chatgpt.com:8443/path'), '');
});

test('skips unsafe page paths instead of reporting them as the home page', () => {
    assert.equal(sanitizePageUrl('https://www.ivandubai.xyz/client%40example.com'), null);
    assert.equal(sanitizePageUrl('https://outside.example/private'), null);
});

test('finds Google and Yandex analytics cookie names for revocation cleanup', () => {
    assert.deepEqual(
        [...analyticsCookieNames('_ga=1; _ga_123=2; _gid=3; _ym_uid=4; _ym_d=5; yandexuid=6; session=7')].sort(),
        ['_ga', '_ga_123', '_gid', '_ym_d', '_ym_uid', 'yandexuid'].sort()
    );
});

test('consent expiry is six calendar months from the choice date', () => {
    assert.equal(consentExpiry(new Date('2026-11-29T00:00:00Z')), new Date('2027-05-29T00:00:00Z').getTime());
});

test('Metricool receives a sanitized URL/referrer while the browser URL is restored immediately', () => {
    const current = new URL('https://www.ivandubai.xyz/en/contact/?success=true&utm_source=linkedin&utm_medium=social&email=private%40example.com');
    const history = {
        state: { synthetic: true },
        replaceState(_state, _title, next) { current.href = new URL(next, current).href; }
    };
    const windowRef = { location: current, history };
    Object.defineProperty(windowRef, 'location', { get: () => current });
    const documentRef = { location: current, referrer: 'https://www.ivandubai.xyz/blog/post-28/?email=private%40example.com' };
    const captured = [];
    const sent = emitMetricoolPageView(windowRef, documentRef, () => {
        captured.push({ url: documentRef.location.href, referrer: documentRef.referrer });
    }, 'synthetic-hash');
    assert.equal(sent, true);
    assert.deepEqual(captured, [{
        url: 'https://www.ivandubai.xyz/en/contact/?utm_source=linkedin&utm_medium=social',
        referrer: 'https://www.ivandubai.xyz/blog/post-28/'
    }]);
    assert.equal(current.href, 'https://www.ivandubai.xyz/en/contact/?success=true&utm_source=linkedin&utm_medium=social&email=private%40example.com');
    assert.equal(documentRef.referrer, 'https://www.ivandubai.xyz/blog/post-28/?email=private%40example.com');
});

test('Metricool receives approved external referrer origin and skips an unsafe page path', () => {
    const current = new URL('https://www.ivandubai.xyz/en/contact/?email=private%40example.com');
    const history = { state: null, replaceState(_state, _title, next) { current.href = new URL(next, current).href; } };
    const windowRef = { location: current, history };
    Object.defineProperty(windowRef, 'location', { get: () => current });
    const documentRef = { location: current, referrer: 'https://claude.ai/chat/secret?x=private#id' };
    const captured = [];
    assert.equal(emitMetricoolPageView(windowRef, documentRef, () => captured.push({ referrer: documentRef.referrer }), 'hash'), true);
    assert.deepEqual(captured, [{ referrer: 'https://claude.ai/' }]);
    assert.equal(emitMetricoolPageView(windowRef, documentRef, () => assert.fail('unsafe page must not be sent'), 'hash', 'https://www.ivandubai.xyz/person%40example.com'), false);
});

test('retains only exact campaign channel pairs and brochure/language labels', () => {
    for (const [source, medium] of [['whatsapp', 'messaging'], ['email', 'email']]) {
        const q = new URLSearchParams(`utm_source=${source}&utm_medium=${medium}&utm_campaign=dubai-2027&utm_content=renting-ru&email=private%40example.com`);
        assert.equal(sanitizeUtm(q).toString(), `utm_source=${source}&utm_medium=${medium}&utm_campaign=dubai-2027&utm_content=renting-ru`);
        q.append('utm_source', 'other');
        assert.equal(brochureCampaign(q), null);
    }
    assert.equal(brochureCampaign(new URLSearchParams('utm_source=email&utm_medium=email&utm_campaign=dubai-2027&utm_content=private%40example.com')), null);
    assert.equal(sanitizeUtm(new URLSearchParams('utm_source=email&utm_medium=email&utm_campaign=other')).has('utm_source'), false);
});

test('recognizes only the six same-origin locale-matched PDF links on FAQ', () => {
    const origin = 'https://www.ivandubai.xyz';
    for (const lang of ['ru', 'en']) {
        const page = lang === 'ru' ? '/faq/' : '/en/faq/';
        for (const brochure of ['renting', 'buying', 'owning']) {
            const name = `${brochure}-${lang}.pdf`;
            assert.deepEqual(brochureDownload(new URL(`/downloads/dubai-2027/${name}`, origin), origin, page), {
                brochure, brochure_language: lang, file_name: name
            });
        }
    }
    assert.equal(brochureDownload(new URL('/downloads/dubai-2027/renting-en.pdf', origin), origin, '/faq/'), null);
    assert.equal(brochureDownload(new URL('https://other.example/downloads/dubai-2027/renting-ru.pdf'), origin, '/faq/'), null);
    assert.equal(brochureDownload(new URL('/downloads/dubai-2027/renting-ru.pdf', origin), origin, '/blog/'), null);
});
