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
    metricoolPendingViews: [],
    initialPageLoadEcho: true,
    initialPath: window.location.pathname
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

function safePageContext() {
    const siteOrigin = window.location.origin;
    const pageUrl = sanitizePageUrl(window.location.href, siteOrigin);
    const current = new URL(pageUrl);
    const referrer = sanitizeReferrer(document.referrer, siteOrigin);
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
    document.head.appendChild(script);
    const context = safePageContext();
    gtag('js', new Date());
    gtag('config', GA_ID, {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        page_location: context.pageUrl,
        page_referrer: context.referrer
    });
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
    if (state.metricoolLoaded || state.metricoolLoading || !state.active || !IS_PUBLIC_HOST) return;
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
    document.head.appendChild(script);
}

function trackMetricoolPage() {
    if (!state.active) return;
    const context = safePageContext();
    if (typeof window.beTracker?.t === 'function') {
        emitMetricoolPageView(window, document, window.beTracker.t, METRICOOL_HASH, context.pageUrl, context.referrer);
        return;
    }
    state.metricoolPendingViews.push(context);
    loadMetricool();
}

function sendPageView() {
    if (!state.active) return;
    const context = safePageContext();
    if (typeof window.gtag === 'function') {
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
}

function sendSafeEvent(name, details = {}) {
    if (!state.active) return;
    const context = safePageContext();
    const event = {
        language: context.language,
        page_path: context.pagePath,
        ...context.utm,
        ...details
    };
    if (typeof window.gtag === 'function') window.gtag('event', name, event);
    if (typeof window.ym === 'function') window.ym(YM_ID, 'reachGoal', name, event);
}

function startAnalytics() {
    state.active = true;
    state.currentChoice = 'granted';
    if (!IS_PUBLIC_HOST) return;
    loadGoogleTag();
    loadYandex();
    loadMetricool();
    sendPageView();
    trackSuccessfulContactRedirect();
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

function trackSuccessfulContactRedirect() {
    const path = window.location.pathname.replace(/\/+$/, '') || '/';
    if (!['/contact', '/en/contact'].includes(path)) return;
    if (new URLSearchParams(window.location.search).get('success') !== 'true') return;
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
    if (state.initialPageLoadEcho && window.location.pathname === state.initialPath) {
        state.initialPageLoadEcho = false;
        return;
    }
    state.initialPageLoadEcho = false;
    sendPageView();
    trackSuccessfulContactRedirect();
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
            sendSafeEvent('contact_channel_click', { channel });
            return;
        }
        const path = url.pathname.replace(/\/+$/, '') || '/';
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
