import test from 'node:test';
import assert from 'node:assert/strict';
import remarkCanonicalInternalLinks, { canonicalizeHref } from '../src/lib/remark-canonical-internal-links.mjs';

test('normalizes only confirmed route paths and preserves query and fragment', () => {
    assert.equal(canonicalizeHref('/contact?success=true#form', '/src/content/blog/post-1.md'), '/contact/?success=true#form');
    assert.equal(canonicalizeHref('https://www.ivandubai.xyz/en/projects/project-1?tab=2#plans', '/src/content/projects/en/project-1.md'), 'https://www.ivandubai.xyz/en/projects/project-1/?tab=2#plans');
    assert.equal(canonicalizeHref('/post-28.jpg', '/src/content/blog/post-1.md'), '/post-28.jpg');
    assert.equal(canonicalizeHref('/en', '/src/content/blog/post-1.md'), '/en');
    assert.equal(canonicalizeHref('https://partner.example/contact', '/src/content/blog/post-1.md'), 'https://partner.example/contact');
});

test('applies the approved Fujairah target only to its source article', () => {
    const oldHref = 'https://www.ivandubai.xyz/blog/post-24/?utm_source=facebook#industrial';
    assert.equal(
        canonicalizeHref(oldHref, '/repo/src/content/blog/fujairah-industrial-real-estate.md'),
        'https://www.ivandubai.xyz/blog/industrialnaya-nedvizhimost-oae-180-mlrd-aed-goszakazov/?utm_source=facebook#industrial'
    );
    assert.equal(canonicalizeHref(oldHref, '/repo/src/content/blog/post-1.md'), oldHref);
});

test('canonicalizes Markdown links and hrefs in raw HTML without changing link text', () => {
    const tree = {
        type: 'root',
        children: [
            { type: 'paragraph', children: [{ type: 'link', url: '/contact', children: [{ type: 'text', value: 'Contact' }] }] },
            { type: 'html', value: '<a href="/en/contact?form=1#send">Ask</a>' }
        ]
    };
    const transformer = remarkCanonicalInternalLinks();
    transformer(tree, { path: '/repo/src/content/blog/post-1.md' });
    assert.equal(tree.children[0].children[0].url, '/contact/');
    assert.equal(tree.children[0].children[0].children[0].value, 'Contact');
    assert.equal(tree.children[1].value, '<a href="/en/contact/?form=1#send">Ask</a>');
});
