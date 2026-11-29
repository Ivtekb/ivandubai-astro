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
        innerHeight: 800
    };
    const document = {
        readyState: 'complete',
        documentElement: { dataset: {} },
        location: url,
        head: { appendChild(script) { scripts.push(script); } },
        getElementById(id) { return id === 'privacy-consent' ? banner : null; },
        createElement(tag) { return { tagName: tag.toUpperCase(), async: false, src: '', onload: null }; },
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
    return { window, document, banner, scripts, storage, localStorage, sessionStorage, url };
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

test('grant loads only the three approved tags and sends one manual view per Astro route event', async () => {
    const browser = makeBrowser({ href: 'https://www.ivandubai.xyz/contact/?success=true&utm_source=facebook&utm_medium=social&utm_campaign=post-28-ru&utm_content=fb_v1&email=synthetic%40example.com' });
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
    assert.equal(commands.filter(([type, name]) => type === 'event' && name === 'page_view').length, 1);
    assert.equal(commands.filter(([type, name]) => type === 'event' && name === 'form_submit_success').length, 1);
    assert.ok(commands.some(([type, name, config]) => type === 'config' && name === 'G-7WB71D3YCJ' && config.send_page_view === false));
    assert.ok(commands.some(([type, action, consent]) => type === 'consent' && action === 'default' && consent.ad_storage === 'denied'));
    const serialized = JSON.stringify(commands);
    assert.doesNotMatch(serialized, /synthetic@example\.com|success=true/);
    assert.match(serialized, /utm_campaign/);
    assert.match(serialized, /fb_v1/);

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

    browser.url.pathname = '/en/contact/';
    browser.document.dispatch('astro:page-load');
    browser.url.pathname = '/contact/'; // synthetic Back navigation
    browser.document.dispatch('astro:page-load');
    assert.equal(browser.window.dataLayer.map((args) => [...args]).filter(([type, name]) => type === 'event' && name === 'page_view').length, 3);
    assert.equal(metricoolRequests.length, 3);
    assert.ok(metricoolRequests.every(({ url }) => !url.includes('synthetic@example.com') && !url.includes('success=true')));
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
    assert.equal(browser.window.dataLayer.filter((args) => args[0] === 'event' && args[1] === 'page_view').length, 1);

    const nextPage = makeBrowser({ choice: 'denied' });
    await loadManager();
    assert.equal(nextPage.scripts.length, 0);
    assert.equal(nextPage.banner.hidden, true);
});
