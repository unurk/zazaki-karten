// Durchlauf im echten Browser (iPhone-Format). Start: node tests/browser.cjs [Ordner für Bildschirmfotos]
// Benötigt Playwright. „TEST-…“ sind technische Testtexte, kein Zazaki.
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = path.join(__dirname, '../docs'), out = process.argv[2];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
});
function wav(seconds) { // leiser Testton
  const n = 8000 * seconds, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.sin(i / 3) * 3000, 44 + i * 2);
  return b;
}
(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const { defaultBrowserType, ...phone } = devices['iPhone 13'];
  const ctx = await browser.newContext({ ...phone, locale: 'de-DE', acceptDownloads: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(5000);
  const problems = [], foreign = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  ctx.on('request', (r) => { if (!r.url().startsWith(base) && !/^(blob|data):/.test(r.url())) foreign.push(r.url()); });
  await page.clock.install({ time: new Date('2026-03-02T07:00:00') }); // Montag
  const shot = async (name) => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(over <= 0, `${name}: läuft ${over}px über den Rand`);
    if (out) await page.screenshot({ path: path.join(out, name + '.png') });
  };
  const tap = (name, exact = false) => page.getByRole('button', { name, exact }).click();
  const go = async (hash) => { await page.evaluate((x) => { location.hash = x; }, hash); await page.waitForTimeout(80); };
  const text = () => page.locator('main').innerText();
  const card = (id) => page.evaluate((i) => new Promise((res) => { const o = indexedDB.open('zazaki-karten'); o.onsuccess = () => { const q = o.result.transaction('cards').objectStore('cards').getAll(); q.onsuccess = () => { o.result.close(); res(q.result.find((c) => c.front === i)); }; }; }), id);
  const count = (store) => page.evaluate((s) => new Promise((res) => { const o = indexedDB.open('zazaki-karten'); o.onsuccess = () => { const q = o.result.transaction(s).objectStore(s).count(); q.onsuccess = () => { o.result.close(); res(q.result); }; }; }), store);

  await page.goto(base);
  await page.getByText('Dein Deck ist noch leer').waitFor();
  await shot('1-start-leer');
  await go('#/karten');
  assert.equal(await page.getByText('Beispiel-Platzhalter').count(), 3);
  await shot('2-karten-platzhalter');

  // Platzhalter ersetzen, Audiodatei mit Ausschnitt
  await page.getByText('Thema: Begrüßung').click();
  await page.getByLabel('Deutscher Satz').fill('Beispielsatz A');
  await page.getByLabel('Zazaki-Satz').fill('TEST-A ');
  await page.getByRole('button', { name: 'ê einfügen' }).click();
  await tap('Datei', true);
  await page.locator('input[type=file]').setInputFiles({ name: 'text.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('kein audio') });
  await page.getByText('kann das Format nicht abspielen').waitFor();
  await page.locator('input[type=file]').setInputFiles({ name: 'lektion-01.wav', mimeType: 'audio/wav', buffer: wav(4) });
  await page.getByText('lektion-01.wav').waitFor();
  await page.getByText('Nur einen Ausschnitt').click();
  await page.getByLabel('Von').fill('0:01');
  await page.getByLabel('Bis').fill('0:00,5');
  await tap('Speichern');
  await page.getByText('„Bis“ muss nach „Von“ liegen').waitFor();
  await page.getByLabel('Bis').fill('0:02,5');
  await tap('Speichern');
  await page.getByText('Zum Lernen fehlt noch: Quelle, Nutzungsrecht').waitFor();
  await go('#/heute');
  assert.match(await text(), /1 Karte ist noch unvollständig/);
  assert.match(await text(), /0\s*neu/, 'ohne Quelle nicht im Lernen');
  await go('#/karten');
  await page.getByText('Beispielsatz A').click();
  assert.equal(await page.getByLabel('Deutscher Satz').inputValue(), 'Beispielsatz A', 'Text erscheint beim Bearbeiten');
  assert.equal(await page.getByLabel('Zazaki-Satz').inputValue(), 'TEST-A ê');
  assert.deepEqual([await page.getByLabel('Von').inputValue(), await page.getByLabel('Bis').inputValue()], ['0:01', '0:02,5']);
  await page.getByLabel('Quelle', { exact: true }).fill('Testquelle, S. 1');
  await tap('Besitze ich rechtmäßig');
  await page.getByLabel(/Grammatikhinweis/).fill('Testhinweis');
  await page.getByLabel(/^Aussprache-Hilfe/).fill('test-a je');
  await page.getByLabel(/^Hör-Link/).fill('http://example.org/v');
  assert.equal(await page.getByRole('link', { name: 'Anhören (Video)' }).count(), 0);
  await tap('Speichern');
  await page.getByText('Hör-Link muss mit https:// beginnen').waitFor();
  await page.getByLabel(/^Hör-Link/).fill('https://example.org/v');
  await page.getByText('Hörbeispiel: example.org').waitFor();
  await shot('3-karte-bearbeiten');
  if (out) await page.screenshot({ path: path.join(out, '3b-karte-ganz.png'), fullPage: true });
  await tap('Speichern');
  await page.getByText('Beispielsatz A').waitFor();
  assert.equal((await card('Beispielsatz A')).back, 'TEST-A ê');

  // Weitere Karten; Quelle übernehmen; Link; unsicherer Link
  for (const x of ['B', 'C']) {
    await go('#/karte/neu');
    await page.getByLabel('Deutscher Satz').fill('Beispielsatz ' + x);
    await page.getByLabel('Zazaki-Satz').fill('TEST-' + x);
    await tap('Testquelle, S. 1');
    if (x === 'B') {
      await tap('Link', true);
      await page.getByLabel('Audio-Link').fill('http://example.org/a.mp3');
      await tap('Speichern');
      await page.getByText('muss mit https:// beginnen').waitFor();
      await page.getByLabel('Audio-Link').fill('https://example.org/a.mp3');
    }
    await tap('Speichern');
    await page.getByRole('link', { name: 'Neue Karte' }).waitFor();
  }
  assert.equal((await card('Beispielsatz C')).rights, 'owned');

  // Ungespeichertes nicht verlieren
  await go('#/karte/neu');
  await page.getByLabel('Deutscher Satz').fill('halb fertig');
  await page.getByRole('link', { name: 'Abbrechen' }).click();
  await page.getByText('Änderungen verwerfen?').waitFor();
  await page.locator('dialog').getByRole('button', { name: 'Abbrechen' }).click();
  assert.equal(await page.getByLabel('Deutscher Satz').inputValue(), 'halb fertig');
  await page.getByRole('link', { name: 'Abbrechen' }).click();
  await tap('Verwerfen');
  await page.getByRole('link', { name: 'Neue Karte' }).waitFor();

  // Lernblock: höchstens 2 neue Karten
  await go('#/heute');
  assert.match(await text(), /2\s*neu/);
  await shot('4-heute');
  await page.getByRole('link', { name: '8-Minuten-Morgenblock starten' }).click();
  await page.getByText('Neuer Satz').waitFor();
  await shot('5-kennenlernen');
  await page.waitForTimeout(200);
  await tap('Anhören');
  await page.getByRole('button', { name: 'Pause' }).waitFor();
  await page.clock.runFor(100);
  await tap('Pause');
  await tap('Weiter');
  await tap('Weiter');
  await page.getByText('Sag den Satz laut').waitFor();
  assert.ok(!(await text()).includes('TEST-'), 'Rückseite bleibt verdeckt');
  await shot('6-vorderseite');
  await tap('Laut gesagt, umdrehen');
  await page.getByText('TEST-A ê').waitFor();
  assert.match(await text(), /Nochmal\s*gleich\s*Schwer\s*1 Tag\s*Gut\s*1 Tag\s*Leicht\s*3 Tage/);
  assert.match(await text(), /TEST-A ê\s*Aussprache-Hilfe, keine Aufnahme\s*test-a je/);
  await shot('7-rueckseite');
  await tap('Nochmal');
  await tap('Laut gesagt, umdrehen'); // B
  assert.match(await text(), /TEST-B/);
  assert.equal(foreign.length, 0, 'Link wird nicht von selbst geladen');
  await tap('Leicht');
  await tap('Zurücknehmen'); // versehentlich
  await tap('Laut gesagt, umdrehen');
  await tap('Gut');
  await tap('Laut gesagt, umdrehen'); // A erneut
  await tap('Gut');
  await page.getByText('Nachsprechen', { exact: true }).waitFor();
  await shot('8-nachsprechen');
  await page.clock.runFor(8 * 60 * 1000);
  await tap('Nächster Satz');
  await page.getByText('Fertig für jetzt').waitFor();
  assert.match(await text(), /3 Abrufe, davon 2 gewusst/);
  await tap('Zur Übersicht'); await page.getByText('fällig', { exact: true }).waitFor();
  let c = await card('Beispielsatz B');
  assert.deepEqual([c.stage, c.due], [1, '2026-03-03']);
  assert.equal(await count('reviews'), 3);
  assert.match(await text(), /0\s*fällig\s*0\s*neu/);

  // Nächster Tag: 2 fällig, 1 neu; Zeitlimit unterbricht ohne Verlust
  await page.clock.setSystemTime(new Date('2026-03-03T07:00:00'));
  await page.reload();
  await page.getByText('fällig', { exact: true }).waitFor();
  assert.match(await text(), /2\s*fällig\s*1\s*neu/);
  await page.getByRole('link', { name: '8-Minuten-Morgenblock starten' }).click();
  await page.getByText('Sag den Satz laut').waitFor();
  await page.clock.runFor(8 * 60 * 1000 + 2000);
  await tap('Laut gesagt, umdrehen');
  await tap('Gut');
  await page.getByText('8 Minuten sind um').waitFor();
  await shot('9-zeit-um');
  await tap('Ohne Zeitlimit weiterlernen');
  await tap('Laut gesagt, umdrehen');
  await tap('Nochmal');
  await tap('Beenden');
  await tap('Zur Übersicht'); await page.getByText('fällig', { exact: true }).waitFor();
  assert.match(await text(), /Abrufquote 50 %/);
  assert.match(await text(), /Aktuelle Serie: 2 Lerntage/);
  await shot('10-heute-fortschritt');
  if (out) await page.screenshot({ path: path.join(out, '10b-heute-ganz.png'), fullPage: true });

  // Sichern, alles löschen, wiederherstellen
  await go('#/mehr');
  await shot('11-mehr');
  const save = async (label) => {
    await tap(label);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Herunterladen' }).click()]);
    const buf = fs.readFileSync(await dl.path());
    await page.clock.runFor(500);
    await page.locator('dialog').waitFor({ state: 'hidden' });
    return { name: dl.suggestedFilename(), mimeType: 'application/octet-stream', buffer: buf };
  };
  const json = await save('Vollständig sichern'), csv = await save('Texte exportieren');
  assert.match(csv.buffer.toString(), /Beispielsatz A;TEST-A ê;test-a je;Testquelle, S\. 1;besitz;Testhinweis/);
  const before = await card('Beispielsatz A');
  await tap('Alle Daten löschen'); await tap('Alles löschen');
  await page.getByText('Alles gelöscht').waitFor();
  assert.deepEqual([await count('cards'), await count('audio'), await count('reviews')], [0, 0, 0]);
  await page.locator('input[type=file]').setInputFiles(json);
  await tap('Alles ersetzen');
  await page.getByText('Sicherung eingespielt').waitFor();
  assert.deepEqual(await card('Beispielsatz A'), before);
  assert.deepEqual([await count('audio'), await count('reviews')], [1, 5]);
  await page.locator('input[type=file]').setInputFiles(csv);
  await page.getByText('0 neu, 0 geändert, 3 schon vorhanden').waitFor();
  await tap('Schließen');
  // HTML in Importen bleibt Text
  await page.locator('input[type=file]').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('deutsch,zazaki\n<img src=x onerror=alert(1)>,<b>TEST</b>') });
  await tap('Importieren', true);
  await go('#/karten');
  assert.ok((await text()).includes('<img src=x'));
  assert.equal(await page.locator('main img').count(), 0);
  await shot('12-karten');

  // Karte löschen räumt die Audiodatei auf
  await page.getByText('Beispielsatz A').click();
  await tap('Karte löschen'); await page.locator('dialog').getByRole('button', { name: 'Karte löschen' }).click();
  await page.getByText('Karte gelöscht').waitFor();
  await page.waitForTimeout(150);
  assert.equal(await count('audio'), 0);

  // Ausschnitt in Echtzeit: 0,6 s Audio, normal und langsam
  const live = await ctx.newPage();
  await live.goto(base);
  const took = await live.evaluate(async (bytes) => {
    const audio = await import('./audio.js');
    const rec = await audio.readFile(new File([new Uint8Array(bytes)], 'a.wav', { type: 'audio/wav' }));
    const clip = { kind: 'file', id: rec.id, rec, start: 1, end: 1.6 }, out = [];
    await audio.prepare(clip);
    const quick = { ...clip };
    audio.prepare(quick); // absichtlich nicht abwarten
    await audio.play(quick);
    audio.stop();
    await audio.prepare(clip);
    for (const rate of [1, 0.7]) out.push(await new Promise((res) => { let t; audio.play(clip, { rate, state: (on) => { if (on) t = performance.now(); else if (t) res(performance.now() - t); } }); }));
    return out;
  }, [...wav(4)]);
  assert.ok(took[0] > 450 && took[0] < 1100 && took[1] > took[0], 'Ausschnitt: ' + took);
  await live.close();

  // Kartenpaket: laden, nichts doppelt, Lernstand und eigene Karten bleiben
  const pctx = await browser.newContext({ ...phone, locale: 'de-DE' });
  const pp = await pctx.newPage(), pforeign = [];
  pctx.on('request', (r) => { if (!r.url().startsWith(base) && !/^(blob|data):/.test(r.url())) pforeign.push(r.url()); });
  pp.setDefaultTimeout(5000);
  pp.on('pageerror', (e) => problems.push(String(e)));
  const deck = () => pp.evaluate(() => new Promise((res) => { const o = indexedDB.open('zazaki-karten'); o.onsuccess = () => { const q = o.result.transaction('cards').objectStore('cards').getAll(); q.onsuccess = () => { o.result.close(); res(q.result.filter((c) => !c.placeholder)); }; }; }));
  await pp.goto(base);
  const loadBtn = pp.getByRole('button', { name: 'Kartenpaket Woche 1 laden' });
  await loadBtn.waitFor();
  if (out) await pp.screenshot({ path: path.join(out, '14-paket.png') });
  await loadBtn.dblclick();
  await pp.getByText('10 Karten geladen.').waitFor();
  assert.equal((await deck()).length, 10);
  assert.equal(await loadBtn.count(), 0, 'Angebot verschwindet nach dem Laden');
  assert.match(await pp.locator('main').innerText(), /2\s*neu/);
  if (out) await pp.screenshot({ path: path.join(out, '15-paket-geladen.png') });
  await pp.getByRole('link', { name: '8-Minuten-Morgenblock starten' }).click();
  await pp.getByText('Ma be xêr di!').waitFor();
  await pp.getByText('Aussprache-Hilfe nach Keskin-Alphabet, keine Aufnahme').waitFor();
  await pp.getByText('mah be/ve ch-jär di').waitFor();
  if (out) await pp.screenshot({ path: path.join(out, '16-paket-karte.png') });
  await pp.getByRole('button', { name: 'Weiter' }).click();
  await pp.getByRole('button', { name: 'Weiter' }).click();
  await pp.getByText('Sag den Satz laut').waitFor();
  assert.ok(!(await pp.locator('main').innerText()).includes('ch-jär'), 'Vorderseite verrät die Aussprache nicht');
  await pp.getByRole('button', { name: 'Laut gesagt, umdrehen' }).click();
  await pp.getByText('mah be/ve ch-jär di').waitFor();
  const hear = pp.getByRole('link', { name: 'Anhören (Video)' });
  assert.deepEqual([await hear.getAttribute('href'), await hear.getAttribute('target'), await hear.getAttribute('rel')], ['https://www.instagram.com/reel/DW4Gi0Hss-q/', '_blank', 'noopener noreferrer']);
  await pp.getByText('Hörbeispiel: Instagram @zazacrashkurs').waitFor();
  if (out) await pp.screenshot({ path: path.join(out, '17-aussprache.png'), fullPage: true });
  await pp.getByText('Zeichen und Anhören').click();
  await pp.getByText('Rachen-r, kein g').waitFor();
  assert.ok(await pp.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (out) await pp.screenshot({ path: path.join(out, '18-legende.png'), fullPage: true });
  await pp.getByRole('button', { name: 'Leicht' }).click();
  await pp.getByRole('button', { name: 'Beenden' }).click();
  await pp.getByText('Fertig für jetzt').waitFor();
  const learned = (await deck()).find((x) => x.front === 'Hallo!');
  assert.equal(learned.stage, 2);
  await pp.evaluate(() => { location.hash = '#/karten'; });
  await pp.getByText('tɨ koh-ti ni-seh-na roh').waitFor();
  if (out) await pp.screenshot({ path: path.join(out, '19-liste.png') });
  await pp.getByText('Wie heißt du?').click();
  await pp.getByText('Hörbeispiel: Instagram @zazaca_turkuler').waitFor();
  if (out) await pp.screenshot({ path: path.join(out, '20-formular.png'), fullPage: true });
  await pp.getByRole('link', { name: 'Abbrechen' }).click();
  await pp.getByText('Wo wohnst du?').click();
  await pp.getByRole('button', { name: 'Karte löschen' }).waitFor();
  assert.equal(await pp.getByRole('link', { name: 'Anhören (Video)' }).count(), 0, 'Karte 9 ohne Link');
  await pp.getByRole('button', { name: 'Karte löschen' }).click();
  await pp.locator('dialog').getByRole('button', { name: 'Karte löschen' }).click();
  await pp.getByText('Karte gelöscht').waitFor();
  await pp.evaluate(() => { location.hash = '#/mehr'; });
  await pp.getByRole('button', { name: '1 fehlende Karte laden' }).click();
  await pp.getByText('Alle 10 Karten sind in deinem Deck.').waitFor();
  assert.equal((await deck()).length, 10);
  assert.deepEqual((await deck()).find((x) => x.front === 'Hallo!'), learned, 'Lernstand bleibt');
  assert.deepEqual(pforeign, [], 'Hör-Links werden nie von selbst geladen');
  await pctx.close();

  // Offline
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await ctx.setOffline(true);
  await new Promise((r) => { server.closeAllConnections(); server.close(r); });
  await page.goto(base + '#/karten');
  await page.reload();
  await page.getByText('Beispielsatz B').waitFor();

  await page.emulateMedia({ colorScheme: 'dark' });
  await go('#/heute'); await shot('13-dunkel');
  assert.deepEqual(foreign, [], 'keine fremden Anfragen');
  assert.deepEqual(problems, [], 'keine Fehler in der Konsole');
  console.log('Browser-Durchlauf bestanden.');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
