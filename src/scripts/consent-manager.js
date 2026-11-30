import {
    analyticsCookieNames,
    consentExpiry,
    emitMetricoolPageView,
    sanitizePageUrl,
    sanitizeReferrer,
    sanitizeUtm
} from './analytics-privacy.js';

const STORAGE_KEY = 'ivandubai-analytics-consent-v1';
const CONSENT_ID = 'privacy-consent';
const GA_ID = 'G-7WB71D3YCJ';
const YM_ID = 103737764;
const METRICOOL_HASH = 'c64ca76e249d44977e8a69858f297d6b';
const IS_PUBLIC_HOST = ['ivandubai.xyz', 'www.ivandubai.xyz'].includes(window.location.hostname);

const state = window.__ivandubaiAnalytics || (window.__ivandubaiAnalytics = {
    active: false,
    currentChoice: null,
    gaLoaded: false,
    ymLoaded: false,
    metricoolLoading: false,
    metricoolLoaded: false,
    metricoolFailed: false,
    metricoolPendingViews: [],
    initialPageLoadEcho: true,
    initialPath: window.location.pathname,
    currentPageUrl: sanitizePageUrl(window.location.href, window.location.origin),
    currentPageReferrer: sanitizeReferrer(document.referrer, window.location.origin),
    engagementStartedAt: Date.now(),
    engagementTimers: [],
    scrollGoals: new Set()
});

function getConsent() {
    try {
        const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
        if (!value || !['granted', 'denied'].includes(value.choice) || value.expiresAt <= Date.now()) {
            localStorage.removeItem(STORAGE_KEY);
            return null;
        }
        return value;
    } catch {
        return null;
    }
}

function saveConsent(choice) {
    state.currentChoice = choice;
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ choice, expiresAt: consentExpiry() }));
    } catch {
        // Analytics still follows the in-memory choice when browser storage is unavailable.
    }
}

function safePageContext(referrerInput = state.currentPageReferrer ?? document.referrer) {
    const siteOrigin = window.location.origin;
    const pageUrl = sanitizePageUrl(window.location.href, siteOrigin);
    if (!pageUrl) return null;
    const current = new URL(pageUrl);
    const referrer = sanitizeReferrer(referrerInput, siteOrigin);
    const utm = Object.fromEntries(sanitizeUtm(current.searchParams).entries());
    return {
        pageUrl,
        pagePath: current.pathname,
        referrer,
        language: /^\/en(?:\/|$)/.test(current.pathname) ? 'en' : 'ru',
        utm
    };
}

function loadGoogleTag() {
    if (state.gaLoaded || !state.active || !IS_PUBLIC_HOST) return;
    const context = safePageContext();
    if (!context) return;

    if (window.location.href !== context.pageUrl) {
        window.history.replaceState(window.history.state, '', context.pageUrl);
    }
    try {
        Object.defineProperty(document, 'referrer', {
            configurable: true,
            value: context.referrer
        });
    } catch {
        // Keep the tag gated if the browser cannot expose the sanitized referrer.
        return;
    }
    state.gaLoaded = true;

    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function gtag() { window.dataLayer.push(arguments); };
    const gtag = window.gtag;
    gtag('consent', 'default', {
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied'
    });
    gtag('consent', 'update', {
        analytics_storage: 'granted',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied'
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
    gtag('js', new Date());
    gtag('set', {
        page_location: context.pageUrl,
        page_referrer: context.referrer,
        page_path: context.pagePath,
        allow_google_signals: false,
        allow_ad_personalization_signals: false
    });
    const config = {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        page_path: context.pagePath
    };
    config.page_location = context.pageUrl;
    config.page_referrer = context.referrer;
    gtag('config', GA_ID, config);
    document.head.appendChild(script);
}

function loadYandex() {
    if (state.ymLoaded || !state.active || !IS_PUBLIC_HOST) return;
    state.ymLoaded = true;
    window.ym = window.ym || function ym() { (window.ym.a = window.ym.a || []).push(arguments); };
    window.ym.l = Date.now();
    window.ym(YM_ID, 'init', {
        defer: true,
        webvisor: false,
        clickmap: false,
        trackLinks: false,
        accurateTrackBounce: false
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://mc.yandex.ru/metrika/tag.js?id=${YM_ID}`;
    document.head.appendChild(script);
}

function loadMetricool() {
    if (state.metricoolLoaded || state.metricoolFailed || state.metricoolLoading || !state.active || !IS_PUBLIC_HOST) return;
    state.metricoolLoading = true;
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://tracker.metricool.com/resources/be.js';
    script.onload = () => {
        state.metricoolLoading = false;
        state.metricoolLoaded = true;
        const pending = state.metricoolPendingViews.splice(0);
        for (const context of pending) {
            if (!state.active) break;
            emitMetricoolPageView(window, document, window.beTracker?.t, METRICOOL_HASH, context.pageUrl, context.referrer);
        }
    };
    script.onerror = () => {
        state.metricoolLoading = false;
        state.metricoolFailed = true;
        state.metricoolPendingViews.length = 0;
    };
    document.head.appendChild(script);
}

function trackMetricoolPage() {
    if (!state.active) return;
    const context = safePageContext();
    if (!context || state.metricoolFailed) return;
    if (typeof window.beTracker?.t === 'function') {
        emitMetricoolPageView(window, document, window.beTracker.t, METRICOOL_HASH, context.pageUrl, context.referrer);
        return;
    }
    state.metricoolPendingViews.push(context);
    loadMetricool();
}

function sendLegacyYandexGoal(name, parameters = {}) {
    if (typeof window.ym === 'function') window.ym(YM_ID, 'reachGoal', name, parameters);
}

function startEngagementTracking(context) {
    for (const timer of state.engagementTimers) clearTimeout(timer);
    state.engagementTimers = [];
    state.engagementStartedAt = Date.now();
    state.scrollGoals = new Set();
    if (!context || !state.active) return;
    for (const seconds of [10, 30, 60, 120, 300]) {
        const timer = setTimeout(() => {
            if (!state.active || state.currentPageUrl !== context.pageUrl) return;
            sendLegacyYandexGoal(`time_on_page_${seconds}s_${context.language}`, { time_seconds: seconds });
        }, seconds * 1000);
        timer?.unref?.();
        state.engagementTimers.push(timer);
    }
}

function sendPageView(referrerInput = state.currentPageReferrer ?? document.referrer, { sendGoogle = true } = {}) {
    if (!state.active) return;
    const context = safePageContext(referrerInput);
    if (!context) return false;
    if (sendGoogle && typeof window.gtag === 'function') {
        window.gtag('set', {
            page_location: context.pageUrl,
            page_referrer: context.referrer
        });
        window.gtag('event', 'page_view', {
            page_location: context.pageUrl,
            page_referrer: context.referrer,
            page_path: context.pagePath,
            language: context.language,
            ...context.utm
        });
    }
    if (typeof window.ym === 'function') {
        window.ym(YM_ID, 'hit', context.pageUrl, { referer: context.referrer });
    }
    trackMetricoolPage();
    state.currentPageUrl = context.pageUrl;
    startEngagementTracking(context);
    return true;
}

function sendSafeEvent(name, details = {}, legacyGoal = null) {
    if (!state.active) return;
    const context = safePageContext();
    if (!context) return;
    const event = {
        language: context.language,
        page_path: context.pagePath,
        ...context.utm,
        ...details
    };
    if (typeof window.gtag === 'function') window.gtag('event', name, event);
    if (typeof window.ym === 'function') window.ym(YM_ID, 'reachGoal', name, event);
    if (legacyGoal && legacyGoal !== name) sendLegacyYandexGoal(legacyGoal, { language: context.language });
}

function startAnalytics() {
    state.active = true;
    state.currentChoice = 'granted';
    if (!IS_PUBLIC_HOST) return;
    const contactSuccess = new URLSearchParams(window.location.search).get('success') === 'true';
    loadGoogleTag();
    loadYandex();
    loadMetricool();
    sendPageView(state.currentPageReferrer ?? document.referrer, { sendGoogle: false });
    trackSuccessfulContactRedirect(contactSuccess);
}

function clearAnalyticsCookies() {
    const names = analyticsCookieNames(document.cookie);
    const domains = ['', 'ivandubai.xyz', '.ivandubai.xyz', 'www.ivandubai.xyz', '.www.ivandubai.xyz'];
    for (const name of names) {
        for (const domain of domains) {
            document.cookie = `${name}=; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain ? `; domain=${domain}` : ''}; SameSite=Lax`;
        }
    }
    try {
        for (const key of Object.keys(localStorage)) {
            if (/^(?:_ga|_ym|yandex)/i.test(key)) localStorage.removeItem(key);
        }
    } catch {
        // Storage may be disabled by the browser.
    }
}

function refuseAnalytics({ revoke = false } = {}) {
    state.active = false;
    saveConsent('denied');
    clearAnalyticsCookies();
    const banner = document.getElementById(CONSENT_ID);
    if (banner) banner.classList.add('hidden');
    if (revoke) window.location.reload();
}

function trackSuccessfulContactRedirect(success = new URLSearchParams(window.location.search).get('success') === 'true') {
    const path = window.location.pathname.replace(/\/+$/, '') || '/';
    if (!['/contact', '/en/contact'].includes(path)) return;
    if (!success) return;
    const key = `ivandubai-contact-success:${path}`;
    try {
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, '1');
    } catch {
        // The navigation itself remains the success signal if session storage is unavailable.
    }
    sendSafeEvent('form_submit_success', { form_type: 'contact' });
}

function handlePageLoad() {
    const nextPageUrl = sanitizePageUrl(window.location.href, window.location.origin);
    if (state.initialPageLoadEcho && window.location.pathname === state.initialPath) {
        state.initialPageLoadEcho = false;
        if (state.currentChoice === null) showConsent();
        return;
    }
    state.initialPageLoadEcho = false;
    state.currentPageReferrer = state.currentPageUrl || sanitizeReferrer(document.referrer, window.location.origin);
    state.currentPageUrl = nextPageUrl;
    const contactSuccess = new URLSearchParams(window.location.search).get('success') === 'true';
    if (state.currentChoice === null) showConsent();
    if (!state.active) return;
    loadGoogleTag();
    sendPageView(state.currentPageReferrer);
    trackSuccessfulContactRedirect(contactSuccess);
}

function showConsent() {
    const banner = document.getElementById(CONSENT_ID);
    if (banner) banner.classList.remove('hidden');
}

function init() {
    if (document.documentElement.dataset.consentManagerReady === 'true') return;
    document.documentElement.dataset.consentManagerReady = 'true';
    document.addEventListener('astro:page-load', handlePageLoad);
    document.addEventListener('click', (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const choice = target?.closest('[data-consent-choice]')?.getAttribute('data-consent-choice');
        if (choice === 'granted') {
            if (state.active) {
                document.getElementById(CONSENT_ID)?.classList.add('hidden');
                return;
            }
            saveConsent('granted');
            document.getElementById(CONSENT_ID)?.classList.add('hidden');
            startAnalytics();
            return;
        }
        if (choice === 'denied') {
            refuseAnalytics({ revoke: state.currentChoice === 'granted' });
            return;
        }
        if (target?.closest('[data-open-consent-settings]')) showConsent();

        const anchor = target?.closest('a[href]');
        if (!anchor || !state.active) return;
        const href = anchor.getAttribute('href') || '';
        const url = (() => { try { return new URL(href, window.location.origin); } catch { return null; } })();
        if (!url) return;
        const channel = url.protocol === 'mailto:' ? 'email'
            : url.protocol === 'tel:' ? 'phone'
            : url.hostname === 'wa.me' || url.hostname.endsWith('whatsapp.com') ? 'whatsapp'
            : url.hostname === 't.me' || url.hostname.endsWith('telegram.me') ? 'telegram'
            : null;
        if (channel) {
            const language = /^\/en(?:\/|$)/.test(window.location.pathname) ? 'en' : 'ru';
            const legacyGoal = ['email', 'telegram', 'whatsapp'].includes(channel) ? `${channel}_contact_${language}` : null;
            sendSafeEvent('contact_channel_click', { channel }, legacyGoal);
            return;
        }
        const path = url.pathname.replace(/\/+$/, '') || '/';
        const currentLanguage = /^\/en(?:\/|$)/.test(window.location.pathname) ? 'en' : 'ru';
        if (url.origin !== window.location.origin && ['http:', 'https:'].includes(url.protocol)) {
            sendSafeEvent('external_link_click', { link_category: 'external' }, `external_link_${currentLanguage}`);
            return;
        }
        if (url.origin === window.location.origin) {
            const destinationLanguage = /^\/en(?:\/|$)/.test(path) ? 'en' : 'ru';
            if (currentLanguage !== destinationLanguage) {
                sendSafeEvent('language_switch', { from_language: currentLanguage, to_language: destinationLanguage });
                return;
            }
            const segments = path.split('/').filter(Boolean);
            const category = segments[currentLanguage === 'en' ? 1 : 0];
            if (category === 'projects' || category === 'cases') {
                const type = category === 'projects' ? 'project' : 'case';
                sendSafeEvent('content_link_click', { content_type: type }, `${type}_view_${currentLanguage}`);
                return;
            }
        }
        if (url.origin === window.location.origin && (
            ['/contact', '/en/contact', '/selection', '/en/selection'].includes(path)
            || (path === '/' || path === '/en') && ['#contact', '#projects'].includes(url.hash)
        )) {
            const destination = path.includes('selection') ? 'selection'
                : url.hash === '#projects' ? 'projects' : 'contact';
            sendSafeEvent('cta_click', { destination });
        }
    });
    document.addEventListener('submit', (event) => {
        const form = event.target;
        if (!(form instanceof HTMLFormElement) || !state.active) return;
        if (!form.action.startsWith('https://formspree.io/')) return;
        const path = window.location.pathname;
        sendSafeEvent('form_submit_attempt', {
            form_type: path.includes('/selection') ? 'selection' : 'contact'
        });
    }, true);
    window.addEventListener('scroll', () => {
        if (!state.active) return;
        const available = document.documentElement.scrollHeight - window.innerHeight;
        if (available <= 0) return;
        const depth = Math.min(100, Math.floor((window.scrollY / available) * 4) * 25);
        for (const percent of [25, 50, 75, 100]) {
            if (depth < percent || state.scrollGoals.has(percent)) continue;
            state.scrollGoals.add(percent);
            const language = /^\/en(?:\/|$)/.test(window.location.pathname) ? 'en' : 'ru';
            sendLegacyYandexGoal(`scroll_depth_${percent}_${language}`, { scroll_percent: percent });
        }
    }, { passive: true });
    window.addEventListener('pagehide', () => {
        if (!state.active) return;
        const timeSpent = Math.round((Date.now() - state.engagementStartedAt) / 1000);
        if (timeSpent <= 5) return;
        const language = /^\/en(?:\/|$)/.test(window.location.pathname) ? 'en' : 'ru';
        sendLegacyYandexGoal(`page_exit_${language}`, { time_spent: timeSpent });
    });

    const consent = getConsent();
    state.currentChoice = consent?.choice || null;
    if (consent?.choice === 'granted') startAnalytics();
    else {
        state.active = false;
        clearAnalyticsCookies();
        if (!consent) showConsent();
    }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
