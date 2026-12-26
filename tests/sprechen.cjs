// Sprechen im echten Browser: Stimme, Aufnahme, Vergleich, Tagesablauf, ohne Mikrofon. Start: node tests/sprechen.cjs [Ordner für Bilder]
const { chromium, devices } = require('playwright');
const path = require('path'), assert = require('assert/strict');
const { serve } = require('./server.cjs');
const out = process.argv[2];
(async () => {
  const { server, state, base } = await serve();
  const { defaultBrowserType, ...phone } = devices['iPhone 13'];
  const open = async (browser) => {
    const ctx = await browser.newContext({ ...phone, locale: 'de-DE' }), p = await ctx.newPage(), errors = [], foreign = [];
    p.setDefaultTimeout(6000);
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
    ctx.on('request', (r) => { if (!r.url().startsWith(base) && !/^(blob|data):/.test(r.url())) foreign.push(r.url()); if (r.method() !== 'GET') foreign.push(r.method() + r.url()); });
    await p.addInitScript(() => { // hört mit, was abgespielt wird
      window.played = []; window.stopped = 0;
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { window.played.push(this.src); return play.call(this); };
      const stop = MediaStreamTrack.prototype.stop;
      MediaStreamTrack.prototype.stop = function () { window.stopped++; return stop.call(this); };
    });
    const btn = (name) => p.getByRole('button', { name });
    const text = () => p.locator('main').innerText();
    const go = async (hash) => { await p.evaluate((x) => { location.hash = x; }, hash); await p.waitForTimeout(100); };
    const store = (s) => p.evaluate((s) => new Promise((res) => { const o = indexedDB.open('zazaki-karten'); o.onsuccess = () => { const q = o.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { o.result.close(); res(q.result.map((x) => ({ ...x, buf: x.buf?.byteLength }))); }; }; }), s);
    const shot = async (name) => {
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': läuft über den Rand');
      if (out) await p.screenshot({ path: path.join(out, name + '.png'), fullPage: true });
    };
    const idle = () => p.waitForFunction(() => !document.querySelector('.btn.on'));
    return { ctx, p, errors, foreign, btn, text, go, store, shot, idle };
  };

  const withMic = async () => {
    const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
    const { ctx, p, errors, foreign, btn, text, go, store, shot, idle } = await open(browser);
    await p.goto(base);
    // Sprechen geht schon vor dem Laden des Pakets
    await p.getByRole('link', { name: 'Sprechen' }).click();
    await p.getByText('Heute geübt: 0 von 10').waitFor();
    assert.equal(await p.locator('.item.speak').count(), 10);
    assert.equal((await text()).match(/ · Audio$/gm).length, 10, 'alle Sätze mit Audio');
    await shot('30-sprechen-liste');
    await p.getByText('Ma ve xêr di!').click();
    await p.getByText('Synthetische Stimme: Meta MMS-TTS, CC BY-NC 4.0').waitFor();
    await btn('Nachsprechen aufnehmen').waitFor();
    await shot('31-sprechen-satz');
    const len = () => p.evaluate(() => window.played.length);
    await btn('Anhören, langsam').click(); await p.locator('.btn.on').waitFor(); await idle();
    await btn('Originaltempo').click(); await p.locator('.btn.on').waitFor(); await btn('Originaltempo').click(); await idle(); // Pause
    assert.equal(await len(), 2);
    assert.equal(new Set(await p.evaluate(() => window.played)).size, 2, 'langsam und normal sind zwei Dateien');
    // alle 20 Stimmen lassen sich abspielen, langsam dauert länger
    const times = await p.evaluate(async () => {
      const audio = await import('./audio.js'), { PACK, packVoice } = await import('./pack.js');
      const long = (clip) => new Promise((res, rej) => { const a = new Audio(clip.url); a.onloadedmetadata = () => res(a.duration); a.onerror = () => rej(new Error('nicht abspielbar')); });
      return Promise.all(PACK.cards.map(async (c) => { const o = await audio.loadOriginal(c, packVoice(c)); return [await long(o.normal), await long(o.slow)]; }));
    });
    assert.ok(times.length === 10 && times.every(([a, b]) => a > 0.4 && b > a * 1.1), JSON.stringify(times));
    // aufnehmen, bleibt gespeichert
    await btn('Nachsprechen aufnehmen').click();
    await btn('Aufnahme stoppen').waitFor();
    await shot('32-aufnahme-laeuft');
    await p.waitForTimeout(700);
    await btn('Aufnahme stoppen').click();
    await btn('Meine Aufnahme').waitFor();
    await p.getByText('Heute geübt', { exact: true }).waitFor();
    assert.equal(await p.evaluate(() => window.stopped), 1, 'Mikrofon ist wieder aus');
    let takes = await store('takes');
    assert.ok(takes.length === 1 && takes[0].cardId === 'paket-woche-1-01' && takes[0].buf > 200, JSON.stringify(takes));
    await shot('33-aufgenommen');
    await btn('Meine Aufnahme').click(); await p.locator('.btn.on').waitFor(); await idle();
    // Vergleich spielt Original, dann Aufnahme
    let from = await len();
    await btn('Vergleich: Original → Ich').click(); await p.locator('.btn.on').waitFor(); await idle();
    const seq = await p.evaluate((i) => window.played.slice(i), from), all = await p.evaluate(() => window.played);
    assert.deepEqual(seq, [all[1], all[2]], 'Original, dann Ich');
    // mitten im Vergleich anhalten: Aufnahme startet nicht mehr
    from = await len();
    await btn('Vergleich: Original → Ich').click(); await p.locator('.btn.on').waitFor(); await btn('Vergleich: Original → Ich').click();
    await p.waitForTimeout(900);
    assert.equal(await len(), from + 1);
    // wiederholen ersetzt, Verlassen bricht ab, Löschen löscht
    await btn('Neu aufnehmen').click(); await btn('Aufnahme stoppen').waitFor(); await p.waitForTimeout(300);
    await btn('Aufnahme stoppen').click(); await btn('Meine Aufnahme').waitFor(); await p.waitForTimeout(100);
    const again = await store('takes');
    assert.ok(again.length === 1 && again[0].createdAt > takes[0].createdAt);
    await p.reload(); await btn('Meine Aufnahme').waitFor();
    await btn('Neu aufnehmen').click(); await btn('Aufnahme stoppen').waitFor();
    await p.getByRole('link', { name: 'Alle Sätze' }).click();
    await p.getByText('Heute geübt: 1 von 10').waitFor();
    await p.waitForTimeout(200);
    assert.equal((await store('takes'))[0].createdAt, again[0].createdAt, 'abgebrochene Aufnahme ersetzt nichts');
    await shot('34-liste-geuebt');
    await go('#/sprechen/paket-woche-1-01');
    await btn('Aufnahme löschen').click(); await btn('Nachsprechen aufnehmen').waitFor();
    assert.equal((await store('takes')).length, 0);

    // Tagesablauf mit Paket
    await go('#/heute');
    await btn('Kartenpaket Woche 1 laden').click();
    await p.getByText('Dein Tag: 8 + 12 Minuten').waitFor();
    assert.match(await text(), /Wiederholen[\s\S]*Neue Karten\s*2 neu\s*[\s\S]*Anhören & Nachsprechen\s*1 von 2 Sätzen geübt/);
    await shot('35-heute-ablauf');
    await p.getByRole('link', { name: 'Neue Karten starten' }).click();
    await btn('Nachsprechen aufnehmen').waitFor(); // auf jeder Karte
    await btn('Weiter').click(); await btn('Weiter').click();
    for (let i = 0; i < 2; i++) {
      await btn('Laut gesagt, umdrehen').click();
      await btn('Originaltempo').waitFor(); await btn('Nachsprechen aufnehmen').waitFor();
      if (!i) await shot('36-karte-rueckseite');
      await btn('Gut').click();
    }
    await p.getByText('Karten fertig').waitFor();
    await btn('Weiter: Anhören & Nachsprechen').click();
    await p.getByText('Satz 1 von 1').waitFor(); // nur der noch nicht geübte
    await p.getByText('Xêr be sılamet!').waitFor();
    await btn('Nachsprechen aufnehmen').click(); await btn('Aufnahme stoppen').waitFor(); await p.waitForTimeout(1100);
    await btn('Aufnahme stoppen').click(); await btn('Vergleich: Original → Ich').waitFor();
    await btn('Fertig').click();
    await p.getByText('Alle Sätze nachgesprochen').waitFor();
    await btn('Zur Übersicht').click();
    await p.getByText('Für heute ist alles erledigt').waitFor();
    assert.match(await text(), /3 von 3/);
    await shot('37-heute-fertig');
    const [day] = await store('days');
    assert.ok(day.cards === 2 && day.speak >= 1 && day.seconds >= day.speak && day.spoken.length === 2, JSON.stringify(day));

    // Offline: Stimmen kommen aus dem Speicher
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload();
    await ctx.setOffline(true);
    await go('#/sprechen/paket-woche-1-10'); await p.reload();
    await btn('Originaltempo').click(); await p.locator('.btn.on').waitFor(); await idle();
    assert.deepEqual([errors, foreign], [[], []], 'keine Fehler, nichts geht ins Netz');
    await browser.close();
    console.log('Mit Mikrofon: bestanden.');
  };

  const withoutMic = async () => {
    const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
    const { p, errors, btn, go, shot } = await open(browser);
    const fake = (name) => p.evaluate((n) => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Test', n)); }, name);
    await p.goto(base + '#/sprechen/paket-woche-1-03');
    await btn('Nachsprechen aufnehmen').waitFor();
    for (const [name, hint] of [['NotFoundError', 'kein Mikrofon gefunden'], ['NotReadableError', 'gerade belegt'], ['NotAllowedError', 'nicht freigegeben']]) {
      await fake(name);
      await btn('Nachsprechen aufnehmen').click();
      await p.getByText(hint).waitFor();
      assert.ok(await btn('Nachsprechen aufnehmen').isEnabled(), 'nochmal versuchen geht');
    }
    await shot('38-ohne-mikrofon');
    await btn('Ohne Aufnahme laut nachgesprochen').click();
    await p.getByText('Heute geübt', { exact: true }).waitFor();
    await btn('Originaltempo').click(); await p.locator('.btn.on').waitFor();
    await p.evaluate(() => { delete window.MediaRecorder; window.MediaRecorder = undefined; });
    await go('#/sprechen/paket-woche-1-04');
    await btn('Nachsprechen aufnehmen').click();
    await p.getByText('kann hier nicht aufnehmen').waitFor();
    await go('#/heute');
    assert.deepEqual(errors, []);
    await browser.close();
    console.log('Ohne Mikrofon: bestanden.');
  };

  const withoutVoices = async () => { // Skripte mit den Stimmen fehlen
    const own = await serve({ voices: 'keine' });
    const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
    const { p, errors, btn } = await open(browser);
    await p.goto(own.base + '#/sprechen/paket-woche-1-01');
    await p.getByText('Die Stimme ließ sich nicht laden').waitFor();
    await btn('Nachsprechen aufnehmen').click(); await btn('Aufnahme stoppen').waitFor(); await p.waitForTimeout(300);
    await btn('Aufnahme stoppen').click(); await btn('Meine Aufnahme').waitFor();
    assert.equal(await btn('Vergleich: Original → Ich').count(), 0);
    for (const v of ['mp3', 'echt']) { own.state.voices = v; await p.reload(); await btn('Vergleich: Original → Ich').waitFor(); }
    assert.deepEqual(errors, []);
    await browser.close(); own.server.closeAllConnections(); own.server.close();
    console.log('Ohne Sprachdateien: bestanden.');
  };

  await Promise.all([withMic(), withoutMic(), withoutVoices()]);
  server.closeAllConnections(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
