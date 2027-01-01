export const ANALYTICS_ORIGIN = 'https://www.ivandubai.xyz';
export const TRACKED_UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];

const UTM_SOURCES = new Set([
    'facebook', 'facebook.com', 'linkedin', 'linkedin.com', 'x', 'x.com', 'twitter', 'twitter.com', 'instagram', 'instagram.com',
    'telegram', 'telegram.me', 't.me', 'medium', 'medium.com', 'substack', 'substack.com',
    'google', 'google.com', 'google.ae', 'google.co.uk', 'google.co.in', 'google.com.au', 'google.de', 'google.fr',
    'google.ca', 'google.ru', 'google.co.jp', 'bing', 'bing.com', 'yandex', 'yandex.com', 'yandex.ru', 'yandex.ae', 'ya.ru',
    'chatgpt.com', 'chat.openai.com', 'gemini.google.com', 'perplexity.ai', 'claude.ai'
]);
const UTM_MEDIUMS = new Set(['social']);
const PII_PATTERN = /(?:[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\+?\d[\d\s().-]{6,}\d)|\b(?:email|phone|telephone|mobile|whatsapp|contact|name|first|last)\b)/i;
const SENSITIVE_PATH_PATTERN = /(?:[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\+?\d[\d\s().-]{6,}\d))/i;
const SAFE_EXTERNAL_REFERRER_HOSTS = new Set([
    'google.com', 'www.google.com', 'google.ae', 'www.google.ae', 'google.co.uk', 'www.google.co.uk',
    'google.co.in', 'www.google.co.in', 'google.com.au', 'www.google.com.au', 'google.de', 'www.google.de',
    'google.fr', 'www.google.fr', 'google.ca', 'www.google.ca', 'google.ru', 'www.google.ru',
    'google.co.jp', 'www.google.co.jp', 'bing.com', 'www.bing.com', 'cn.bing.com',
    'yandex.com', 'www.yandex.com', 'yandex.ru', 'www.yandex.ru', 'yandex.ae', 'www.yandex.ae', 'ya.ru', 'www.ya.ru',
    'chatgpt.com', 'www.chatgpt.com', 'chat.openai.com', 'gemini.google.com', 'perplexity.ai', 'www.perplexity.ai',
    'claude.ai', 'www.claude.ai', 'facebook.com', 'www.facebook.com', 'm.facebook.com', 'l.facebook.com',
    'instagram.com', 'www.instagram.com', 'l.instagram.com', 'linkedin.com', 'www.linkedin.com', 'lnkd.in',
    'x.com', 'www.x.com', 'twitter.com', 'www.twitter.com', 't.co', 't.me', 'telegram.me', 'www.telegram.me', 'medium.com', 'www.medium.com',
    'substack.com', 'www.substack.com', 'youtube.com', 'www.youtube.com', 'youtu.be', 'reddit.com', 'www.reddit.com'
]);

export function isSafeUtmValue(key, value) {
    if (!TRACKED_UTM_KEYS.includes(key) || typeof value !== 'string') return false;
    const maxLength = key === 'utm_campaign' || key === 'utm_content' ? 64 : key === 'utm_source' ? 48 : 24;
    if (value.length === 0 || value.length > maxLength || PII_PATTERN.test(value)) return false;
    const format = key === 'utm_source' ? /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/i : /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/i;
    if (!format.test(value)) return false;
    if (key === 'utm_source') return UTM_SOURCES.has(value.toLowerCase());
    if (key === 'utm_medium') return UTM_MEDIUMS.has(value.toLowerCase());
    return true;
}


// Exact non-personal campaign labels; never treat arbitrary email/WhatsApp strings as safe.
const BROCHURE_TOPICS = new Set(['renting', 'buying', 'owning']);
const BROCHURE_CONTENT = /^(renting|buying|owning)-(ru|en)$/;

export function brochureCampaign(searchParams) {
    const unique = (key) => {
        const values = searchParams.getAll(key);
        return values.length === 1 ? values[0].toLowerCase() : '';
    };
    const source = unique('utm_source');
    const medium = unique('utm_medium');
    const campaign = unique('utm_campaign');
    const content = unique('utm_content');
    if (campaign !== 'dubai-2027' || !BROCHURE_CONTENT.test(content)) return null;
    if (!((source === 'whatsapp' && medium === 'messaging') || (source === 'email' && medium === 'email'))) return null;
    return { utm_source: source, utm_medium: medium, utm_campaign: campaign, utm_content: content };
}

export function brochureDownload(url, siteOrigin, pagePath) {
    if (url.origin !== siteOrigin || !['/faq/', '/en/faq/'].includes(pagePath)) return null;
    const match = /^\/downloads\/dubai-2027\/(renting|buying|owning)-(ru|en)\.pdf$/.exec(url.pathname);
    if (!match || !BROCHURE_TOPICS.has(match[1]) || match[2] !== (pagePath.startsWith('/en/') ? 'en' : 'ru')) return null;
    return { brochure: match[1], brochure_language: match[2], file_name: `${match[1]}-${match[2]}.pdf` };
}

export function sanitizeUtm(searchParams) {
    const campaign = brochureCampaign(searchParams);
    if (campaign) return new URLSearchParams(campaign);
    const result = new URLSearchParams();
    for (const key of TRACKED_UTM_KEYS) {
        const values = searchParams.getAll(key);
        if (values.length === 1 && isSafeUtmValue(key, values[0])) result.set(key, values[0].toLowerCase());
    }
    return result;
}

export function sanitizePageUrl(input, siteOrigin = ANALYTICS_ORIGIN) {
    try {
        const url = new URL(input, siteOrigin);
        if (url.origin !== siteOrigin || !/^\/[a-zA-Z0-9/_-]*$/.test(url.pathname) || SENSITIVE_PATH_PATTERN.test(url.pathname)) {
            return null;
        }
        const clean = new URL(url.pathname, siteOrigin);
        clean.search = sanitizeUtm(url.searchParams).toString();
        return clean.toString();
    } catch {
        return null;
    }
}

export function sanitizeReferrer(input, siteOrigin = ANALYTICS_ORIGIN) {
    if (!input) return '';
    try {
        const url = new URL(input);
        if (url.origin === siteOrigin) {
            if (!/^\/[a-zA-Z0-9/_-]*$/.test(url.pathname) || SENSITIVE_PATH_PATTERN.test(url.pathname)) return '';
            const clean = new URL(url.pathname, siteOrigin);
            clean.search = sanitizeUtm(url.searchParams).toString();
            return clean.toString();
        }
        if (url.protocol !== 'https:' || url.username || url.password || url.port || !SAFE_EXTERNAL_REFERRER_HOSTS.has(url.hostname.toLowerCase())) return '';
        return `https://${url.hostname.toLowerCase()}/`;
    } catch {
        return '';
    }
}

export function analyticsCookieNames(cookieString) {
    return new Set(cookieString.split(';').map((entry) => entry.trim().split('=')[0]).filter((name) =>
        /^(?:_ga(?:_|$)|_gid$|_gat(?:_|$)|_ym(?:_|$)|yandexuid$|yuidss$|ymex$|i$)/i.test(name)
    ));
}

export function emitMetricoolPageView(windowRef, documentRef, tracker, hash, pageUrl = windowRef?.location?.href, referrer = documentRef?.referrer) {
    if (!windowRef?.history?.replaceState || typeof tracker !== 'function') return false;
    const siteOrigin = windowRef.location.origin;
    const safeUrl = sanitizePageUrl(pageUrl, siteOrigin);
    if (!safeUrl) return false;
    const safeReferrer = sanitizeReferrer(referrer, siteOrigin);
    const originalUrl = windowRef.location.href;
    const originalDescriptor = Object.getOwnPropertyDescriptor(documentRef, 'referrer');
    let referrerOverridden = false;
    let urlOverridden = false;
    try {
        Object.defineProperty(documentRef, 'referrer', { configurable: true, value: safeReferrer });
        referrerOverridden = true;
        if (safeUrl !== originalUrl) {
            const safe = new URL(safeUrl);
            windowRef.history.replaceState(windowRef.history.state, '', `${safe.pathname}${safe.search}${safe.hash}`);
            urlOverridden = true;
        }
        tracker({ hash });
        return true;
    } catch {
        return false;
    } finally {
        if (urlOverridden) windowRef.history.replaceState(windowRef.history.state, '', originalUrl);
        if (referrerOverridden) {
            if (originalDescriptor) Object.defineProperty(documentRef, 'referrer', originalDescriptor);
            else delete documentRef.referrer;
        }
    }
}

export function consentExpiry(now = new Date()) {
    const expiry = new Date(now);
    expiry.setMonth(expiry.getMonth() + 6);
    return expiry.getTime();
}
