import test from 'node:test';
import assert from 'node:assert/strict';
import { newCard, DEFAULT_SETTINGS } from '../docs/core.js';
import * as IO from '../docs/io.js';

const card = (f) => newCard({ front: 'Satz A', back: 'TEST-A', source: 'Buch, S. 3', rights: 'owned', ...f });

test('CSV: Export und Import ergeben dieselben Karten', () => {
  const cards = [
    card({ front: 'Mit; Semikolon', back: 'êîû ğış "Zitat"', grammar: 'Zeile 1\nZeile 2', audioStart: 3.5, audioEnd: 83 }),
    card({ audioKind: 'link', audioUrl: 'https://example.org/a.mp3', rights: 'free', paused: true, audioStart: null }),
    newCard({ placeholder: true, front: 'x' }),
  ];
  const csv = IO.toCsv(cards);
  const same = IO.planCsv(csv, cards);
  assert.deepEqual([same.create.length, same.update.length, same.same], [0, 0, 2]);
  const fresh = IO.planCsv(csv, []);
  assert.equal(fresh.create.length, 2);
  for (const [i, c] of fresh.create.entries())
    for (const k of ['id', 'front', 'back', 'source', 'rights', 'grammar', 'audioUrl', 'audioStart', 'audioEnd', 'paused'])
      assert.equal(c[k], cards[i][k], k);
});
test('CSV: Komma, fehlende Quelle, fehlende Pflichtspalten', () => {
  const p = IO.planCsv('deutsch,zazaki\n"Hallo, du",TEST\n,leer\nHallo2,TEST2\n"Hallo, du",TEST\n', []);
  assert.equal(p.create.length, 2);
  assert.equal(p.create[0].front, 'Hallo, du');
  assert.equal(p.create[0].source, '');
  assert.equal(p.same, 1);
  assert.equal(p.skipped.length, 1);
  assert.throws(() => IO.planCsv('a;b\n1;2', []), /Spalten/);
  assert.throws(() => IO.planCsv('deutsch;zazaki\n"offen;x', []), /Anführungszeichen/);
});
test('CSV: Aktualisieren behält Lernstand und Audiodatei', () => {
  const old = card({ stage: 4, due: '2026-05-01', introducedOn: '2026-04-01', audioKind: 'file', audioId: 'abc', audioName: 'a.mp3' });
  const p = IO.planCsv(`id;deutsch;zazaki\n${old.id};Neu;TEST-B`, [old]);
  assert.equal(p.update.length, 1);
  const u = p.update[0];
  assert.deepEqual([u.front, u.stage, u.audioId, u.source], ['Neu', 4, 'abc', 'Buch, S. 3']);
});
test('CSV: unsichere Links werden nicht übernommen', () => {
  const p = IO.planCsv('deutsch;zazaki;audio_link\nA;B;javascript:alert(1)', []);
  assert.equal(p.create[0].audioKind, '');
  assert.equal(p.skipped.length, 1);
});
test('JSON: vollständige Sicherung samt Audio', () => {
  const buf = Uint8Array.from({ length: 70000 }, (_, i) => i % 256).buffer;
  const c = card({ audioKind: 'file', audioId: 'h1', audioName: 'x.mp3', stage: 2, due: '2026-05-04', introducedOn: '2026-05-01' });
  const reviews = [{ id: 'r1', cardId: c.id, day: '2026-05-01', ts: 5, rating: 'good', stageBefore: 0 }];
  const days = [{ day: '2026-05-01', seconds: 300, cards: 3 }];
  const out = IO.parseJson(IO.toJson({ cards: [c], reviews, days, settings: { ...DEFAULT_SETTINGS, newPerDay: 4 }, audio: [{ id: 'h1', name: 'x.mp3', mime: 'audio/mpeg', buf }] }));
  assert.deepEqual(out.cards, [c]);
  assert.deepEqual(out.reviews, reviews);
  assert.deepEqual(out.days, days);
  assert.equal(out.settings.newPerDay, 4);
  assert.deepEqual(new Uint8Array(out.audio[0].buf), new Uint8Array(buf));
});
test('JSON: fremde oder kaputte Dateien werden abgewiesen bzw. bereinigt', () => {
  assert.throws(() => IO.parseJson('{'), /JSON/);
  assert.throws(() => IO.parseJson('{"cards":[]}'), /keine Sicherung/);
  const out = IO.parseJson(JSON.stringify({ format: IO.FORMAT, version: 1, settings: { newPerDay: 9999 },
    cards: [null, { id: '../x', front: 'a' }, { id: 'ok', front: 'a', stage: 99, due: 'x', audioKind: 'file', audioId: 'fehlt', evil: 1 }] }));
  assert.equal(out.cards.length, 1);
  assert.equal(out.dropped, 2);
  assert.deepEqual([out.cards[0].stage, out.cards[0].audioKind, out.cards[0].evil, out.settings.newPerDay], [0, '', undefined, 2]);
});
test('Zusammenführen: neuere Fassung gewinnt', () => {
  const a = card({ updatedAt: 10 }), b = card({ updatedAt: 10 }), n = card();
  const p = IO.planMerge({ cards: [{ ...a, updatedAt: 20 }, { ...b, updatedAt: 5 }, n] }, [a, b]);
  assert.deepEqual([p.create.length, p.update.length, p.same], [1, 1, 1]);
});
test('Ungültige Audio-Ausschnitte werden verworfen, der Satz bleibt', () => {
  const p = IO.planCsv('deutsch;zazaki;audio_start;audio_ende\nA;B;0:05;0:02\nC;D;x;\nE;F;0:01;0:02', []);
  assert.deepEqual(p.create.map((c) => [c.audioStart, c.audioEnd]), [[null, null], [null, null], [1, 2]]);
  assert.equal(p.skipped.length, 2);
  const j = IO.parseJson(JSON.stringify({ format: IO.FORMAT, version: 1, cards: [{ id: 'a', front: 'A', audioStart: 5, audioEnd: 2 }] }));
  assert.deepEqual([j.cards[0].audioStart, j.cards[0].audioEnd], [null, null]);
});
test('Sprechübungen: in der Sicherung, beim Zusammenführen vereint', () => {
  const day = { day: '2026-03-05', seconds: 90, cards: 2, speak: 60, spoken: ['a', 'b'] };
  const back = IO.parseJson(IO.toJson({ cards: [], reviews: [], days: [day], settings: {}, audio: [] })).days[0];
  assert.deepEqual(back, day);
  assert.deepEqual(IO.mergeDay(day, { day: day.day, seconds: 100, cards: 1, spoken: ['b', 'c'] }), { day: day.day, seconds: 100, cards: 2, speak: 60, spoken: ['a', 'b', 'c'] });
  assert.equal(IO.mergeDay({ day: day.day, seconds: 1, cards: 0 }).seconds, 1);
});
