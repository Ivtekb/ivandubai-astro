import test from 'node:test';
import assert from 'node:assert/strict';

class FakeElement {
    constructor(matches = {}) { this.matches = matches; }
    closest(selector) { return this.matches[selector] || null; }
}

class FakeForm extends FakeElement {}

function makeBrowser({ choice = null, href = 'https://www.ivandubai.xyz/contact/', referrer = '' } = {}) {
    const url = new URL(href);
    const scripts = [];
    const listeners = new Map();
    const windowListeners = new Map();
    const storage = new Map();
    if (choice) storage.set('ivandubai-analytics-consent-v1', JSON.stringify({ choice, expiresAt: Date.now() + 60_000 }));
    const makeStorage = (map) => ({
        getItem(key) { return map.get(key) ?? null; },
        setItem(key, value) { map.set(key, String(value)); },
        removeItem(key) { map.delete(key); },
        key(index) { return [...map.keys()][index] ?? null; },
        get length() { return map.size; },
        [Symbol.iterator]() { return map[Symbol.iterator](); }
    });
    const localStorage = makeStorage(storage);
    const sessionStorage = makeStorage(new Map());
    const banner = {
        hidden: true,
        classList: {
            add(name) { if (name === 'hidden') banner.hidden = true; },
            remove(name) { if (name === 'hidden') banner.hidden = false; }
        }
    };
    const location = {
        get href() { return url.href; },
        get origin() { return url.origin; },
        get hostname() { return url.hostname; },
        get pathname() { return url.pathname; },
        get search() { return url.search; },
        get hash() { return url.hash; },
        reloadCount: 0,
        reload() { this.reloadCount++; }
    };
    const window = {
        location,
        history: {
            state: null,
            replaceState(_state, _title, next) { url.href = new URL(next, url).href; }
        },
        __ivandubaiAnalytics: undefined,
        innerWidth: 1280,
        innerHeight: 800,
        scrollY: 0,
        addEventListener(type, callback) { windowListeners.set(type, [...(windowListeners.get(type) || []), callback]); },
        dispatch(type, event = {}) { for (const listener of windowListeners.get(type) || []) listener(event); }
    };
    const document = {
        readyState: 'complete',
        documentElement: { dataset: {}, scrollHeight: 2800 },
        location: url,
        head: { appendChild(script) { scripts.push(script); } },
        getElementById(id) { return id === 'privacy-consent' ? banner : null; },
        createElement(tag) { return { tagName: tag.toUpperCase(), async: false, src: '', onload: null, onerror: null }; },
        addEventListener(type, callback) { listeners.set(type, [...(listeners.get(type) || []), callback]); },
        dispatch(type, event = {}) { for (const listener of listeners.get(type) || []) listener(event); },
        referrer,
        cookie: '_ga=synthetic; _ym_uid=synthetic'
    };
    globalThis.window = window;
    globalThis.document = document;
    globalThis.localStorage = localStorage;
    globalThis.sessionStorage = sessionStorage;
    globalThis.Element = FakeElement;
    globalThis.HTMLFormElement = FakeForm;
    return { window, document, banner, scripts, storage, localStorage, sessionStorage, url, windowListeners };
}

async function loadManager() {
    return import(`../src/scripts/consent-manager.js?case=${Math.random()}`);
}

function clickChoice(browser, choice) {
    const target = new FakeElement({
        '[data-consent-choice]': { getAttribute: () => choice }
    });
    browser.document.dispatch('click', { target });
}

test('no selection sends no analytics request; explicit rejection remains off after navigation', async () => {
    const browser = makeBrowser();
    await loadManager();
    assert.equal(browser.scripts.length, 0);
    assert.equal(browser.banner.hidden, false);
    clickChoice(browser, 'denied');
    assert.equal(browser.scripts.length, 0);
    assert.equal(browser.banner.hidden, true);
    browser.document.dispatch('astro:page-load');
    assert.equal(browser.scripts.length, 0);
    assert.equal(JSON.parse(browser.localStorage.getItem('ivandubai-analytics-consent-v1')).choice, 'denied');
});

test('R2: consent banner reappears after Astro swaps in fresh hidden markup without a saved choice', async () => {
    const browser = makeBrowser();
    await loadManager();
    browser.banner.hidden = true;
    browser.document.dispatch('astro:page-load');
    assert.equal(browser.banner.hidden, false);
    browser.banner.hidden = true;
    browser.url.pathname = '/en/contact/';
    browser.document.dispatch('astro:page-load');
    assert.equal(browser.banner.hidden, false);
    assert.equal(browser.scripts.length, 0);
});

test('grant keeps the initial Google pageview automatic and emits one manual view per Astro route event', async () => {
    const browser = makeBrowser({ href: 'https://www.ivandubai.xyz/contact/?success=true&utm_source=facebook&utm_medium=social&utm_campaign=post-28-ru&utm_content=fb_v1&email=synthetic%40example.com', referrer: 'https://chatgpt.com/share/private?prompt=email%40example.com#secret' });
    await loadManager();
    assert.equal(browser.scripts.length, 0);
    clickChoice(browser, 'granted');
    assert.deepEqual(browser.scripts.map(({ src }) => src), [
        'https://www.googletagmanager.com/gtag/js?id=G-7WB71D3YCJ',
        'https://mc.yandex.ru/metrika/tag.js?id=103737764',
        'https://tracker.metricool.com/resources/be.js'
    ]);
    const queue = browser.window.dataLayer;
    const commands = queue.map((args) => [...args]);
    const initialViews = commands.filter(([type, name]) => type === 'event' && name === 'page_view');
    assert.equal(initialViews.length, 0);
    const initialGaConfigs = commands.filter(([type, name]) => type === 'config' && name === 'G-7WB71D3YCJ').map(([, , config]) => config);
    assert.equal(initialGaConfigs.length, 1);
    assert.ok(initialGaConfigs.every((config) => config.send_page_view === false && config.allow_google_signals === false && config.allow_ad_personalization_signals === false));
    assert.ok(initialGaConfigs.every((config) => !/synthetic@example\.com|success=true|token=/.test(JSON.stringify(config))));
    assert.equal(initialGaConfigs.at(-1).page_location, 'https://www.ivandubai.xyz/contact/?utm_source=facebook&utm_medium=social&utm_campaign=post-28-ru&utm_content=fb_v1');
    assert.equal(initialGaConfigs.at(-1).page_path, '/contact/');
    assert.equal(initialGaConfigs.at(-1).page_referrer, 'https://chatgpt.com/');
    assert.equal(browser.document.location.href, initialGaConfigs.at(-1).page_location);
    assert.equal(browser.document.referrer, 'https://chatgpt.com/');
    assert.equal(commands.filter(([type, name]) => type === 'event' && name === 'form_submit_success').length, 1);
    assert.ok(commands.some(([type, name, config]) => type === 'config' && name === 'G-7WB71D3YCJ' && config.send_page_view === false));
    assert.ok(commands.some(([type, action, consent]) => type === 'consent' && action === 'default' && consent.ad_storage === 'denied'));
    const serialized = JSON.stringify(commands);
    assert.doesNotMatch(serialized, /synthetic@example\.com|success=true/);
    assert.match(serialized, /utm_campaign/);
    assert.match(serialized, /fb_v1/);
    assert.match(serialized, /https:\/\/chatgpt\.com\//);
    assert.doesNotMatch(serialized, /chatgpt\.com\/share|prompt=|#secret/);

    browser.document.dispatch('click', { target: new FakeElement({ '[data-open-consent-settings]': {} }) });
    clickChoice(browser, 'granted');
    assert.equal(browser.window.dataLayer.filter((args) => args[0] === 'event' && args[1] === 'page_view').length, 0);

    const metricoolRequests = [];
    browser.window.beTracker = { t: () => metricoolRequests.push({ url: browser.document.location.href, referrer: browser.document.referrer }) };
    browser.scripts[2].onload();
    assert.equal(metricoolRequests.length, 1);
    assert.equal(metricoolRequests[0].url, 'https://www.ivandubai.xyz/contact/?utm_source=facebook&utm_medium=social&utm_campaign=post-28-ru&utm_content=fb_v1');
    assert.equal(metricoolRequests[0].url.includes('email='), false);
    assert.equal(metricoolRequests[0].url.includes('success=true'), false);

    const mailto = new FakeElement({ 'a[href]': { getAttribute: () => 'mailto:synthetic@example.com' } });
    browser.document.dispatch('click', { target: mailto });
    const form = new FakeForm();
    form.action = 'https://formspree.io/f/synthetic-form-id';
    let prevented = false;
    browser.document.dispatch('submit', { target: form, preventDefault() { prevented = true; } });
    assert.equal(prevented, false);
    const eventPayloads = browser.window.dataLayer.map((args) => [...args]).filter(([type]) => type === 'event');
    assert.ok(eventPayloads.some(([, name, params]) => name === 'contact_channel_click' && params.channel === 'email'));
    assert.ok(eventPayloads.some(([, name, params]) => name === 'form_submit_attempt' && params.form_type === 'contact'));
    assert.doesNotMatch(JSON.stringify(eventPayloads), /synthetic@example\.com|synthetic-form-id/);
    const yandexGoals = browser.window.ym.a.map((args) => [...args]).filter(([, method]) => method === 'reachGoal');
    assert.ok(yandexGoals.some(([, , goal]) => goal === 'email_contact_ru'));
    assert.doesNotMatch(JSON.stringify(yandexGoals), /synthetic@example\.com/);

    browser.url.pathname = '/en/contact/';
    browser.url.search = '';
    browser.document.dispatch('astro:page-load');
    const pageViewsAfterClientRouter = browser.window.dataLayer.map((args) => [...args]).filter(([type, name]) => type === 'event' && name === 'page_view');
    assert.equal(pageViewsAfterClientRouter.length, 1);
    const firstSpaView = pageViewsAfterClientRouter[0];
    assert.equal(firstSpaView[2].page_location, 'https://www.ivandubai.xyz/en/contact/');
    assert.equal(firstSpaView[2].page_path, '/en/contact/');
    const afterSpaContext = browser.window.dataLayer.map((args) => [...args]).filter(([type]) => type === 'set').map(([, context]) => context).at(-1);
    assert.equal(afterSpaContext.page_location, firstSpaView[2].page_location);
    assert.equal(afterSpaContext.page_referrer, firstSpaView[2].page_referrer);
    assert.equal(firstSpaView[2].page_referrer, 'https://www.ivandubai.xyz/contact/?utm_source=facebook&utm_medium=social&utm_campaign=post-28-ru&utm_content=fb_v1');
    browser.url.pathname = '/contact/'; // synthetic Back navigation
    browser.url.search = '';
    browser.document.dispatch('astro:page-load');
    assert.equal(browser.window.dataLayer.map((args) => [...args]).filter(([type, name]) => type === 'event' && name === 'page_view').length, 2);
    const backView = browser.window.dataLayer.map((args) => [...args]).filter(([type, name]) => type === 'event' && name === 'page_view')[1];
    assert.equal(backView[2].page_location, 'https://www.ivandubai.xyz/contact/');
    assert.equal(backView[2].page_path, '/contact/');
    const afterBackContext = browser.window.dataLayer.map((args) => [...args]).filter(([type]) => type === 'set').map(([, context]) => context).at(-1);
    assert.equal(afterBackContext.page_location, backView[2].page_location);
    assert.equal(afterBackContext.page_referrer, backView[2].page_referrer);
    assert.equal(backView[2].page_referrer, 'https://www.ivandubai.xyz/en/contact/');
    assert.equal(metricoolRequests.length, 3);
    assert.ok(metricoolRequests.every(({ url }) => !url.includes('synthetic@example.com') && !url.includes('success=true')));
    const yandexHits = browser.window.ym.a.map((args) => [...args]).filter(([, method]) => method === 'hit');
    assert.equal(yandexHits[1][3].referer, firstSpaView[2].page_referrer);
    assert.equal(metricoolRequests[1].referrer, firstSpaView[2].page_referrer);

    browser.url.pathname = '/en/contact/'; // synthetic Forward navigation
    browser.document.dispatch('astro:page-load');
    const forwardViews = browser.window.dataLayer.filter((args) => args[0] === 'event' && args[1] === 'page_view');
    assert.equal(forwardViews.length, 3);
    assert.equal(forwardViews[2][2].page_location, 'https://www.ivandubai.xyz/en/contact/');
    assert.equal(forwardViews[2][2].page_path, '/en/contact/');
    assert.equal(forwardViews[2][2].page_referrer, 'https://www.ivandubai.xyz/contact/');
    assert.equal(metricoolRequests.length, 4);
});

test('D2: GA4 waits for a safe page context and loads on the next safe Astro route', async () => {
    const browser = makeBrowser({ choice: 'granted', href: 'https://www.ivandubai.xyz/person%40example.com' });
    await loadManager();

    assert.equal(browser.scripts.some(({ src }) => src.includes('googletagmanager.com')), false);
    assert.equal(browser.window.dataLayer, undefined);
    browser.document.dispatch('astro:page-load'); // initial load echo on the unsafe route
    assert.equal(browser.scripts.some(({ src }) => src.includes('googletagmanager.com')), false);

    browser.url.pathname = '/contact/';
    browser.document.dispatch('astro:page-load');

    const googleScripts = browser.scripts.filter(({ src }) => src.includes('googletagmanager.com'));
    assert.equal(googleScripts.length, 1);
    const commands = browser.window.dataLayer.map((args) => [...args]);
    const pageViews = commands.filter(([type, name]) => type === 'event' && name === 'page_view');
    assert.equal(pageViews.length, 1);
    assert.equal(pageViews[0][2].page_location, 'https://www.ivandubai.xyz/contact/');
    assert.equal(pageViews[0][2].page_path, '/contact/');

    browser.url.pathname = '/person%40example.com'; // unsafe synthetic Back destination
    browser.document.dispatch('astro:page-load');
    assert.equal(browser.window.dataLayer.filter((args) => args[0] === 'event' && args[1] === 'page_view').length, 1);
    browser.url.pathname = '/contact/'; // safe Back/Forward restoration
    browser.document.dispatch('astro:page-load');
    const safeViews = browser.window.dataLayer.filter((args) => args[0] === 'event' && args[1] === 'page_view');
    assert.equal(safeViews.length, 2);
    assert.equal(safeViews[1][2].page_location, 'https://www.ivandubai.xyz/contact/');
    assert.equal(safeViews[1][2].page_path, '/contact/');
    assert.doesNotMatch(JSON.stringify(browser.window.dataLayer), /person%40example|person@example/);
});

test('N5: safe legacy Yandex goals remain available without forwarding clicked URLs or labels', async () => {
    const browser = makeBrowser({ choice: 'granted' });
    await loadManager();
    const link = (href) => new FakeElement({ 'a[href]': { getAttribute: () => href } });
    for (const href of ['/en/blog/example/', '/projects/example/', '/cases/example/', 'https://partner.example/path?email=private%40example.com']) {
        browser.document.dispatch('click', { target: link(href) });
    }
    const goals = browser.window.ym.a.map((args) => [...args]).filter(([, method]) => method === 'reachGoal').map(([, , name]) => name);
    assert.ok(goals.includes('language_switch'));
    assert.ok(goals.includes('project_view_ru'));
    assert.ok(goals.includes('case_view_ru'));
    assert.ok(goals.includes('external_link_ru'));
    assert.doesNotMatch(JSON.stringify(browser.window.ym.a), /partner\.example|private@example\.com|\/projects\/example|\/cases\/example/);
});

test('N3: Metricool load failure clears pending hits and prevents retry queues on later navigation', async () => {
    const browser = makeBrowser({ choice: 'granted' });
    await loadManager();
    assert.equal(browser.window.__ivandubaiAnalytics.metricoolPendingViews.length, 1);
    browser.scripts[2].onerror();
    assert.equal(browser.window.__ivandubaiAnalytics.metricoolFailed, true);
    assert.equal(browser.window.__ivandubaiAnalytics.metricoolPendingViews.length, 0);
    browser.url.pathname = '/en/contact/';
    browser.document.dispatch('astro:page-load');
    assert.equal(browser.scripts.length, 3);
    assert.equal(browser.window.__ivandubaiAnalytics.metricoolPendingViews.length, 0);
});

test('revocation stops events, clears accessible analytics cookies and reloads; stored refusal reloads without tags', async () => {
    const browser = makeBrowser({ choice: 'granted' });
    await loadManager();
    assert.equal(browser.scripts.length, 3);
    const settings = new FakeElement({ '[data-open-consent-settings]': {} });
    browser.document.dispatch('click', { target: settings });
    assert.equal(browser.banner.hidden, false);
    clickChoice(browser, 'denied');
    assert.equal(browser.window.__ivandubaiAnalytics.active, false);
    assert.equal(browser.window.location.reloadCount, 1);
    assert.equal(browser.localStorage.getItem('ivandubai-analytics-consent-v1') !== null, true);
    browser.document.dispatch('astro:page-load');
    assert.equal(browser.window.dataLayer.filter((args) => args[0] === 'event' && args[1] === 'page_view').length, 0);

    const nextPage = makeBrowser({ choice: 'denied' });
    await loadManager();
    assert.equal(nextPage.scripts.length, 0);
    assert.equal(nextPage.banner.hidden, true);
});
