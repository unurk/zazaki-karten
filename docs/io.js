// Import/Export: JSON (vollständige Sicherung) und CSV (Texte für Tabellen).
import { newCard, clean, safeUrl, isDay, validCut, parseTime, formatTime, MAX_STAGE, DEFAULT_SETTINGS } from './core.js';

export const FORMAT = 'zazaki-karten';
const RATINGS = ['again', 'hard', 'good', 'easy'];
const ID = /^[\w-]{1,64}$/;

// ---------- CSV ----------
export const CSV_COLUMNS = ['id', 'deutsch', 'zazaki', 'aussprache', 'quelle', 'nutzungsrecht', 'grammatik', 'merkhilfe', 'hoer_link',
  'audio_link', 'audio_start', 'audio_ende', 'pausiert', 'audio_datei', 'stufe', 'faellig'];

export function toCsv(cards) {
  const q = (v) => (/[;"\n\r]|^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = cards.filter((c) => !c.placeholder).map((c) => [
    c.id, c.front, c.back, c.pron, c.source, { owned: 'besitz', free: 'frei' }[c.rights] || '', c.grammar, c.merkhilfe, c.hear,
    c.audioUrl, formatTime(c.audioStart), formatTime(c.audioEnd), c.paused ? 'ja' : '',
    c.audioName, String(c.stage), c.due]);
  // BOM + Semikolon: öffnet sich in Numbers und deutschem Excel korrekt.
  return '\uFEFF' + [CSV_COLUMNS, ...rows].map((r) => r.map((v) => q(String(v ?? ''))).join(';')).join('\r\n') + '\r\n';
}

export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const head = text.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, '');
  const sep = [';', '\t', ','].map((s) => [s, head.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (quoted) throw new Error('Die CSV-Datei hat ein nicht geschlossenes Anführungszeichen.');
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const rightsFrom = (s) => {
  s = clean(s).toLowerCase();
  return /^(besitz|owned|eigen)/.test(s) ? 'owned' : /^(frei|free|cc)/.test(s) ? 'free' : '';
};

/** Vergleicht CSV mit dem Bestand. Ändert nichts, sondern liefert einen Plan. */
export function planCsv(text, cards) {
  const rows = parseCsv(text);
  if (!rows.length) throw new Error('Die CSV-Datei ist leer.');
  const header = rows.shift().map((c) => clean(c).toLowerCase());
  if (!header.includes('deutsch') || !header.includes('zazaki')) {
    throw new Error('Die erste Zeile muss die Spalten „deutsch“ und „zazaki“ enthalten.');
  }
  const byId = new Map(cards.map((c) => [c.id, c]));
  const key = (f, b) => clean(f) + '\u0000' + clean(b);
  const seen = new Set(cards.filter((c) => !c.placeholder).map((c) => key(c.front, c.back)));
  const plan = { create: [], update: [], same: 0, skipped: [] };
  const base = Date.now();
  rows.forEach((r, i) => {
    const get = (name) => (header.includes(name) ? clean(r[header.indexOf(name)]) : undefined);
    const line = i + 2;
    const f = { front: get('deutsch'), back: get('zazaki') };
    if (!f.front) { plan.skipped.push(`Zeile ${line}: deutscher Satz fehlt`); return; }
    if (get('aussprache') !== undefined) f.pron = get('aussprache');
    if (get('merkhilfe') !== undefined) f.merkhilfe = get('merkhilfe');
    if (get('quelle') !== undefined) f.source = get('quelle');
    if (get('nutzungsrecht') !== undefined) f.rights = rightsFrom(get('nutzungsrecht'));
    if (get('grammatik') !== undefined) f.grammar = get('grammatik');
    if (get('pausiert') !== undefined) f.paused = /^(ja|1|true|x)$/i.test(get('pausiert'));
    const hasStart = get('audio_start') !== undefined, hasEnd = get('audio_ende') !== undefined;
    if (hasStart || hasEnd) {
      const prev = byId.get(get('id'));
      const start = hasStart ? parseTime(get('audio_start')) : prev?.audioStart ?? null;
      const end = hasEnd ? parseTime(get('audio_ende')) : prev?.audioEnd ?? null;
      if (Number.isNaN(start) || Number.isNaN(end) || !validCut(start, end)) plan.skipped.push(`Zeile ${line}: Audio-Ausschnitt ungültig, Satz ohne diese Zeiten übernommen`);
      else Object.assign(f, { audioStart: start, audioEnd: end });
    }
    const hear = get('hoer_link');
    if (hear !== undefined) {
      const url = hear && safeUrl(hear);
      if (url === null) plan.skipped.push(`Zeile ${line}: Hör-Link ignoriert (nur https erlaubt), Satz übernommen`);
      else f.hear = url;
    }
    const link = get('audio_link');
    if (link) {
      const url = safeUrl(link);
      if (url) Object.assign(f, { audioKind: 'link', audioUrl: url, audioId: '', audioName: '' });
      else plan.skipped.push(`Zeile ${line}: Link ignoriert (nur https erlaubt), Satz übernommen`);
    }
    const id = get('id');
    const old = id && byId.get(id);
    if (old) {
      if (Object.keys(f).every((k) => old[k] === f[k] || (!old[k] && f[k] === ''))) plan.same++;
      else plan.update.push({ ...old, ...f, placeholder: false, updatedAt: base });
      return;
    }
    if (seen.has(key(f.front, f.back))) { plan.same++; return; }
    seen.add(key(f.front, f.back));
    plan.create.push(newCard({ ...f, createdAt: base + i, ...(id && ID.test(id) ? { id } : {}) }));
  });
  return plan;
}

// ---------- JSON ----------
const B64 = 0x8000;
export function toBase64(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i += B64) s += String.fromCharCode(...b.subarray(i, i + B64));
  return btoa(s);
}
export const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

export function toJson({ cards, reviews, days, settings, audio }) {
  return JSON.stringify({
    format: FORMAT, version: 1, exportedAt: new Date().toISOString(), settings, cards, reviews, days,
    audio: audio.map((a) => ({ id: a.id, name: a.name, mime: a.mime, data: toBase64(a.buf) })),
  });
}

const num = (v, min, max, fallback) => (Number.isFinite(v) && v >= min && v <= max ? v : fallback);
const str = (v) => (typeof v === 'string' ? clean(v) : '');

export function sanitizeSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_SETTINGS;
  return {
    newPerDay: Math.round(num(s.newPerDay, 0, 20, d.newPerDay)),
    newDaysPerWeek: Math.round(num(s.newDaysPerWeek, 0, 7, d.newDaysPerWeek)),
    blockMinutes: Math.round(num(s.blockMinutes, 2, 60, d.blockMinutes)),
    speakMinutes: Math.round(num(s.speakMinutes, 2, 60, d.speakMinutes)),
    autoplay: typeof s.autoplay === 'boolean' ? s.autoplay : d.autoplay,
    showStreak: typeof s.showStreak === 'boolean' ? s.showStreak : d.showStreak,
    specialChars: typeof s.specialChars === 'string' ? s.specialChars.slice(0, 80) : d.specialChars,
  };
}

function sanitizeCard(raw, audioIds) {
  if (!raw || typeof raw !== 'object' || !ID.test(raw.id)) return null;
  const url = safeUrl(raw.audioUrl);
  const kind = raw.audioKind === 'file' && audioIds.has(raw.audioId) ? 'file' : raw.audioKind === 'link' && url ? 'link' : '';
  const started = isDay(raw.introducedOn) && isDay(raw.due);
  const c = newCard({
    id: raw.id, front: str(raw.front), back: str(raw.back), source: str(raw.source), grammar: str(raw.grammar),
    ...(typeof raw.pron === 'string' ? { pron: str(raw.pron) } : {}), // fehlt in alten Sicherungen
    ...(typeof raw.merkhilfe === 'string' ? { merkhilfe: str(raw.merkhilfe) } : {}),
    ...(typeof raw.hear === 'string' ? { hear: safeUrl(raw.hear) || '' } : {}),
    ...(num(raw.rev, 1, 1e6, 0) ? { rev: Math.floor(raw.rev) } : {}),
    rights: ['owned', 'free'].includes(raw.rights) ? raw.rights : '',
    audioKind: kind, audioId: kind === 'file' ? raw.audioId : '', audioName: kind === 'file' ? str(raw.audioName) : '',
    audioUrl: kind === 'link' ? url : '',
    audioStart: num(raw.audioStart, 0, 1e5, null), audioEnd: num(raw.audioEnd, 0, 1e5, null),
    placeholder: raw.placeholder === true, paused: raw.paused === true,
    stage: started ? Math.round(num(raw.stage, 0, MAX_STAGE, 0)) : 0,
    due: started ? raw.due : '', introducedOn: started ? raw.introducedOn : '',
    createdAt: num(raw.createdAt, 0, 1e15, Date.now()), updatedAt: num(raw.updatedAt, 0, 1e15, 0),
  });
  if (!validCut(c.audioStart, c.audioEnd)) c.audioStart = c.audioEnd = null;
  return c.front || c.back || c.placeholder ? c : null;
}

/** Prüft eine Sicherung streng und gibt nur bekannte, gültige Felder zurück. */
export function parseJson(text) {
  let raw;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('Die Datei ist kein gültiges JSON.'); }
  if (raw?.format !== FORMAT || !Array.isArray(raw.cards)) throw new Error('Das ist keine Sicherung dieser App.');
  if (raw.version > 1) throw new Error('Die Sicherung stammt aus einer neueren App-Version.');
  const list = (v) => (Array.isArray(v) ? v : []);
  const audio = [];
  for (const a of list(raw.audio)) {
    if (!a || !ID.test(a.id) || typeof a.data !== 'string' || !/^audio\/[\w.+-]+$/.test(a.mime)) continue;
    try { audio.push({ id: a.id, name: str(a.name), mime: a.mime, buf: fromBase64(a.data) }); } catch { /* defekte Datei auslassen */ }
  }
  const audioIds = new Set(audio.map((a) => a.id));
  const byId = new Map();
  for (const c of raw.cards) { const s = sanitizeCard(c, audioIds); if (s) byId.set(s.id, s); }
  return {
    cards: [...byId.values()], audio, dropped: raw.cards.length - byId.size,
    reviews: list(raw.reviews).filter((r) => r && ID.test(r.id) && ID.test(r.cardId) && isDay(r.day) && RATINGS.includes(r.rating))
      .map((r) => ({ id: r.id, cardId: r.cardId, day: r.day, ts: num(r.ts, 0, 1e15, 0), rating: r.rating,
        stageBefore: Math.round(num(r.stageBefore, 0, MAX_STAGE, 0)) })),
    days: list(raw.days).filter((d) => d && isDay(d.day))
      .map((d) => ({ day: d.day, seconds: num(d.seconds, 0, 86400, 0), cards: num(d.cards, 0, 1e5, 0),
        ...(num(d.speak, 1, 86400, 0) ? { speak: num(d.speak, 1, 86400, 0) } : {}),
        ...(list(d.spoken).length ? { spoken: list(d.spoken).filter((x) => ID.test(x)).slice(0, 5000) } : {}) })),
    settings: sanitizeSettings(raw.settings),
  };
}

/** Zusammenführen: je Karte gewinnt die zuletzt geänderte Fassung. */
export function planMerge(data, cards) {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const plan = { create: [], update: [], same: 0 };
  for (const c of data.cards) {
    const old = byId.get(c.id);
    if (!old) { if (!c.placeholder) plan.create.push(c); }
    else if (c.updatedAt > old.updatedAt) plan.update.push(c);
    else plan.same++;
  }
  return plan;
}

/** Tagesprotokolle zweier Geräte: jeweils der höhere Wert, geübte Sätze vereint. */
export const mergeDay = (a, b = {}) => ({
  day: a.day, seconds: Math.max(a.seconds, b.seconds || 0), cards: Math.max(a.cards, b.cards || 0),
  speak: Math.max(a.speak || 0, b.speak || 0), spoken: [...new Set([...(a.spoken || []), ...(b.spoken || [])])],
});
