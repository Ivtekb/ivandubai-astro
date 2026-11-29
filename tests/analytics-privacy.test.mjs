import test from 'node:test';
import assert from 'node:assert/strict';
import {
    analyticsCookieNames,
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

test('drops unsupported source, invalid format, contact-like values and duplicate UTM keys', () => {
    const input = new URLSearchParams('utm_source=instagram&utm_medium=social&utm_campaign=person%40example.com&utm_content=post%20one&utm_source=facebook');
    assert.equal(sanitizeUtm(input).toString(), 'utm_medium=social');
});

test('sanitizes page URLs to the local path and checked UTM keys', () => {
    assert.equal(
        sanitizePageUrl('https://www.ivandubai.xyz/en/contact/?success=true&utm_source=linkedin&utm_medium=social&email=a%40b.com&token=secret'),
        'https://www.ivandubai.xyz/en/contact/?utm_source=linkedin&utm_medium=social'
    );
});

test('rejects external or parameterized referrers', () => {
    assert.equal(sanitizeReferrer('https://www.ivandubai.xyz/blog/post-28/?email=a%40b.com'), 'https://www.ivandubai.xyz/blog/post-28/');
    assert.equal(sanitizeReferrer('https://social.example/post?user=secret'), '');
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
