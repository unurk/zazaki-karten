import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../docs/core.js';

const S = C.DEFAULT_SETTINGS;
const card = (f) => C.newCard({ front: 'DE', back: 'TEST', source: 'Q', rights: 'owned', ...f });

test('Bewertungen verschieben die Stufe wie dokumentiert', () => {
  const c = card({ stage: 3 });
  const T = '2026-03-01';
  assert.deepEqual(C.schedule(c, 'again', T), { stage: 0, due: '2026-03-01' });
  assert.deepEqual(C.schedule(c, 'hard', T), { stage: 3, due: '2026-03-08' });
  assert.deepEqual(C.schedule(c, 'good', T), { stage: 4, due: '2026-03-15' });
  assert.deepEqual(C.schedule(c, 'easy', T), { stage: 5, due: '2026-03-31' });
  assert.equal(C.nextStage(0, 'hard'), 1);
  assert.equal(C.nextStage(8, 'easy'), 8);
  assert.throws(() => C.nextStage(1, 'x'));
});
test('Tage rechnen über Zeitumstellung und Jahreswechsel', () => {
  assert.equal(C.addDays('2026-03-28', 2), '2026-03-30');
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(C.weekStart('2026-12-27'), '2026-12-21'); // Sonntag
  assert.equal(C.weekStart('2026-12-21'), '2026-12-21'); // Montag
});
test('Nur vollständige Karten werden gelernt', () => {
  assert.ok(C.isLearnable(card()));
  for (const f of ['front', 'back', 'source', 'rights']) assert.ok(!C.isLearnable(card({ [f]: '' })), f);
  assert.ok(!C.isLearnable(card({ placeholder: true })));
  assert.ok(!C.isLearnable(card({ paused: true })));
});
test('Höchstens 2 neue Karten an 5 Tagen pro Woche', () => {
  const mk = (day, n = 2) => Array.from({ length: n }, () => card({ introducedOn: day, due: day }));
  const T = '2026-12-26'; // Samstag, Woche ab 21.12.
  assert.equal(C.newBudget([], S, T).count, 2);
  assert.equal(C.newBudget(mk(T, 1), S, T).count, 1);
  assert.equal(C.newBudget(mk(T, 2), S, T).count, 0);
  const five = ['21', '22', '23', '24', '25'].flatMap((d) => mk('2026-12-' + d));
  assert.deepEqual([C.newBudget(five, S, T).count, C.newBudget(five, S, T).restDay], [0, true]);
  assert.equal(C.newBudget(five, S, '2026-12-28').count, 2, 'neue Woche');
  const four = [...five.slice(0, 6), ...mk('2026-12-24'), ...mk(T, 1)];
  assert.equal(C.newBudget(four, S, T).count, 1, 'fünfter Tag läuft noch');
});
test('Fällige Karten: älteste zuerst, künftige nicht', () => {
  const T = '2026-05-10';
  const a = card({ introducedOn: '2026-05-01', due: '2026-05-10', stage: 1 });
  const b = card({ introducedOn: '2026-05-01', due: '2026-05-08', stage: 4 });
  const c = card({ introducedOn: '2026-05-01', due: '2026-05-11', stage: 1 });
  assert.deepEqual(C.dueCards([a, b, c, card()], T), [b, a]);
});
test('Abrufquote zählt nur echte Wiederholungen', () => {
  const r = (rating, stageBefore, day = '2026-05-10') => ({ rating, stageBefore, day });
  const x = C.retention([r('good', 0), r('again', 0), r('good', 2), r('hard', 1), r('easy', 3), r('again', 2), r('again', 2, '2026-01-01')], '2026-05-10');
  assert.deepEqual(x, { total: 4, ok: 3, rate: 0.75 });
  assert.equal(C.retention([], '2026-05-10').rate, null);
});
test('Serie verzeiht zwei Pausentage', () => {
  assert.equal(C.streak(['2026-05-10', '2026-05-07', '2026-05-06'], '2026-05-10'), 3);
  assert.equal(C.streak(['2026-05-10', '2026-05-06'], '2026-05-10'), 1);
  assert.equal(C.streak(['2026-05-07'], '2026-05-10'), 1);
  assert.equal(C.streak(['2026-05-06'], '2026-05-10'), 0);
  assert.equal(C.streak([], '2026-05-10'), 0);
});
test('Zeiten und Links', () => {
  assert.equal(C.parseTime('1:23,5'), 83.5);
  assert.equal(C.parseTime('83.5'), 83.5);
  assert.equal(C.parseTime(''), null);
  for (const x of ['1:75', 'abc', '-3']) assert.ok(Number.isNaN(C.parseTime(x)), x);
  for (const x of [0, 5, 59.9, 60, 83.5, 600]) assert.equal(C.parseTime(C.formatTime(x)), x);
  assert.equal(C.formatTime(59.97), '1:00');
  assert.equal(C.safeUrl('javascript:alert(1)'), null);
  assert.equal(C.safeUrl('http://a.de/x.mp3'), null);
  assert.equal(C.safeUrl(' https://a.de/x.mp3 '), 'https://a.de/x.mp3');
});

test('Tagesablauf: drei Schritte, Fortschritt je Tag', () => {
  const T = '2026-03-05', c = (id, f) => card({ id, ...f });
  const old = c('a', { introducedOn: '2026-03-01', due: T, stage: 1 }), later = c('b', { introducedOn: '2026-03-01', due: '2026-03-09', stage: 3 });
  const list = [old, later, c('n1', { createdAt: 1 }), c('n2', { createdAt: 2 }), c('n3', { createdAt: 3 })];
  let d = C.daySteps(list, [], S, T);
  assert.deepEqual([d.review.open, d.review.done, d.intro.open, d.intro.done], [1, 0, 2, 0], 'höchstens 2 neue');
  assert.deepEqual(C.speakCards(list, S, T).map((x) => x.id), ['a', 'b', 'n1', 'n2']);
  assert.deepEqual([d.speak.total, d.speak.complete], [4, false]);
  // Karte a gewusst, n1 kennengelernt aber noch offen, n2 gelernt
  Object.assign(old, { due: '2026-03-08', stage: 2 });
  Object.assign(list[2], { introducedOn: T, due: T }); Object.assign(list[3], { introducedOn: T, due: '2026-03-06', stage: 1 });
  d = C.daySteps(list, [{ cardId: 'a', day: T }, { cardId: 'n2', day: T }, { cardId: 'b', day: '2026-03-02' }], S, T, { spoken: ['a'], speak: 60 });
  assert.deepEqual([d.review.done, d.review.complete, d.intro.open, d.intro.done, d.intro.complete], [1, true, 1, 1, false]);
  assert.deepEqual([d.speak.done, d.speak.total, d.speak.complete], [1, 4, false], 'gleiche Sätze wie am Morgen');
  assert.equal(C.daySteps(list, [], S, T, { spoken: ['a'], speak: 12 * 60 }).speak.complete, true, '12 Minuten genügen');
  assert.equal(C.daySteps(list, [], S, T, { spoken: [], speak: 12 * 60 }).speak.complete, false, 'nur offen lassen zählt nicht');
  assert.equal(C.daySteps([], [], S, T).speak.complete, true);
});
