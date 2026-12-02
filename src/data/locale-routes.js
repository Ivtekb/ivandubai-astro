const pairedStaticPaths = [
    '/',
    '/about/',
    '/blog/',
    '/cases/',
    '/contact/',
    '/faq/',
    '/projects/',
    '/selection/',
    '/services/',
    '/terms/',
    '/privacy/'
];

// Explicit pairs are reserved for editorially verified pages whose slugs differ.
const explicitTranslationPairs = new Map([
    ['/blog/short-term-rentals-dubai-2025/', '/en/blog/post-2/'],
    ['/blog/golden-visa-uae-real-estate-2025/', '/en/blog/post-3/'],
    ['/blog/dubai-2026-market-maturity/', '/en/blog/post-5/'],
    ['/blog/etihad-rail-2026-railway-arbitrage/', '/en/blog/post-6/'],
    ['/blog/price-of-fear-capital-institutions/', '/en/blog/post-7/'],
    ['/blog/dubai-law-4-2026-subarenda/', '/en/blog/post-9/'],
    ['/blog/ai-uae-amazon-aws-fintech/', '/en/blog/post-10/'],
    ['/blog/dubai-5-3-mlrd-920-mlrd-rezervov/', '/en/blog/post-11/'],
    ['/blog/korrekciya-rynka-oae-2026-strukturnaya-ustojchivost/', '/en/blog/post-12/'],
    ['/blog/dubai-maritime-city-investicii-2026/', '/en/blog/post-13/'],
    ['/blog/dubai-2026-arendatory-ipoteka/', '/en/blog/post-14/'],
    ['/blog/dubai-viza-rezidenstvo-2026-novye-pravila/', '/en/blog/post-15/'],
    ['/blog/dubai-upal-na-50-dannye-dld-2026/', '/en/blog/post-16/'],
    ['/blog/hotel-apartment-vs-residential-dubai-2026/', '/en/blog/post-17/'],
    ['/blog/ofis-dubai-2026-konec-virtualnogo-stola/', '/en/blog/post-18/'],
    ['/blog/tyazhelaya-promyshlennost-logistika-oae-2026-2028/', '/en/blog/post-19/'],
    ['/blog/dubai-rynok-nedvizhimosti-korrekciya-sprosa-iyun-2026/', '/en/blog/post-20/'],
    ['/blog/blackstone-difc-dubai-novyj-cikl-rynka-nedvizhimosti/', '/en/blog/post-21/'],
    ['/blog/kommercheskaya-promyshlennaya-nedvizhimost-dubai-q2-2026/', '/en/blog/post-22/'],
    ['/blog/dubai-958-mlrd-aed-ultra-prime-gotovaya-vtorichka-avgust-2026/', '/en/blog/post-23/'],
    ['/blog/industrialnaya-nedvizhimost-oae-180-mlrd-aed-goszakazov/', '/en/blog/post-24/'],
    ['/blog/nedvizhimost-dubaya-matematika-puzyrya-2026/', '/en/blog/post-25/'],
    ['/blog/zaveshchanie-v-oae-dengi-nedvizhimost-opeka-detej/', '/en/blog/post-26/']
]);

const englishToRussian = new Map(
    Array.from(explicitTranslationPairs, ([ru, en]) => [en, ru])
);

export const serviceAnchorIds = new Set([
    'real-estate',
    'property-presentation',
    'mortgage-finance',
    'property-supervision',
    'property-care',
    'property-inspection',
    'architecture-design',
    'construction-renovation',
    'residency-banking'
]);

export function normalizeRoutePath(path) {
    if (!path || path === '/') return '/';
    const withoutHashOrQuery = path.split(/[?#]/, 1)[0];
    return withoutHashOrQuery.endsWith('/') ? withoutHashOrQuery : `${withoutHashOrQuery}/`;
}

export function buildAvailableRoutes(collections) {
    const availableRoutes = new Set();

    for (const path of pairedStaticPaths) {
        availableRoutes.add(path);
        availableRoutes.add(path === '/' ? '/en/' : `/en${path}`);
    }

    const sections = ['blog', 'cases', 'projects'];
    for (let index = 0; index < sections.length; index++) {
        const section = sections[index];
        const entries = collections[index] ?? [];
        for (const entry of entries) {
            const english = entry.id.startsWith('en/');
            const id = english ? entry.id.slice(3) : entry.id;
            availableRoutes.add(`${english ? '/en' : ''}/${section}/${id}/`);
        }

        for (const english of [false, true]) {
            const count = entries.filter(({ id }) => id.startsWith('en/') === english).length;
            for (let page = 2; page <= Math.ceil(count / 8); page++) {
                availableRoutes.add(`${english ? '/en' : ''}/${section}/${page}/`);
            }
        }
    }

    return availableRoutes;
}

export function resolveLanguagePair(currentPath, availableRoutes) {
    const normalized = normalizeRoutePath(currentPath);
    const isEnglish = /^\/en(?:\/|$)/.test(normalized);
    const ruPath = englishToRussian.get(normalized)
        ?? (normalized.replace(/^\/en(?=\/)/, '') || '/');
    const enPath = explicitTranslationPairs.get(ruPath)
        ?? (ruPath === '/' ? '/en/' : `/en${ruPath}`);

    if (!availableRoutes.has(ruPath) || !availableRoutes.has(enPath)) return null;
    return { ruPath, enPath, currentLanguage: isEnglish ? 'en' : 'ru' };
}

export function getLanguageSwitchTarget(currentPath, hash, availableRoutes) {
    const pair = resolveLanguagePair(currentPath, availableRoutes);
    if (!pair) return null;

    const targetPath = pair.currentLanguage === 'en' ? pair.ruPath : pair.enPath;
    const normalized = normalizeRoutePath(currentPath);
    const isServicesPath = normalized === '/services/' || normalized === '/en/services/';
    const fragment = typeof hash === 'string' ? hash.replace(/^#/, '') : '';
    const suffix = isServicesPath && serviceAnchorIds.has(fragment) ? `#${fragment}` : '';
    return `${targetPath}${suffix}`;
}

export function getHreflangUrls(currentPath, availableRoutes, baseUrl) {
    const pair = resolveLanguagePair(currentPath, availableRoutes);
    if (!pair) return [];
    return [
        { lang: 'ru', url: baseUrl + pair.ruPath },
        { lang: 'en', url: baseUrl + pair.enPath },
        { lang: 'x-default', url: baseUrl + pair.ruPath }
    ];
}
