import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newCard, isLearnable } from '../docs/core.js';
import { PACK, planPack, addPron, isPackPron } from '../docs/pack.js';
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
  assert.equal(planPack([newCard({ front: ' Hallo! ', back: 'Ma be xêr di!'.normalize('NFD') })]).length, 9);
});
test('Paket: Sicherung mit Lernstand gewinnt gegen frisch geladene Karten', () => {
  const learned = { ...planPack([])[0], stage: 3, introducedOn: '2026-03-02', due: '2026-03-09', updatedAt: 5 };
  const data = IO.parseJson(IO.toJson({ cards: [learned], reviews: [], days: [], settings: {}, audio: [] }));
  assert.equal(IO.planMerge(data, planPack([])).update[0].stage, 3);
});
test('Offline-Liste enthält alle App-Dateien', () => {
  const sw = fs.readFileSync(new URL('../docs/sw.js', import.meta.url), 'utf8');
  for (const f of fs.readdirSync(new URL('../docs/', import.meta.url))) if (f !== 'sw.js' && f !== '.nojekyll') assert.ok(sw.includes(`'${f}'`), f);
});
test('Aussprache: geladene Paketkarten werden ergänzt, Lernstand und eigene Angaben bleiben', () => {
  const strip = ({ pron, ...c }) => c;
  const old = planPack([]).map(strip);
  Object.assign(old[0], { stage: 3, introducedOn: '2026-03-02', due: '2026-03-09', updatedAt: 7, grammar: 'eigene Notiz' });
  old[3].back = 'geändert'; // eigener Name eingesetzt
  old[4].pron = ''; old[5].pron = 'eigene Hilfe';
  const own = newCard({ front: 'Hallo!', back: 'Ma be xêr di!' });
  const add = addPron([...old, own]);
  assert.equal(add.length, 7);
  assert.deepEqual(add[0], { ...old[0], pron: PACK.cards[0].pron });
  assert.equal(addPron([...add, own]).length, 0);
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
  assert.equal(addPron(IO.planCsv(csv, []).create).length, 10);
  const plain = newCard({ front: 'a', back: 'b' });
  assert.equal(IO.planCsv(IO.toCsv([plain]), [plain]).same, 1);
  const up = IO.planCsv(`id;deutsch;zazaki;aussprache\n${plain.id};a;b;neu`, [{ ...plain, stage: 4 }]).update[0];
  assert.deepEqual([up.pron, up.stage], ['neu', 4]);
});
