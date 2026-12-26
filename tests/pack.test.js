import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newCard, isLearnable } from '../docs/core.js';
import { PACK, planPack } from '../docs/pack.js';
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
