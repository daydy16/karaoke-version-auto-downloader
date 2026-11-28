// ==UserScript==
// @name         Karaoke Track Downloader
// @namespace    https://karaoke-version.de/
// @version      2.2.1
// @description  Lädt die einzelnen Spuren eines gekauften individuellen Playbacks herunter.
// @match        https://www.karaoke-version.de/custombackingtrack/*/*.html*
// @match        https://karaoke-version.de/custombackingtrack/*/*.html*
// @run-at       document-idle
// @noframes
// @grant        unsafeWindow
// @grant        GM_download
// @grant        GM_info
// @updateURL    https://raw.githubusercontent.com/daydy16/karaoke-version-auto-downloader/refs/heads/main/karaoke-track-downloader.js
// @downloadURL  https://raw.githubusercontent.com/daydy16/karaoke-version-auto-downloader/refs/heads/main/karaoke-track-downloader.js
// ==/UserScript==

(() => {
    'use strict';

    const songPage = /^\/custombackingtrack\/([^/]+)\/([^/]+)\.html$/.exec(location.pathname);
    if (!songPage) return;

    const browserDownloads = 2;
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const mixerBox = document.querySelector('#html-mixer');
    const buttonSelector = 'a.download[id^="link_addcart_"][onclick*="mixer.getMix()"]' +
        ':not(.addtocart):not([href*="bkac=add"])';
    if (!mixerBox?.querySelector(buttonSelector)) return;

    function findTracks(mixer) {
        const rows = [...mixerBox.querySelectorAll('.mixer .track[data-index]')];
        if (!mixer?.tracks?.length || mixer.tracks.length !== rows.length) return null;

        const tracks = mixer.tracks.map((track, index) => {
            const row = track.element;
            if (!rows.includes(row) || row.dataset.index !== String(index)) return null;
            const caption = row.querySelector('.track__caption');
            const label = caption?.querySelector('.custom__mixer-track-caption-name') || caption;
            const name = label?.textContent.trim() || `Spur ${index + 1}`;
            return { key: index + 1, name, status: 'pending' };
        });
        return tracks.every(Boolean) ? tracks : null;
    }

    function sameOriginUrl(value, base) {
        const url = new URL(value, base);
        if (url.origin !== location.origin || url.username || url.password) {
            throw new Error('Unerwartete Adresse für die Mix-Erzeugung.');
        }
        return url;
    }

    function readMixConfig(mixer) {
        if (!mixerBox.querySelector(buttonSelector) || typeof mixer.getMixCallback !== 'function') {
            throw new Error('Der Download ist für diesen Mixer nicht verfügbar.');
        }

        // The site's callback supplies the identifiers for the purchased copy.
        // Give it a temporary parameter object so the visible mixer keeps its state.
        const originalParams = mixer.parameters;
        const originalUri = mixer.uri;
        let config;
        try {
            mixer.parameters = { ...originalParams };
            mixer.getMixCallback();
            config = { params: { ...mixer.parameters }, uri: mixer.uri };
        } finally {
            mixer.parameters = originalParams;
            mixer.uri = originalUri;
        }

        const begin = sameOriginUrl(config.uri, location.href);
        const { bkac, method, famid, s, prodid } = config.params;
        if (bkac !== 'editf' || method !== 'ajax' || Number(famid) !== 5 ||
            !/^[1-9]\d*$/.test(String(s)) || !/^[1-9]\d*$/.test(String(prodid)) ||
            begin.pathname !== '/my/begin_download.html' ||
            begin.searchParams.get('id') !== String(prodid) || begin.searchParams.get('famid') !== '5') {
            throw new Error('Die Seite hat keinen erkannten Download für ein gekauftes Playback geliefert.');
        }
        return { params: config.params, begin, pitch: mixer.pitch };
    }

    async function request(url, phase, { followRedirects = false } = {}) {
        const retryable = [408, 429, 500, 502, 503, 504];
        const delays = [2000, 5000];
        for (let attempt = 0; ; attempt++) {
            let response;
            try {
                response = await fetch(url, {
                    credentials: 'same-origin',
                    mode: 'same-origin',
                    redirect: followRedirects ? 'follow' : 'error',
                    cache: 'no-store',
                    headers: { 'X-Requested-With': 'XMLHttpRequest' },
                    signal: AbortSignal.timeout(20000),
                });
            } catch {
                // Network failures use the same bounded backoff as transient HTTP errors.
            }
            if (response?.ok) return response;

            const reason = response ? `HTTP ${response.status}` : 'Netzwerkfehler oder Zeitüberschreitung';
            if (attempt === delays.length || (response && !retryable.includes(response.status))) {
                throw new Error(`${phase} · ${reason}`);
            }
            const retryAfter = response?.headers.get('Retry-After');
            let delay = delays[attempt];
            if (retryAfter) {
                const serverDelay = /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now();
                if (serverDelay > 60000) throw new Error(`${phase} · ${reason}, später erneut versuchen`);
                if (Number.isFinite(serverDelay)) delay = Math.max(delay, serverDelay);
            }
            await wait(delay);
        }
    }

    async function renderTrack(track, tracks, config) {
        const mix = new URL('/basket.php', location.origin);
        const trackslevels = tracks.map(item => `${item.key},${item === track ? 100 : 0}`).join('.');
        const pannings = tracks.map(item => `${item.key},0`).join('.');
        mix.search = new URLSearchParams({
            ...config.params,
            trackslevels,
            pannings,
            precount: 0,
            pitch: config.pitch,
        });
        await request(mix, 'Mix speichern');

        let statusUrl = config.begin;
        const deadline = Date.now() + 150000;
        for (;;) {
            // When a mix finishes, the status endpoint can redirect to the final download response.
            const response = await request(statusUrl, 'MP3 vorbereiten', { followRedirects: true });
            const responseUrl = sameOriginUrl(response.url, statusUrl);
            const file = response.headers.get('x-file-href');
            if (file) {
                const url = new URL(file, responseUrl);
                const isFileHost = url.origin === location.origin || /(^|\.)recis\.io$/.test(url.hostname);
                if (url.protocol !== 'https:' || !isFileHost || url.username || url.password ||
                    !/\.mp3$/i.test(url.pathname)) {
                    throw new Error('Die Seite hat keinen erkannten MP3-Dateilink geliefert.');
                }
                return url;
            }

            // The website spells this response header "mutli".
            const next = response.headers.get('x-mutli-building');
            if (!next) throw new Error('Der Server hat weder eine MP3 noch einen laufenden Auftrag gemeldet.');
            if (Date.now() + 10000 >= deadline) throw new Error('Die MP3-Erzeugung dauert zu lange.');
            statusUrl = sameOriginUrl(next, responseUrl);
            await wait(10000);
        }
    }

    function decodeUrlSegment(value) {
        try {
            return decodeURIComponent(value);
        } catch {
            return value;
        }
    }

    function safePathSegment(value) {
        return value.replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
            .trim().replace(/^\.+/, '_').replace(/[. ]+$/, '');
    }

    function saveTrack(url, folder) {
        const filename = safePathSegment(decodeUrlSegment(url.pathname.split('/').at(-1)));

        return new Promise((resolve, reject) => {
            const fail = message => reject(new Error(message));
            let download;
            const timeout = setTimeout(() => {
                fail('Chrome hat den Download nach 3 Minuten nicht bestätigt.');
                download?.abort?.();
            }, 180000);
            try {
                download = GM_download({
                    url: url.href,
                    name: `${folder}/${filename}`,
                    saveAs: false,
                    conflictAction: 'uniquify',
                    onload: () => { clearTimeout(timeout); resolve(); },
                    onerror: result => {
                        clearTimeout(timeout);
                        fail(`Download fehlgeschlagen (${result?.error || 'Chrome'}).`);
                    },
                    ontimeout: () => { clearTimeout(timeout); fail('Zeitüberschreitung beim Download.'); },
                });
            } catch (error) {
                clearTimeout(timeout);
                reject(error);
            }
        });
    }

    function mount(mixer, tracks) {
        const [, artist, song] = songPage;
        const folderName = safePathSegment(`${decodeUrlSegment(artist)} - ${decodeUrlSegment(song)}`);
        const folder = `Karaoke-Version Downloads/${folderName}`;
        const panel = document.createElement('section');
        panel.id = 'kv-track-downloader';
        panel.style.cssText = 'margin:16px 0 0;padding:12px;border-top:1px solid #aaa';
        const start = document.createElement('button');
        start.type = 'button';
        const summary = document.createElement('p');
        summary.setAttribute('role', 'status');
        const details = document.createElement('details');
        const title = document.createElement('summary');
        title.textContent = `${tracks.length} Spuren und Downloadstatus`;
        const list = document.createElement('ul');
        const active = new Set();
        const issued = new Map();
        let running = false;

        for (const track of tracks) {
            const item = document.createElement('li');
            const label = document.createElement('label');
            const check = document.createElement('input');
            check.type = 'checkbox';
            check.checked = true;
            check.addEventListener('change', () => update());
            const result = document.createElement('span');
            label.append(check, ` ${track.name}`);
            item.append(label, result);
            list.append(item);
            Object.assign(track, { check, result });
        }
        details.append(title, list);
        panel.append(start, summary, details);
        mixerBox.append(panel);

        function update(message) {
            const done = tracks.filter(track => track.status === 'done').length;
            const failed = tracks.filter(track => track.status === 'failed').length;
            const selected = tracks.filter(track => track.status !== 'done' && track.check.checked).length;
            start.disabled = running || selected === 0;
            start.textContent = running ? 'Spuren werden verarbeitet …'
                : `${selected} ${selected === 1 ? 'Spur' : 'Spuren'} ${failed ? 'erneut versuchen' : 'herunterladen'}`;
            summary.textContent = message || `${done} von ${tracks.length} gespeichert${failed ? ` · ${failed} fehlgeschlagen` : ''}`;
            for (const track of tracks) {
                track.check.disabled = running || track.status === 'done';
                track.result.textContent = track.message ? ` – ${track.message}` : '';
            }
        }

        function mark(track, status, message) {
            Object.assign(track, { status, message });
            update();
        }

        start.addEventListener('click', async () => {
            if (running) return;
            if (GM_info.downloadMode !== 'browser') {
                update('Stelle in Tampermonkey den Download-Modus auf Browser-API und lade diese Seite neu.');
                return;
            }
            if (!navigator.locks) {
                update('Chrome stellt keine tabübergreifende Sperre für den Mixer bereit.');
                return;
            }

            const selected = tracks.filter(track => track.status !== 'done' && track.check.checked);
            if (!selected.length) return;
            running = true;
            details.open = true;
            update();
            try {
                const config = readMixConfig(mixer);
                for (const track of selected) {
                    if (active.size >= browserDownloads) await Promise.race(active);
                    mark(track, 'rendering', 'Wartet auf Mixer oder MP3');
                    try {
                        // The basket remembers the latest mix. Hold the lock until this file has its own URL.
                        const url = await navigator.locks.request('kv-mix-generation', () => renderTrack(track, tracks, config));
                        const fileKey = url.pathname + url.search;
                        if (issued.has(fileKey) && issued.get(fileKey) !== track.key) {
                            throw new Error('Der Server hat denselben Dateilink für mehrere Spuren geliefert.');
                        }
                        issued.set(fileKey, track.key);
                        mark(track, 'saving', 'Chrome lädt die Datei');
                        const transfer = saveTrack(url, folder)
                            .then(() => mark(track, 'done', 'Gespeichert'))
                            .catch(error => mark(track, 'failed', error.message))
                            .finally(() => active.delete(transfer));
                        active.add(transfer);
                    } catch (error) {
                        mark(track, 'failed', error.message);
                    }
                }
                await Promise.all(active);
                running = false;
                update();
            } catch (error) {
                running = false;
                update(error.message);
            }
        });
        update();
    }

    async function init() {
        for (let attempt = 0; attempt < 120; attempt++) {
            const mixer = unsafeWindow.mixer;
            const tracks = findTracks(mixer);
            if (tracks) {
                if (document.getElementById('kv-track-downloader')) return;
                try {
                    readMixConfig(mixer);
                } catch {
                    return;
                }
                mount(mixer, tracks);
                return;
            }
            await wait(250);
        }
    }

    void init();
})();
