// Reine Lernlogik ohne Browser-Abhängigkeiten (siehe tests/core.test.js).

// Stufe -> Tage bis zur nächsten Wiederholung. Das ist der ganze Algorithmus.
export const INTERVALS = [0, 1, 3, 7, 14, 30, 60, 120, 240];
export const MAX_STAGE = INTERVALS.length - 1;
export const SOLID_STAGE = 5; // ab 30 Tagen Abstand gilt eine Karte als gefestigt
export const REST_DAYS = 2; // so viele Pausentage am Stück unterbrechen die Serie nicht

export const DEFAULT_SETTINGS = {
  newPerDay: 2,
  newDaysPerWeek: 5,
  blockMinutes: 8, // Schritt 1 und 2: Wiederholen und neue Karten
  speakMinutes: 12, // Schritt 3: Anhören und Nachsprechen
  autoplay: true,
  showStreak: true,
  specialChars: 'ç ê ğ ı î ş û ü',
};

// ---------- Kalendertage als 'JJJJ-MM-TT' (lokale Zeit) ----------
export function dayOf(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}
const toUtc = (day) => Date.parse(day + 'T00:00:00Z');
export const addDays = (day, n) => new Date(toUtc(day) + n * 864e5).toISOString().slice(0, 10);
export const diffDays = (from, to) => Math.round((toUtc(to) - toUtc(from)) / 864e5);
export const weekStart = (day) => addDays(day, -((new Date(toUtc(day)).getUTCDay() + 6) % 7));
export const isDay = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(toUtc(s));

// ---------- Planung ----------
export function nextStage(stage, rating) {
  switch (rating) {
    case 'again': return 0;
    case 'hard': return Math.max(1, stage);
    case 'good': return Math.min(MAX_STAGE, stage + 1);
    case 'easy': return Math.min(MAX_STAGE, stage + 2);
    default: throw new Error('Unbekannte Bewertung: ' + rating);
  }
}
export function schedule(card, rating, today) {
  const stage = nextStage(card.stage, rating);
  return { stage, due: addDays(today, INTERVALS[stage]) };
}
export function intervalLabel(stage) {
  const d = INTERVALS[stage];
  if (d === 0) return 'gleich';
  return d === 1 ? '1 Tag' : `${d} Tage`;
}

// ---------- Karten ----------
export function newCard(fields = {}) {
  const now = Date.now();
  return {
    id: uid(), front: '', back: '', source: '', rights: '', grammar: '',
    audioKind: '', audioId: '', audioName: '', audioUrl: '', audioStart: null, audioEnd: null,
    placeholder: false, paused: false,
    stage: 0, due: '', introducedOn: '', createdAt: now, updatedAt: now,
    ...fields,
  };
}
export function uid() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// Dazu kommen optional `pron` (Aussprache-Hilfe), `hear` (Hör-Link) und `merkhilfe` (Eselsbrücke). Fehlt ein Feld ganz, wurde es nie gesetzt.
// Paketkarten tragen `rev`: den Paket-Stand, auf den sie schon gebracht wurden (siehe pack.js).

/** Was fehlt, damit die Karte gelernt werden darf? Leere Liste = vollständig. */
export function missing(card) {
  const m = [];
  if (!card.front.trim()) m.push('deutscher Satz');
  if (!card.back.trim()) m.push('Zazaki-Satz');
  if (!card.source.trim()) m.push('Quelle');
  if (!card.rights) m.push('Nutzungsrecht');
  return m;
}
export const isLearnable = (c) => !c.placeholder && !c.paused && missing(c).length === 0;

export function dueCards(cards, today) {
  return cards
    .filter((c) => isLearnable(c) && c.introducedOn && c.due <= today)
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.stage - b.stage));
}
/** Wie viele neue Karten sind heute noch vorgesehen? */
export function newBudget(cards, settings, today) {
  const start = weekStart(today);
  const introduced = cards.filter((c) => c.introducedOn && c.introducedOn >= start && c.introducedOn <= today);
  const days = new Set(introduced.map((c) => c.introducedOn));
  const usedToday = introduced.filter((c) => c.introducedOn === today).length;
  const restDay = !days.has(today) && days.size >= settings.newDaysPerWeek;
  return { count: restDay ? 0 : Math.max(0, settings.newPerDay - usedToday), restDay, daysUsed: days.size, usedToday };
}
export const waitingCards = (cards) =>
  cards.filter((c) => isLearnable(c) && !c.introducedOn).sort((a, b) => a.createdAt - b.createdAt);

// ---------- Tagesablauf ----------
/** Sätze für das heutige Nachsprechen: alle begonnenen, wackelige zuerst; am ersten Tag die ersten neuen. */
export function speakCards(cards, settings, today) {
  const known = cards.filter((c) => isLearnable(c) && c.introducedOn).sort((a, b) => a.stage - b.stage || a.createdAt - b.createdAt);
  return [...known, ...waitingCards(cards).slice(0, newBudget(cards, settings, today).count)];
}
/** Die drei Schritte des Tages mit Fortschritt. `complete` heißt: nichts mehr offen. */
export function daySteps(cards, reviews, settings, today, rec = {}) {
  const seen = new Set(reviews.filter((r) => r.day === today).map((r) => r.cardId));
  const ready = cards.filter((c) => isLearnable(c) && c.introducedOn);
  const step = (open, done, more = {}) => ({ open, done, total: open + done, complete: open === 0, ...more });
  const later = (c) => c.due > today;
  const old = ready.filter((c) => c.introducedOn < today), fresh = ready.filter((c) => c.introducedOn === today);
  const review = step(old.filter((c) => !later(c)).length, old.filter((c) => later(c) && seen.has(c.id)).length);
  const waiting = Math.min(newBudget(cards, settings, today).count, waitingCards(cards).length);
  const intro = step(fresh.filter((c) => !later(c)).length + waiting, fresh.filter(later).length);
  const set = speakCards(cards, settings, today), spoken = new Set(rec.spoken || []);
  const done = set.filter((c) => spoken.has(c.id)).length;
  const speak = step(set.length - done, done);
  speak.complete = set.length === 0 || done === set.length || (done > 0 && (rec.speak || 0) >= settings.speakMinutes * 60);
  return { review, intro, speak };
}

// ---------- Fortschritt ----------
/** Abrufquote: Anteil gewusster Wiederholungen an einem späteren Tag. Kennenlernen zählt nicht. */
export function retention(reviews, today, windowDays = 30) {
  const from = addDays(today, -(windowDays - 1));
  const rel = reviews.filter((r) => r.stageBefore >= 1 && r.day >= from && r.day <= today);
  const ok = rel.filter((r) => r.rating !== 'again').length;
  return { total: rel.length, ok, rate: rel.length ? ok / rel.length : null };
}
/** Lerntage in Folge; bis zu REST_DAYS Pausentage dazwischen sind frei. */
export function streak(days, today) {
  const sorted = [...new Set(days)].filter((d) => d <= today).sort().reverse();
  let n = 0;
  let prev = today;
  for (const d of sorted) {
    if (diffDays(d, prev) > REST_DAYS + 1) break;
    n++;
    prev = d;
  }
  return n;
}
export function groups(cards) {
  const own = cards.filter(isLearnable);
  const known = own.filter((c) => c.introducedOn);
  return [
    { label: 'Wartet', hint: 'noch nicht begonnen', n: own.length - known.length },
    { label: 'Frisch', hint: 'bis 3 Tage', n: known.filter((c) => c.stage <= 2).length },
    { label: 'Im Aufbau', hint: '7 bis 14 Tage', n: known.filter((c) => c.stage > 2 && c.stage < SOLID_STAGE).length },
    { label: 'Gefestigt', hint: 'ab 30 Tagen', n: known.filter((c) => c.stage >= SOLID_STAGE).length },
  ];
}

// ---------- Text & Links ----------
export const clean = (s) => String(s ?? '').normalize('NFC').replace(/\r\n?/g, '\n').trim();
export const fold = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');

/** Nur https-Links; alles andere wird abgelehnt (null). */
export function safeUrl(s) {
  try {
    const u = new URL(String(s).trim());
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}
/** Ein Ausschnitt braucht „Bis“ nach „Von“; ein leeres Ende heißt: bis zum Schluss. */
export const validCut = (start, end) => end === null || end > (start || 0);
/** '1:23,5' oder '83.5' -> Sekunden; leer -> null; ungültig -> NaN */
export function parseTime(s) {
  s = String(s ?? '').trim().replace(',', '.');
  if (!s) return null;
  const m = /^(?:(\d{1,3}):)?(\d{1,5}(?:\.\d+)?)$/.exec(s);
  if (!m || (m[1] !== undefined && Number(m[2]) >= 60)) return NaN;
  return Number(m[1] || 0) * 60 + Number(m[2]);
}
export function formatTime(sec) {
  if (sec === null || sec === undefined) return '';
  const t = Math.round(sec * 10) / 10;
  const min = Math.floor(t / 60);
  const rest = Math.round((t - min * 60) * 10) / 10;
  return `${min}:${rest < 10 ? '0' : ''}${String(rest).replace('.', ',')}`;
}
