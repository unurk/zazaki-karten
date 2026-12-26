import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import fs from 'node:fs';
import { newCard, isLearnable } from '../docs/core.js';
import { PACK, planPack, fillPack, isPackPron, hearInfo, packVoice } from '../docs/pack.js';
import * as IO from '../docs/io.js';

test('Paket: 10 vollständige Karten ohne Audio, eindeutige IDs, Reihenfolge bleibt', () => {
  const c = planPack([]);
  assert.equal(c.length, 10);
  assert.equal(new Set(c.map((x) => x.id)).size, 10);
  assert.ok(c.every((x) => isLearnable(x) && x.rights === 'owned' && !x.audioKind && x.grammar && /^Keskin 2012/.test(x.source)));
  assert.ok(c.every((x, i) => x.front === PACK.cards[i].front && (!i || x.createdAt > c[i - 1].createdAt)));
  assert.ok(c.every((x) => x.back === x.back.normalize('NFC')));
});
test('Paket: nichts doppelt, auch bei bearbeiteten oder selbst eingetippten Karten', () => {
  const all = planPack([]);
  assert.equal(planPack(all).length, 0);
  assert.equal(planPack([{ ...all[0], front: 'geändert', stage: 4 }]).length, 9);
  assert.equal(planPack([newCard({ front: 'Hallo!', back: 'Ma be xêr di!' })]).length, 9, 'frühere Schreibweise zählt als vorhanden');
  assert.equal(planPack([newCard({ front: ' Hallo! ', back: 'Ma ve xêr di!'.normalize('NFD') })]).length, 9);
});
test('Paket: Sicherung mit Lernstand gewinnt gegen frisch geladene Karten', () => {
  const learned = { ...planPack([])[0], stage: 3, introducedOn: '2026-03-02', due: '2026-03-09', updatedAt: 5 };
  const data = IO.parseJson(IO.toJson({ cards: [learned], reviews: [], days: [], settings: {}, audio: [] }));
  assert.equal(IO.planMerge(data, planPack([])).update[0].stage, 3);
});
test('Offline-Liste enthält alle App-Dateien', () => {
  const sw = fs.readFileSync(new URL('../docs/sw.js', import.meta.url), 'utf8');
  for (const f of fs.readdirSync(new URL('../docs/', import.meta.url))) if (!['sw.js', '.nojekyll', 'audio'].includes(f)) assert.ok(sw.includes(`'${f}'`), f);
});
test('Aussprache: geladene Paketkarten werden ergänzt, Lernstand und eigene Angaben bleiben', () => {
  const strip = ({ pron, hear, merkhilfe, ...c }) => c;
  const old = planPack([]).map(strip);
  Object.assign(old[0], { stage: 3, introducedOn: '2026-03-02', due: '2026-03-09', updatedAt: 7, grammar: 'eigene Notiz' });
  old[3].back = 'geändert'; // eigener Name eingesetzt
  old[4].pron = ''; old[5].pron = 'eigene Hilfe';
  const own = newCard({ front: 'Hallo!', back: 'Ma be xêr di!' });
  const add = fillPack([...old, own]);
  assert.equal(add.length, 9); // alle außer der geänderten
  assert.deepEqual(add[0], { ...old[0], pron: PACK.cards[0].pron, hear: PACK.cards[0].hear, merkhilfe: PACK.cards[0].merkhilfe });
  assert.deepEqual([add[3].pron, add[4].pron], ['', 'eigene Hilfe']);
  assert.deepEqual(fillPack([{ ...old[0], pron: 'x', hear: '', merkhilfe: '' }, { ...old[1], pron: 'x', hear: 'https://example.org/', merkhilfe: 'eigene' }]), []);
  assert.equal(fillPack([...add, own]).length, 0);
  assert.ok(isPackPron(add[0]) && !isPackPron(old[5]) && !isPackPron(own));
});
test('Aussprache: JSON und CSV, auch aus Dateien ohne das Feld', () => {
  const all = planPack([]);
  assert.ok(all.every((c) => c.pron));
  const back = IO.parseJson(IO.toJson({ cards: all, reviews: [], days: [], settings: {}, audio: [] })).cards;
  assert.deepEqual(back.map((c) => c.pron), all.map((c) => c.pron));
  const fresh = IO.planCsv(IO.toCsv(all), []).create;
  assert.deepEqual(fresh.map((c) => c.pron), all.map((c) => c.pron));
  const csv = 'id;deutsch;zazaki\n' + all.map((c) => `${c.id};${c.front};${c.back}`).join('\n');
  assert.equal(IO.planCsv(csv, all).same, 10, 'alte CSV löscht die Hilfe nicht');
  assert.equal(fillPack(IO.planCsv(csv, []).create).length, 10);
  const plain = newCard({ front: 'a', back: 'b' });
  assert.equal(IO.planCsv(IO.toCsv([plain]), [plain]).same, 1);
  const up = IO.planCsv(`id;deutsch;zazaki;aussprache\n${plain.id};a;b;neu`, [{ ...plain, stage: 4 }]).update[0];
  assert.deepEqual([up.pron, up.stage], ['neu', 4]);
});
test('Hör-Links: Zuordnung, Quellenhinweis, nur https in JSON und CSV', () => {
  const id = (c) => c.hear?.match(/^https:\/\/www\.instagram\.com\/reel\/([\w-]+)\/$/)[1];
  assert.deepEqual(PACK.cards.map(id), ['DW4Gi0Hss-q', 'DW4Gi0Hss-q', 'DXzR39VtjoA', undefined, 'De43AYvNE5N', 'De43AYvNE5N', 'DWt5PnLNnxr', 'DWt5PnLNnxr', undefined, 'De43AYvNE5N']);
  PACK.cards.forEach((c, i) => { if (c.hear) assert.match(hearInfo(c.hear), i === 2 ? /@zazaca_turkuler/ : /@zazacrashkurs/); });
  assert.equal(hearInfo('https://www.example.org/x'), 'Hörbeispiel: example.org');
  const all = planPack([]), hears = all.map((c) => c.hear || '');
  assert.deepEqual(IO.planCsv(IO.toCsv(all), []).create.map((c) => c.hear), hears);
  assert.equal(IO.planCsv(IO.toCsv(all), all).same, 10);
  const json = (cards) => IO.parseJson(IO.toJson({ cards, reviews: [], days: [], settings: {}, audio: [] })).cards;
  assert.deepEqual(json(all).map((c) => c.hear || ''), hears);
  assert.equal(json([{ ...all[0], hear: 'javascript:alert(1)' }])[0].hear, '');
  const bad = IO.planCsv(`id;deutsch;zazaki;hoer_link\n${all[0].id};${all[0].front};${all[0].back};http://example.org`, all);
  assert.deepEqual([bad.same, bad.skipped.length], [1, 1], 'unsicherer Link ändert nichts');
});
const OLD = { back: 'Ma be xêr di!', pron: 'mah be/ve ch-jär di [ma be/ve χʲɛɾ di] – be/ve in Zone Ma prüfen', grammar: 'In Ost-Dêrsim auch Ma ve xêr di (b wird v). Mit Zone Ma gegenprüfen.' };
const v4 = () => { // Stand vor der Korrektur, mit Lernstand
  const c = planPack([]).map(({ rev, ...x }) => ({ ...x, stage: 3, introducedOn: '2026-03-02', due: '2026-03-09', updatedAt: 7 }));
  Object.assign(c[0], OLD); c[1].grammar = 'Antwort auf den Gruß.'; c[9].grammar = 'Gegengruß: Oğır bo!';
  return c;
};
test('Korrektur be/ve: alte Karten einmalig anheben, Lernstand bleibt', () => {
  const old = v4(), up = fillPack(old), pack = PACK.cards;
  assert.equal(pack[0].back, 'Ma ve xêr di!');
  assert.deepEqual(up[0], { ...old[0], back: pack[0].back, pron: 'mah ve ch-jär di [ma ve χʲɛɾ di]', grammar: pack[0].grammar, rev: 2 });
  assert.match(up[0].grammar, /Keskin: be; in Pilemurîye gesprochen: ve \(von Muttersprachlerin bestätigt\)/);
  assert.deepEqual([up[1].back, up[9].back], ['Xêr be sılamet!', 'Xatır be to!'], 'Karte 2 und 10 behalten ihren Satz');
  for (const i of [1, 9]) assert.match(up[i].grammar, /vermutlich ebenfalls ve .*noch zu prüfen/);
  for (const i of [2, 3, 4, 5, 6, 7, 8]) assert.deepEqual(up[i], { ...old[i], rev: 2 });
  assert.deepEqual(fillPack(up), []);
  assert.deepEqual(fillPack([{ ...up[0], back: OLD.back }]), [], 'bewusst zurückgeändert bleibt');
});
test('Korrektur be/ve: eigene Änderungen gewinnen, alte Sicherung wird angehoben', () => {
  const [a] = v4();
  assert.deepEqual(fillPack([{ ...a, back: 'Ma be xêr di' }]), [{ ...a, back: 'Ma be xêr di', rev: 2 }]);
  const own = fillPack([{ ...a, grammar: 'eigene Notiz', pron: '', hear: '' }])[0];
  assert.deepEqual([own.back, own.grammar, own.pron, own.hear], ['Ma ve xêr di!', 'eigene Notiz', '', '']);
  const veryOld = fillPack([(({ pron, hear, merkhilfe, ...x }) => x)(a)])[0];
  assert.deepEqual([veryOld.back, veryOld.pron, veryOld.hear], ['Ma ve xêr di!', PACK.cards[0].pron, PACK.cards[0].hear]);
  assert.deepEqual(fillPack([newCard({ front: 'Hallo!', back: OLD.back })]), [], 'selbst angelegte Karte bleibt');
  const json = (cards) => IO.parseJson(IO.toJson({ cards, reviews: [], days: [], settings: {}, audio: [] })).cards;
  assert.equal(fillPack(json([a]))[0].back, 'Ma ve xêr di!');
  assert.equal(json(fillPack([a]))[0].rev, 2);
});
test('Stimme: feste Dateien je Satz, nur bei passendem Text', () => {
  const v = PACK.cards.map((c) => packVoice(c));
  assert.deepEqual(v[0], { normal: 'audio/woche1/01.mp3', slow: 'audio/woche1/01-langsam.mp3' });
  assert.equal(v[9].slow, 'audio/woche1/10-langsam.mp3');
  assert.equal(new Set(v.map((x) => x.normal)).size, 10);
  assert.ok(packVoice({ back: 'ma ve xêr di' }), 'Satzzeichen und Großschreibung sind egal');
  assert.equal(packVoice({ back: 'Ma be xêr di!' }), null, 'andere Fassung, keine falsche Stimme');
  assert.equal(packVoice({ back: '' }), null);
});
test('Stimme: 20 eingebettete MP3, in index.html geladen und offline gespeichert', () => {
  const read = (f) => readFileSync(new URL('../docs/' + f, import.meta.url), 'utf8');
  const files = [1, 2, 3, 4].map((i) => `audio-woche1-${i}.js`), win = {};
  for (const f of files) new Function('window', read(f))(win);
  const names = PACK.cards.flatMap((c) => Object.values(packVoice(c))).map((p) => p.split('/').pop());
  assert.deepEqual(Object.keys(win.ZAZAKI_AUDIO_WOCHE1).sort(), names.sort());
  for (const [k, v] of Object.entries(win.ZAZAKI_AUDIO_WOCHE1)) {
    assert.ok(v.startsWith('data:audio/mpeg;base64,'), k);
    const b = Buffer.from(v.split(',')[1], 'base64');
    assert.ok(b.length > 3000 && b.toString('latin1', 0, 3) === 'ID3', k);
  }
  const html = read('index.html'), sw = new Function('self', read('sw.js') + '; return FILES;')({ addEventListener() {} });
  for (const f of files) assert.ok(html.indexOf(f) > 0 && html.indexOf(f) < html.indexOf('src="app.js"'), f);
  for (const f of [...files, ...sw]) assert.ok(sw.includes(f) && existsSync(new URL('../docs/' + f, import.meta.url)), f);
});
const HINTS = [
  'xêr kennst du aus dem Türkischen: hayır (Gutes/Wohl).',
  'sılamet = türkisch selamet (Wohlbefinden).',
  'namê = Name, to = du – beides mit Deutsch verwandt.',
  'namê = Name; Endung -o für Männer, -a für Frauen.',
  undefined,
  'ez = ich, tı = du (verwandt mit deutsch du).',
  undefined,
  undefined,
  undefined,
  'xatır = türkisch hatır (Abschied/Gedenken).',
];
test('Merkhilfe: Wortlaut, Migration, eigene Fassung bleibt', () => {
  assert.deepEqual(PACK.cards.map((c) => c.merkhilfe), HINTS);
  const old = planPack([]).map(({ merkhilfe, ...c }) => ({ ...c, stage: 4, introducedOn: '2026-03-02', due: '2026-03-16', updatedAt: 7, grammar: 'eigene Notiz' }));
  const up = fillPack(old);
  assert.deepEqual(up, old.map((c, i) => ({ ...c, merkhilfe: HINTS[i] })).filter((c) => c.merkhilfe), 'nur die Merkhilfe kommt dazu');
  assert.deepEqual(fillPack(up), []);
  assert.deepEqual(fillPack([{ ...old[0], merkhilfe: '' }, { ...old[1], merkhilfe: 'meine' }, { ...old[2], back: 'anderer Satz' }]), []);
});
test('Merkhilfe: JSON und CSV hin und zurück', () => {
  const all = planPack([]);
  all[4].merkhilfe = 'eigene; mit "Zeichen"\nund Zeile'; all[5].merkhilfe = '';
  const back = IO.parseJson(IO.toJson({ cards: all, reviews: [], days: [], settings: {}, audio: [] })).cards;
  assert.deepEqual(back.map((c) => c.merkhilfe), all.map((c) => c.merkhilfe));
  assert.deepEqual(IO.planCsv(IO.toCsv(all), []).create.map((c) => c.merkhilfe || ''), all.map((c) => c.merkhilfe || ''));
  assert.equal(IO.planCsv(IO.toCsv(all), all).same, 10, 'unveränderter Export ändert nichts');
  const up = IO.planCsv(`id;deutsch;zazaki;merkhilfe\n${all[0].id};${all[0].front};${all[0].back};neu`, [{ ...all[0], stage: 4 }]).update[0];
  assert.deepEqual([up.merkhilfe, up.stage], ['neu', 4]);
  const same = IO.planCsv(`id;deutsch;zazaki\n${all[0].id};neu;${all[0].back}`, all).update[0];
  assert.equal(same.merkhilfe, all[0].merkhilfe, 'CSV ohne Spalte lässt sie stehen');
});
