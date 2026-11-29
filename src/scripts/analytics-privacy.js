export const ANALYTICS_ORIGIN = 'https://www.ivandubai.xyz';
export const TRACKED_UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];

const UTM_SOURCES = new Set(['facebook', 'linkedin', 'x']);
const UTM_MEDIUMS = new Set(['social']);
const PII_PATTERN = /(?:[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\+?\d[\d\s().-]{6,}\d)|\b(?:email|phone|telephone|mobile|whatsapp|contact|name|first|last)\b)/i;
const SENSITIVE_PATH_PATTERN = /(?:[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\+?\d[\d\s().-]{6,}\d))/i;

export function isSafeUtmValue(key, value) {
    if (!TRACKED_UTM_KEYS.includes(key) || typeof value !== 'string') return false;
    const maxLength = key === 'utm_campaign' || key === 'utm_content' ? 64 : 24;
    if (value.length === 0 || value.length > maxLength || PII_PATTERN.test(value)) return false;
    if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/i.test(value)) return false;
    if (key === 'utm_source') return UTM_SOURCES.has(value.toLowerCase());
    if (key === 'utm_medium') return UTM_MEDIUMS.has(value.toLowerCase());
    return true;
}

export function sanitizeUtm(searchParams) {
    const result = new URLSearchParams();
    for (const key of TRACKED_UTM_KEYS) {
        const values = searchParams.getAll(key);
        if (values.length === 1 && isSafeUtmValue(key, values[0])) result.set(key, values[0].toLowerCase());
    }
    return result;
}

export function sanitizePageUrl(input, siteOrigin = ANALYTICS_ORIGIN) {
    const url = new URL(input, siteOrigin);
    if (url.origin !== siteOrigin || !/^\/[a-zA-Z0-9/_-]*$/.test(url.pathname) || SENSITIVE_PATH_PATTERN.test(url.pathname)) {
        return new URL('/', siteOrigin).toString();
    }
    const clean = new URL(url.pathname, siteOrigin);
    clean.search = sanitizeUtm(url.searchParams).toString();
    return clean.toString();
}

export function sanitizeReferrer(input, siteOrigin = ANALYTICS_ORIGIN) {
    if (!input) return '';
    try {
        const url = new URL(input);
        if (url.origin !== siteOrigin || !/^\/[a-zA-Z0-9/_-]*$/.test(url.pathname) || SENSITIVE_PATH_PATTERN.test(url.pathname)) return '';
        return new URL(url.pathname, siteOrigin).toString();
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
