const SITE_ORIGIN = 'https://www.ivandubai.xyz';
const FUJAIRAH_SOURCE = '/src/content/blog/fujairah-industrial-real-estate.md';
const FUJAIRAH_BROKEN_PATH = '/blog/post-24/';
const FUJAIRAH_CANONICAL_PATH = '/blog/industrialnaya-nedvizhimost-oae-180-mlrd-aed-goszakazov/';

const VERIFIED_CANONICAL_PATHS = new Set([
    '/blog',
    '/blog/kommercheskaya-promyshlennaya-nedvizhimost-dubai-q2-2026',
    '/cases',
    '/contact',
    '/en/blog',
    '/en/blog/post-22',
    '/en/cases',
    '/en/contact',
    '/en/projects',
    '/en/projects/project-1',
    '/projects',
    '/projects/project-1'
]);

function canonicalizeHref(href, sourcePath) {
    if (typeof href !== 'string' || !href) return href;

    let url;
    try {
        url = new URL(href, SITE_ORIGIN);
    } catch {
        return href;
    }

    if (url.origin !== SITE_ORIGIN) return href;

    if (sourcePath.endsWith(FUJAIRAH_SOURCE) && url.pathname === FUJAIRAH_BROKEN_PATH) {
        url.pathname = FUJAIRAH_CANONICAL_PATH;
        return serializeHref(url, href);
    }

    if (!VERIFIED_CANONICAL_PATHS.has(url.pathname)) return href;
    url.pathname += '/';
    return serializeHref(url, href);
}

function serializeHref(url, original) {
    const suffix = `${url.search}${url.hash}`;
    return /^https?:\/\//i.test(original) ? `${url.origin}${url.pathname}${suffix}` : `${url.pathname}${suffix}`;
}

function visit(node, sourcePath) {
    if (!node || typeof node !== 'object') return;

    if ((node.type === 'link' || node.type === 'definition') && typeof node.url === 'string') {
        node.url = canonicalizeHref(node.url, sourcePath);
    }

    if (node.type === 'html' && typeof node.value === 'string') {
        node.value = node.value.replace(/(\bhref\s*=\s*)(["'])([^"']*)\2/gi, (match, prefix, quote, href) => {
            const canonical = canonicalizeHref(href, sourcePath);
            return canonical === href ? match : `${prefix}${quote}${canonical}${quote}`;
        });
    }

    for (const child of node.children || []) visit(child, sourcePath);
}

export default function remarkCanonicalInternalLinks() {
    return (tree, file) => {
        const sourcePath = String(file?.path || file?.history?.[0] || '');
        visit(tree, sourcePath);
    };
}

export { canonicalizeHref };
