const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');
const script = fs.readFileSync(require('node:path').join(__dirname, '..', 'karaoke-track-downloader.js'), 'utf8');

class Element {
    constructor() { this.children = []; this.style = {}; this.callbacks = {}; }
    append(...items) { this.children.push(...items); }
    setAttribute() {}
    addEventListener(name, callback) { this.callbacks[name] = callback; }
    querySelector() { return null; }
}

function setup({ path = '/custombackingtrack/all-time-low/umbrella.html', purchased = true, mode = 'browser', duplicate = false,
    expectedFolder = 'all-time-low - umbrella', remoteName, cartClass = false, cartHref = false, mixAction = 'editf',
    redirectedOrigin = 'https://www.karaoke-version.de', local = new Map(), session = new Map(),
    statusReply, basketReply, pitch = -2 } = {}) {
    const location = new URL(path, 'https://www.karaoke-version.de');
    const root = new Element();
    const names = ['Klick', 'Drums', 'Bass', 'E-Gitarre 1', 'E-Gitarre 2'];
    const rows = names.map((name, index) => ({
        dataset: { index: String(index) },
        querySelector: selector => selector === '.track__caption'
            ? { textContent: `  ${name} `, querySelector: () => null } : null,
    }));
    root.querySelectorAll = () => rows;
    root.querySelector = selector => {
        if (!purchased || !selector.includes('a.download')) return null;
        if (cartClass && selector.includes(':not(.addtocart)')) return null;
        if (cartHref && selector.includes(':not([href*="bkac=add"])')) return null;
        return {};
    };
    const calls = [];
    const transfers = [];
    const basketAttempts = new Map();
    const fileAttempts = new Map();
    let currentTrack;
    let inLock = false;
    let active = 0;
    let maxActive = 0;
    let configReads = 0;
    let failedTransfer = true;
    let failedMix = true;
    const mixer = {
        tracks: rows.map(element => ({ element })),
        parameters: { method: 'ajax', famid: 5, precount: 1 },
        pitch,
        uri: '',
        getMixCallback() {
            configReads++;
            Object.assign(this.parameters, { bkac: mixAction, s: 100, prodid: 200 });
            this.uri = '/my/begin_download.html?id=200&famid=5';
        },
    };
    const storage = map => ({ getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) });
    let clockOffset = 0;
    const env = {
        Date: class extends Date { static now() { return Date.now() + clockOffset; } },
        localStorage: storage(local), sessionStorage: storage(session),
        DOMParser: class {
            parseFromString(body) {
                return { querySelector: () => body.notice ? { textContent: body.notice } : null,
                    querySelectorAll: () => body.link ? [{ textContent: 'Die Datei manuell herunterladen', getAttribute: () => body.link }] : [] };
            }
        },
        URL, URLSearchParams, location, AbortSignal, clearTimeout,
        setTimeout(fn, ms) { return setTimeout(() => { clockOffset += ms; fn(); }, ms >= 180000 ? 100000 : 0); },
        unsafeWindow: { mixer },
        document: {
            querySelector: () => root,
            getElementById: id => root.children.find(el => el.id === id),
            createElement: () => new Element(),
        },
        navigator: { locks: { async request(name, callback) {
            assert.equal(name, 'kv-mix-generation');
            assert.equal(inLock, false);
            inLock = true;
            try { return await callback(); } finally { inLock = false; }
        } } },
        GM_info: { downloadMode: mode },
        async fetch(url, options) {
            const response = (status, headers = {}, finalUrl = url, body = {}) => ({
                ok: status < 300, status, headers: new Headers(headers), url: finalUrl.href, text: async () => body,
            });
            assert.ok(inLock);
            assert.equal(options.headers['X-Requested-With'], 'XMLHttpRequest');
            assert.equal(options.credentials, 'same-origin');
            assert.equal(options.mode, 'same-origin');
            calls.push(url);
            if (url.pathname === '/basket.php') {
                assert.equal(options.redirect, 'error');
                assert.equal(url.searchParams.get('precount'), '0');
                assert.equal(url.searchParams.get('pitch'), String(pitch));
                assert.equal(url.searchParams.get('pannings'), '1,0.2,0.3,0.4,0.5,0');
                currentTrack = Number(url.searchParams.get('trackslevels').split('.').filter(pair => pair.endsWith(',100'))[0].split(',')[0]);
                assert.equal(url.searchParams.get('trackslevels'), names.map((_, i) => `${i + 1},${i + 1 === currentTrack ? 100 : 0}`).join('.'));
                const count = (basketAttempts.get(currentTrack) || 0) + 1;
                basketAttempts.set(currentTrack, count);
                const alternate = basketReply?.(currentTrack, count);
                if (alternate) return response(alternate.status, alternate.headers);
                if (currentTrack === 1 && count === 1) return response(503);
                if (currentTrack === 4 && failedMix) return response(422);
                return response(200);
            }
            const alternate = statusReply?.(currentTrack, url);
            if (alternate) return response(alternate.status ?? 200, alternate.headers, url, alternate);
            if (currentTrack === 1 && url.pathname === '/my/begin_download.html') {
                return response(200, { 'x-mutli-building': '/my/waitfor_build_multi.php?id=200&famid=5' });
            }
            const fileTrack = duplicate && currentTrack === 2 ? 1 : currentTrack;
            const filename = remoteName || `${names[fileTrack - 1]}.mp3`;
            const file = `https://c2.recis.io/aa/signed/${fileTrack}/${encodeURIComponent(filename)}`;
            if (url.pathname === '/my/waitfor_build_multi.php') {
                if (options.redirect !== 'follow') throw new TypeError('302 Found');
                const finalUrl = new URL('/my/begin_download.html?id=200&famid=5&produced=1&method=ajax', redirectedOrigin);
                return response(200, { 'x-file-href': file }, finalUrl);
            }
            return response(200, { 'x-file-href': file });
        },
        GM_download(opts) {
            assert.equal(opts.saveAs, false);
            assert.equal(opts.conflictAction, 'uniquify');
            assert.equal(inLock, false);
            transfers.push(opts);
            const key = Number(new URL(opts.url).pathname.split('/').at(-2));
            const filename = remoteName ? '_Drums_Bass.mp3' : `${names[key - 1]}.mp3`;
            assert.equal(opts.name, `Karaoke-Version Downloads/${expectedFolder}/${filename}`);
            fileAttempts.set(key, (fileAttempts.get(key) || 0) + 1);
            active++;
            maxActive = Math.max(maxActive, active);
            const timer = setTimeout(() => {
                active--;
                if (key === 3 && failedTransfer) opts.onerror({ error: 'not_succeeded' });
                else opts.onload();
            }, 30);
            return { abort: () => clearTimeout(timer) };
        },
    };
    vm.runInNewContext(script, env);
    const panel = root.children[0];
    const [start, summary, details] = panel?.children || [];
    return { root, start, summary, details, mixer, calls, transfers, basketAttempts, fileAttempts,
        maxActive: () => maxActive, configReads: () => configReads,
        setMixAction(action) { mixAction = action; }, fixFailures() { failedTransfer = failedMix = false; } };
}

test('no start or requests on overview, artist, or unpurchased song pages', () => {
    for (const options of [
        { path: '/custombackingtrack/' },
        { path: '/custombackingtrack/artist/' },
        { path: '/custombackingtrack/karaoke.html' },
        { path: '/custombackingtrack/artist/song.html/extra' },
        { purchased: false },
    ]) {
        const run = setup(options);
        assert.equal(run.root.children.length, 0);
        assert.equal(run.calls.length, 0);
    }
});

test('the shop reuses the download class for its purchase button, which never offers a script download', () => {
    for (const flags of [{ cartClass: true }, { cartHref: true }, { cartClass: true, cartHref: true }]) {
        const run = setup(flags);
        assert.equal(run.root.children.length, 0);
        assert.equal(run.configReads(), 0);
        assert.equal(run.calls.length, 0);
    }
});

test('an ambiguous shop link requires a purchased mix configuration before mounting and before downloading', async () => {
    const unpurchased = setup({ mixAction: 'add' });
    assert.equal(unpurchased.root.children.length, 0);
    assert.equal(unpurchased.configReads(), 1);
    assert.equal(unpurchased.calls.length, 0);
    const previouslyPurchased = setup();
    previouslyPurchased.setMixAction('add');
    await previouslyPurchased.start.callbacks.click();
    assert.match(previouslyPurchased.summary.textContent, /gekauftes Playback/);
    assert.equal(previouslyPurchased.calls.length, 0);
});

test('Tampermonkey update checks and downloads target the same published GitHub source', () => {
    const published = 'https://raw.githubusercontent.com/daydy16/karaoke-version-auto-downloader/refs/heads/main/karaoke-track-downloader.js';
    assert.equal(script.match(/^\/\/ @updateURL\s+(.*)$/m)?.[1], published);
    assert.equal(script.match(/^\/\/ @downloadURL\s+(.*)$/m)?.[1], published);
});

test('no mix is rendered while browser download support is unavailable', async () => {
    const run = setup({ mode: 'native' });
    await run.start.callbacks.click();
    assert.match(run.summary.textContent, /Browser-API/);
    assert.equal(run.calls.length, 0);
});

test('recovers from a 503, polls, limits overlap, and retries only failed tracks', async () => {
    const run = setup();
    assert.equal(run.calls.length, 0);
    assert.equal(run.start.textContent, '5 Spuren herunterladen');
    const batch = run.start.callbacks.click();
    const redundantStart = run.start.callbacks.click();
    await Promise.all([batch, redundantStart]);
    assert.equal(run.summary.textContent, '3 von 5 gespeichert · 2 fehlgeschlagen');
    assert.equal(run.basketAttempts.get(1), 2);
    assert.equal(run.basketAttempts.get(4), 1);
    assert.ok(run.calls.some(url => url.pathname === '/my/waitfor_build_multi.php'));
    assert.ok(run.maxActive() > 1);
    assert.ok(run.maxActive() <= 2);
    assert.equal(run.mixer.uri, '');
    assert.equal(run.mixer.parameters.precount, 1);
    assert.equal(run.mixer.parameters.bkac, undefined);
    run.fixFailures();
    await run.start.callbacks.click();
    assert.equal(run.summary.textContent, '5 von 5 gespeichert');
    assert.equal(run.start.disabled, true);
    assert.deepEqual([...run.fileAttempts.entries()], [[1, 1], [2, 1], [3, 2], [5, 1], [4, 1]]);
});

test('does not accept MP3 links from a redirected status response on a different origin', async () => {
    const run = setup({ redirectedOrigin: 'https://example.test' });
    run.fixFailures();
    await run.start.callbacks.click();
    assert.equal(run.summary.textContent, '4 von 5 gespeichert · 1 fehlgeschlagen');
    assert.equal(run.fileAttempts.has(1), false);
});

test('supports downloading only selected missing tracks without changing mix dimensions', async () => {
    const run = setup();
    const [, list] = run.details.children;
    for (const [index, item] of list.children.entries()) {
        const checkbox = item.children[0].children[0];
        checkbox.checked = index === 4;
        checkbox.callbacks.change();
    }
    assert.equal(run.start.textContent, '1 Spur herunterladen');
    await run.start.callbacks.click();
    assert.deepEqual([...run.fileAttempts.keys()], [5]);
    assert.equal(run.summary.textContent, '1 von 5 gespeichert');
});

test('rejects a file URL that is reused for a different track', async () => {
    const run = setup({ duplicate: true });
    run.fixFailures();
    await run.start.callbacks.click();
    assert.equal(run.summary.textContent, '4 von 5 gespeichert · 1 fehlgeschlagen');
    assert.equal(run.fileAttempts.has(2), false);
    const [, list] = run.details.children;
    assert.match(list.children[1].children[1].textContent, /denselben Dateilink/);
});

test('different artists get different song folders and encoded separators stay within one segment', async () => {
    const run = setup({
        path: '/custombackingtrack/band%2Ftwo/umbrella.html',
        expectedFolder: 'band_two - umbrella',
        remoteName: '..Drums/Bass.mp3',
    });
    run.fixFailures();
    await run.start.callbacks.click();
    assert.equal(run.summary.textContent, '5 von 5 gespeichert');
    assert.equal(run.transfers[0].name.split('/').length, 3);
});

test('temporary empty status is rechecked without another basket edit; manual MP3 link is usable', async () => {
    let checks = 0;
    const run = setup({ statusReply(track) {
        if (track === 2) return ++checks === 1 ? {} : { link: 'https://c2.recis.io/aa/signed/2/Drums.mp3' };
    } });
    run.fixFailures();
    await run.start.callbacks.click();
    assert.equal(checks, 2);
    assert.equal(run.basketAttempts.get(2), 1);
    assert.equal(run.summary.textContent, '5 von 5 gespeichert');
});

test('a server pause stops all tabs and a reload retains only confirmed transfers for that pitch', async () => {
    const local = new Map(), session = new Map();
    const run = setup({ local, session, statusReply: track => track === 2 && { status: 429, headers: { 'Retry-After': '300' } } });
    run.fixFailures();
    const before = Date.now();
    await run.start.callbacks.click();
    assert.match(run.summary.textContent, /1 von 5 gespeichert .*Pausiert.*429/);
    assert.ok(JSON.parse([...local.values()][0]).until >= before + 300000);
    assert.deepEqual([...run.basketAttempts.keys()], [1, 2]);
    const reload = setup({ local, session });
    assert.equal(reload.start.textContent, '4 Spuren herunterladen');
    const other = setup({ local });
    await other.start.callbacks.click();
    assert.equal(other.calls.length, 0);
    assert.equal(setup({ session, pitch: 2 }).start.textContent, '5 Spuren herunterladen');
    local.clear();
    reload.fixFailures();
    await reload.start.callbacks.click();
    assert.deepEqual([...reload.basketAttempts.keys()], [2, 3, 4, 5]);
    assert.equal(reload.summary.textContent, '5 von 5 gespeichert');
});

test('a status without a recognized link is bounded and leaves the queue pending', async () => {
    let checks = 0;
    const run = setup({ statusReply() { checks++; return {}; } });
    run.fixFailures();
    await run.start.callbacks.click();
    assert.equal(checks, 3);
    assert.equal(run.transfers.length, 0);
    assert.match(run.summary.textContent, /0 von 5 gespeichert .*Pausiert/);
    assert.equal(run.start.textContent, '5 Spuren herunterladen');
});

test('a short explicit cooldown on a status check can finish without resubmitting the mix', async () => {
    let checks = 0;
    const run = setup({ statusReply(track) {
        if (track !== 5) return;
        return ++checks === 1 ? { status: 429, headers: { 'Retry-After': '1' } } : undefined;
    } });
    run.fixFailures();
    await run.start.callbacks.click();
    assert.equal(checks, 2);
    assert.equal(run.basketAttempts.get(5), 1);
    assert.equal(run.summary.textContent, '5 von 5 gespeichert');
});

test('a change of pitch enables downloading again after a completed batch', async () => {
    const run = setup();
    run.fixFailures();
    await run.start.callbacks.click();
    run.mixer.pitch = 2;
    run.root.callbacks.click();
    assert.equal(run.start.disabled, false);
    assert.equal(run.summary.textContent, '0 von 5 gespeichert');
    run.mixer.pitch = -2;
    run.root.callbacks.click();
    assert.equal(run.summary.textContent, '5 von 5 gespeichert');
});

test('observed first-byte timeout with Retry-After zero retries the identical basket edit', async () => {
    const run = setup({ basketReply: (track, count) => track === 2 && count === 1 && { status: 503, headers: { 'Retry-After': '0' } } });
    run.fixFailures();
    await run.start.callbacks.click();
    assert.equal(run.basketAttempts.get(2), 2);
    const edits = run.calls.filter(url => url.pathname === '/basket.php' && url.searchParams.get('trackslevels').includes('2,100'));
    assert.equal(edits[0].href, edits[1].href);
    assert.equal(run.summary.textContent, '5 von 5 gespeichert');
});

test('persistent origin failures stop the batch after bounded retries', async () => {
    const run = setup({ basketReply: () => ({ status: 503 }) });
    await run.start.callbacks.click();
    assert.deepEqual([...run.basketAttempts.entries()], [[1, 3]]);
    assert.match(run.summary.textContent, /0 von 5 gespeichert .*Pausiert.*503/);
});
