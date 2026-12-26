import * as C from './core.js';
import * as db from './db.js';
import * as IO from './io.js';
import * as audio from './audio.js';
import * as mic from './record.js';
import { PACK, LEGEND, planPack, fillPack, isPackCard, isPackPron, packVoice, VOICE_CREDIT, hearInfo } from './pack.js';

// ---------- Zustand ----------
const S = { cards: new Map(), reviews: [], days: new Map(), settings: { ...C.DEFAULT_SETTINGS }, meta: {} };
const cards = () => [...S.cards.values()];
const today = () => C.dayOf();
const $main = document.getElementById('main');

async function load() {
  const [c, r, d, m] = await Promise.all([db.all('cards'), db.all('reviews'), db.all('days'), db.all('meta')]);
  S.cards = new Map(c.map((x) => [x.id, x]));
  const filled = fillPack(c);
  if (filled.length) {
    await db.write({ put: { cards: filled } });
    for (const x of filled) S.cards.set(x.id, x);
  }
  S.reviews = r;
  S.days = new Map(d.map((x) => [x.day, x]));
  S.meta = Object.fromEntries(m.map((x) => [x.key, x.value]));
  S.settings = IO.sanitizeSettings(S.meta.settings);
}
const setMeta = (key, value) => { S.meta[key] = value; return db.write({ put: { meta: [{ key, value }] } }); };

/** Entfernt Audiodateien und Aufnahmen, zu denen es keine Karte mehr gibt. Paketsätze lassen sich auch ohne Karte üben. */
async function sweepAudio() {
  const used = new Set(cards().map((c) => c.audioId));
  const orphan = (await db.keys('audio')).filter((k) => !used.has(k));
  const takes = (await db.keys('takes')).filter((k) => !S.cards.has(k) && !PACK.cards.some((p) => p.id === k));
  if (orphan.length || takes.length) await db.write({ del: { audio: orphan, takes } });
}

// ---------- Kleine Helfer ----------
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v; // bei textarea wirkt nur die Eigenschaft, nicht das Attribut
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
function icon(name) {
  const paths = {
    play: 'M8 5.5v13a.8.8 0 0 0 1.2.7l10.3-6.5a.8.8 0 0 0 0-1.4L9.2 4.8a.8.8 0 0 0-1.2.7z',
    pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
    mic: 'M12 3a3.2 3.2 0 0 0-3.2 3.2v5.3a3.2 3.2 0 0 0 6.4 0V6.2A3.2 3.2 0 0 0 12 3zM5.7 10.8a.9.9 0 0 0-.9.9 7.2 7.2 0 0 0 6.3 7.1V21h1.8v-2.2a7.2 7.2 0 0 0 6.3-7.1.9.9 0 0 0-1.8 0 5.400 5.400 0 0 1-10.8 0 .9.9 0 0 0-.9-.9z',
    stop: 'M7 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z',
    check: 'M9.5 17.3 4.7 12.5l1.5-1.5 3.3 3.3 8.3-8.3 1.5 1.5z',
  };
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 24 24" class="solid" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
  return t.content.firstChild;
}
const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: 'btn ' + cls, onclick }, label);

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2500 + msg.length * 40);
}
const fail = (e) => { console.warn(e); toast(e?.message || 'Das hat nicht geklappt.'); };

/** Dialog; liefert den Wert des gewählten Knopfs oder null. */
function dialog(title, body, buttons) {
  const d = document.getElementById('dialog');
  return new Promise((resolve) => {
    let result = null;
    const pick = (v) => { result = v; d.close(); };
    d.replaceChildren(h('div', { class: 'stack' }, h('h2', { id: 'dlg' }, title),
      typeof body === 'string' ? h('p', {}, body) : body,
      buttons.map(([label, value, cls]) => btn(label, () => pick(value), cls))));
    d.setAttribute('aria-labelledby', 'dlg');
    d.onclose = () => resolve(result);
    d.showModal();
  });
}
const confirmBox = (title, text, yes, cls = 'primary') => dialog(title, text, [[yes, true, cls], ['Abbrechen', null]]);

function seg(options, value, onchange, label) {
  const box = h('div', { class: 'seg', role: 'group', 'aria-label': label });
  const draw = () => box.replaceChildren(...options.map(([v, text]) =>
    h('button', { type: 'button', 'aria-pressed': String(v === value), onclick: () => { value = v; draw(); onchange(v); } }, text)));
  box.set = (v) => { value = v; draw(); };
  draw();
  return box;
}

const clipOf = (c) => c.audioKind && ({ kind: c.audioKind, id: c.audioId, url: c.audioUrl, start: c.audioStart, end: c.audioEnd });

/** Abspielknöpfe für einen Clip. getClip liefert ihn erst beim Antippen. */
function player(getClip, { slow = true } = {}) {
  const label = h('span', {}, 'Anhören');
  let playing = false;
  const main = h('button', { type: 'button', class: 'btn', onclick: () => (playing ? audio.pause() : start(1)) }, icon('play'), label);
  const state = (on) => {
    playing = on;
    main.firstChild.replaceWith(icon(on ? 'pause' : 'play'));
    label.textContent = on ? 'Pause' : 'Anhören';
  };
  const start = (rate, auto = false) => {
    const clip = getClip();
    if (!clip) return;
    if (clip.kind === 'link' && !navigator.onLine) { toast('Audio-Links brauchen Internet.'); return; }
    audio.play(clip, { rate, state }).catch((e) => {
      console.warn('Wiedergabe:', e.name, e.message);
      if (auto && e.name === 'NotAllowedError') return; // Gerät verlangt Antippen: Knopf „Anhören“ bleibt
      toast(clip.kind === 'link'
      ? 'Der Link lässt sich hier nicht direkt abspielen. Öffne ihn im Browser.'
      : 'Die Audiodatei lässt sich nicht abspielen.');
    });
  };
  const box = h('div', { class: 'row' }, main, slow && btn('Langsam', () => start(0.7), 'slim'));
  box.start = () => start(1, true);
  return box;
}
const openLink = (url, text = 'Im Browser öffnen') =>
  h('a', { class: 'link', href: url, target: '_blank', rel: 'noopener noreferrer' }, text);

// ---------- Heute ----------
const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
let updateReady = null;

function notices() {
  const out = [];
  if (updateReady) out.push(h('div', { class: 'note' }, 'Eine neue Version der App ist geladen. ',
    h('button', { class: 'link', type: 'button', onclick: () => updateReady.postMessage('aktualisieren') }, 'Jetzt aktualisieren')));
  if (isIos && !isInstalled) out.push(h('div', { class: 'note' },
    h('strong', {}, 'Zuerst auf den Home-Bildschirm legen'),
    h('p', {}, 'Tippe in Safari auf Teilen, dann auf „Zum Home-Bildschirm“. Lege Karten erst dort an: Safari und die installierte App speichern getrennt.')));
  const own = cards().filter((c) => !c.placeholder);
  if (own.length) {
    const since = S.meta.lastExport || Math.min(...own.map((c) => c.createdAt));
    if (Date.now() - since > 14 * 864e5) out.push(h('div', { class: 'note' },
      S.meta.lastExport ? 'Deine letzte Sicherung ist über zwei Wochen alt. ' : 'Du hast deine Karten noch nie gesichert. ',
      h('button', { class: 'link', type: 'button', onclick: exportJson }, 'Jetzt sichern')));
  }
  return out;
}

// ---------- Aussprache-Hilfe ----------
const LISTEN = 'Echte Aussprache hörst du zum Beispiel in Zone Ma oder im Zazakî Quiz.';
const legend = () => [
  h('dl', { class: 'legend' }, LEGEND.map(([sign, text]) => [h('dt', { class: 'zz' }, sign), h('dd', {}, text)])),
  h('p', { class: 'muted small' }, 'In den Hilfszeilen steht ɨ für den Laut ı und ʁ für den Laut ğ.'),
];
const pronLabel = (c) => (isPackPron(c) ? 'Aussprache-Hilfe nach Keskin-Alphabet, keine Aufnahme' : 'Aussprache-Hilfe, keine Aufnahme');
const hintBox = (c) => c.merkhilfe && h('div', { class: 'merk small' }, h('p', { class: 'muted' }, 'Merkhilfe'), h('p', { class: 'pre' }, c.merkhilfe));
const pronBox = (c) => c.pron && h('div', { class: 'pron' }, h('p', { class: 'muted small' }, pronLabel(c)), h('p', { class: 'pre say' }, c.pron),
  h('details', {}, h('summary', { class: 'link' }, 'Zeichen und Anhören'), legend(), h('p', { class: 'muted small' }, LISTEN)));

/** Hör-Link: nachrangig, öffnet außerhalb der App, wird nie vorab geladen oder eingebettet. */
const hearBox = (url) => url && h('div', { class: 'hear' },
  h('a', { class: 'link', href: url, target: '_blank', rel: 'noopener noreferrer', onclick: (e) => { if (!navigator.onLine) { e.preventDefault(); toast('Dafür brauchst du Internet.'); } } }, 'Echte Sprecher anhören'),
  h('p', { class: 'muted small' }, hearInfo(url)));

// ---------- Stimme und eigene Aufnahme ----------
const voices = new Map(); // Karte + Quelle → Promise mit den Clips, damit iOS beim Antippen sofort abspielt
function original(c) {
  const files = packVoice(c);
  const key = c.audioKind === 'file' ? [c.id, c.audioId, c.audioStart, c.audioEnd].join('|') : files?.normal;
  if (!key) return Promise.resolve(null);
  if (!voices.has(key)) {
    const p = audio.loadOriginal(c, files).catch(() => null);
    voices.set(key, p);
    p.then((o) => { if (!o) voices.delete(key); }); // fehlende Datei beim nächsten Mal neu versuchen
  }
  return voices.get(key);
}
/** Knopf, der Clips nacheinander abspielt; erneutes Antippen hält an. getClips liefert null, wenn nichts da ist. */
function soundBtn(label, getClips, cls = '') {
  let on = false;
  const b = h('button', { type: 'button', class: 'btn ' + cls, onclick: () => {
    if (on) { audio.pause(); return; }
    if (mic.recording()) return;
    const go = (clips) => clips && audio.playAll(clips, { state }).catch((e) => { console.warn('Wiedergabe:', e.name, e.message); toast('Das lässt sich gerade nicht abspielen. Tippe noch einmal.'); });
    const clips = getClips();
    if (clips instanceof Promise) clips.then((x) => { if (b.isConnected) go(x); }); else go(clips);
  } }, icon('play'), h('span', {}, label));
  const state = (v) => { on = v; b.firstChild.replaceWith(icon(v ? 'pause' : 'play')); b.classList.toggle('on', v); };
  return b;
}
/** „Anhören“ (langsam) und „Originaltempo“. */
function voiceBox(c) {
  if (c.audioKind !== 'file' && !packVoice(c)) return null;
  let ready = null;
  const box = h('div', { class: 'voice' });
  const clips = (k) => () => (ready ? [ready[k]] : original(c).then((o) => o && [o[k]]));
  const slow = soundBtn('Anhören', clips('slow'), 'tint'), normal = soundBtn('Originaltempo', clips('normal'));
  slow.setAttribute('aria-label', 'Anhören, langsam');
  box.append(h('div', { class: 'two' }, slow, normal));
  if (c.audioKind !== 'file') box.append(h('p', { class: 'muted small' }, VOICE_CREDIT));
  original(c).then((o) => {
    ready = o;
    if (!o) box.replaceChildren(h('p', { class: 'muted small' }, navigator.onLine ? 'Die Stimme zu diesem Satz fehlt noch. Aufnehmen und anhören kannst du dich trotzdem.' : 'Die Stimme zu diesem Satz ist noch nicht geladen. Öffne die App einmal mit Internet.'));
  });
  box.start = async () => { const o = await original(c); if (o && box.isConnected && !mic.recording()) audio.playAll([o.slow], {}).catch(() => {}); };
  return box;
}

const spokenToday = (id) => Boolean(S.days.get(today())?.spoken?.includes(id));
async function markSpoken(id) {
  if (spokenToday(id)) return;
  const day = today(), rec = { day, seconds: 0, cards: 0, ...S.days.get(day) };
  rec.spoken = [...(rec.spoken || []), id];
  S.days.set(day, rec);
  await db.write({ put: { days: [rec] } });
}
/** Aufnehmen, anhören, vergleichen, wiederholen, löschen. Die Aufnahme bleibt auf dem Gerät. */
function recordBox(c, onSpoken = () => {}) {
  const box = h('div', { class: 'rec' }), msg = h('p', { class: 'note', role: 'status', hidden: true });
  let take = null, orig = null, ticker = 0;
  const say = (t) => { msg.textContent = t; msg.hidden = !t; };
  const load = (rec) => { if (take) audio.free(take); take = rec ? audio.fromBuffer(rec.buf, rec.mime) : null; };
  const spoken = () => markSpoken(c.id).then(onSpoken).catch(fail);
  const micBtn = (label, cls) => h('button', { type: 'button', class: 'btn ' + cls, onclick: record }, icon('mic'), h('span', {}, label));

  function idle() {
    clearInterval(ticker);
    box.replaceChildren(...(take ? [
      h('div', { class: 'two' }, soundBtn('Meine Aufnahme', () => [take]), micBtn('Neu aufnehmen', '')),
      orig && soundBtn('Vergleich: Original → Ich', () => [orig.normal, take], 'tint'),
      h('button', { type: 'button', class: 'link', onclick: () => remove().catch(fail) }, 'Aufnahme löschen'),
    ] : [micBtn('Nachsprechen aufnehmen', '')]).filter(Boolean), msg);
  }
  async function record(e) {
    e.currentTarget.disabled = true;
    say('');
    audio.stop();
    try {
      if (!(await mic.start(done))) return;
    } catch (err) {
      console.warn('Mikrofon:', err.name, err.message);
      idle();
      say(mic.explain(err));
      msg.append(h('button', { type: 'button', class: 'link', onclick: () => { say('Gut gemacht. Der Satz zählt für heute als geübt.'); spoken(); } }, 'Ohne Aufnahme laut nachgesprochen'));
      return;
    }
    if (!box.isConnected) { mic.cancel(); return; }
    const from = Date.now(), time = h('span', { class: 'time' }, '0:00');
    ticker = setInterval(() => { time.textContent = C.formatTime(Math.floor((Date.now() - from) / 1000)); if (!box.isConnected) clearInterval(ticker); }, 250);
    const stop = h('button', { type: 'button', class: 'btn live', onclick: () => mic.stop() }, icon('stop'), h('span', {}, 'Aufnahme stoppen'), time);
    box.replaceChildren(stop, h('p', { class: 'muted small' }, 'Sprich jetzt. Die Aufnahme bleibt auf diesem Gerät.'), msg);
    stop.focus();
  }
  async function done(blob) {
    clearInterval(ticker);
    try {
      if (!blob.size) { idle(); say('Es wurde nichts aufgenommen. Versuche es noch einmal.'); return; }
      const rec = { cardId: c.id, mime: blob.type, buf: await blob.arrayBuffer(), createdAt: Date.now() };
      load(rec);
      idle();
      spoken();
      await db.write({ put: { takes: [rec] } });
    } catch (e) { idle(); say(e?.name === 'QuotaExceededError' ? 'Der Speicher ist voll. Du kannst die Aufnahme jetzt anhören, sie wird aber nicht behalten.' : 'Die Aufnahme ließ sich nicht speichern.'); }
  }
  async function remove() {
    audio.stop();
    await db.write({ del: { takes: [c.id] } });
    load(null);
    idle();
    say('Aufnahme gelöscht.');
  }
  idle();
  original(c).then((o) => { orig = o; if (o && take && !mic.recording()) idle(); });
  db.get('takes', c.id).then((rec) => { if (rec && !take && !mic.recording()) { load(rec); idle(); } }).catch(console.error);
  return box;
}

// ---------- Kartenpaket ----------
const PACK_KEY = 'paket-' + PACK.id;
async function loadPack(button) {
  button.disabled = true;
  try {
    await load(); // frischer Stand, falls die App noch woanders offen ist
    const add = planPack(cards());
    await db.write({ put: { cards: add, meta: [{ key: PACK_KEY, value: true }] } });
    await load(); render();
    navigator.storage?.persist?.().catch(() => {});
    const had = PACK.cards.length - add.length;
    toast(!add.length ? 'Alle Karten des Pakets sind schon da.'
      : `${n(add.length, 'Karte', 'Karten')} geladen.${had ? ` ${had} ${had === 1 ? 'war' : 'waren'} schon da.` : ''}`);
  } catch (e) { button.disabled = false; fail(e); }
}
function packBox(cls = '') {
  const open = planPack(cards()).length, all = PACK.cards.length;
  const label = S.meta[PACK_KEY] || open < all ? `${n(open, 'fehlende Karte', 'fehlende Karten')} laden` : `${PACK.title} laden`;
  return [
    h('p', { class: 'muted' }, `${all} Sätze zum Begrüßen und Kennenlernen. Quelle: ${PACK.source}.`),
    open ? btn(label, (e) => loadPack(e.currentTarget), cls) : h('p', {}, `Alle ${all} Karten sind in deinem Deck.`),
    open > 0 && h('p', { class: 'muted small' }, 'Deine eigenen Karten und dein Lernstand bleiben, wie sie sind.'),
  ];
}

/** Tagesablauf: 8 Minuten für Schritt 1 und 2, 12 Minuten für Schritt 3 (beides einstellbar). */
function dayPanel(steps, restLine, soFar) {
  const { review, intro, speak } = steps, a = S.settings.blockMinutes, b = S.settings.speakMinutes;
  const first = { open: review.open + intro.open, done: review.done + intro.done };
  const share = (s) => (s.complete ?? !s.open) ? 1 : s.done / (s.done + s.open);
  const doneSteps = [review, intro, speak].filter((s) => s.complete).length;
  const part = (minutes, value) => { const i = h('i'), box = h('div', {}, i); box.style.flexGrow = minutes; i.style.width = value * 100 + '%'; return box; };
  const row = (nr, title, s, text) => h('li', { class: s.complete ? 'done' : '' },
    h('span', { class: 'nr', 'aria-hidden': 'true' }, s.complete ? icon('check') : nr), h('div', {}, h('strong', {}, title), h('div', { class: 'muted small' }, text)),
    s.complete && h('span', { class: 'sr' }, 'erledigt'));
  const all = doneSteps === 3, none = !review.total && !intro.total && !speak.total;
  return h('div', { class: 'panel stack' },
    h('div', { class: 'row between' }, h('h2', {}, all ? (none ? 'Heute ist nichts fällig' : 'Für heute ist alles erledigt') : `Dein Tag: ${a} + ${b} Minuten`), h('span', { class: 'muted small' }, `${doneSteps} von 3`)),
    h('div', { class: 'day', role: 'img', 'aria-label': `${doneSteps} von 3 Schritten erledigt` }, part(a, share(first)), part(b, share(speak))),
    h('ol', { class: 'steps' },
      row(1, 'Wiederholen', review, review.total ? (review.open ? `${review.open} fällig` : `${n(review.done, 'Karte', 'Karten')} wiederholt`) : 'Heute ist nichts fällig'),
      row(2, 'Neue Karten', intro, intro.total ? (intro.open ? `${intro.open} neu` : `${n(intro.done, 'Satz', 'Sätze')} gelernt`) : 'Heute keine neuen'),
      row(3, 'Anhören & Nachsprechen', speak, speak.total ? `${speak.done} von ${n(speak.total, 'Satz', 'Sätzen')} geübt` : 'Sobald du die ersten Sätze gelernt hast')),
    restLine && h('p', { class: 'muted small' }, restLine),
    first.open > 0 ? h('a', { class: 'btn primary', href: '#/lernen/block' }, review.open ? `Wiederholen starten (${a} Min.)` : `Neue Karten starten (${a} Min.)`)
      : speak.total > 0 && h('a', { class: speak.complete ? 'btn' : 'btn primary', href: '#/sprechen/heute' }, speak.complete ? 'Noch einmal nachsprechen' : `Nachsprechen starten (${b} Min.)`),
    first.open > 0 && h('a', { class: 'btn', href: '#/lernen/frei' }, 'Ohne Zeitlimit lernen'),
    soFar && h('p', { class: 'muted small' }, soFar));
}

function viewToday() {
  const t = today(), list = cards();
  const own = list.filter((c) => !c.placeholder);
  const budget = C.newBudget(list, S.settings, t), waiting = C.waitingCards(list);
  const open = own.filter((c) => C.missing(c).length).length;
  const todays = S.reviews.filter((r) => r.day === t).length;
  const minutes = Math.round((S.days.get(t)?.seconds || 0) / 60);

  const offer = !S.meta[PACK_KEY] && planPack(list).length > 0;
  const pack = offer && h('div', { class: 'panel stack' }, h('h2', {}, PACK.title), packBox(own.length ? '' : 'primary'));

  let main;
  if (!own.length) {
    main = h('div', { class: 'panel stack' },
      h('h2', {}, 'Dein Deck ist noch leer'),
      h('p', { class: 'muted' }, 'Lade das Kartenpaket oder trage einen eigenen Satz ein, aus einer Quelle, die du besitzt oder die frei lizenziert ist.'),
      h('a', { class: offer ? 'btn' : 'btn primary', href: '#/karte/neu' }, 'Erste Karte anlegen'));
  } else {
    main = dayPanel(C.daySteps(list, S.reviews, S.settings, t, S.days.get(t)),
      budget.restDay && waiting.length > 0 && `Diese Woche gab es schon an ${n(budget.daysUsed, 'Tag', 'Tagen')} neue Karten. Heute wiederholst du nur.`,
      (todays > 0 || minutes > 0) && `Heute bisher: ${n(todays, 'Abruf', 'Abrufe')}, ${minutes < 1 ? 'unter 1 Minute' : n(minutes, 'Minute', 'Minuten')}`);
  }

  const learned = [...S.days.values()].filter((d) => d.cards > 0 || d.spoken?.length).map((d) => d.day);
  const set = new Set(learned), mon = C.weekStart(t);
  const week = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((name, i) => {
    const d = C.addDays(mon, i), done = set.has(d);
    return h('li', { class: `${done ? 'done' : ''} ${d === t ? 'today' : ''}`, 'aria-label': `${name}${done ? ', gelernt' : ''}` }, h('i'), name);
  });
  const run = C.streak(learned, t), ret = C.retention(S.reviews, t), groups = C.groups(list);
  const max = Math.max(1, ...groups.map((g) => g.n));

  return [
    h('header', {}, h('h1', {}, 'Heute'), h('p', { class: 'muted' }, new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }))),
    h('div', { class: 'stack' }, notices(), own.length ? [main, pack] : [pack, main],
      open > 0 && h('a', { class: 'link', href: '#/karten/offen' }, `${n(open, 'Karte ist', 'Karten sind')} noch unvollständig`)),
    h('section', { class: 'section stack' }, h('h2', {}, 'Diese Woche'), h('ul', { class: 'week' }, week),
      h('p', { class: 'muted small' }, `${n(learned.length, 'Lerntag', 'Lerntage')} insgesamt.`,
        S.settings.showStreak && run > 1 ? ` Aktuelle Serie: ${run} Lerntage. Bis zu ${C.REST_DAYS} Pausentage am Stück zählen nicht dagegen.` : '')),
    own.length > 0 && h('section', { class: 'section stack' }, h('h2', {}, 'Fortschritt'),
      h('div', {}, h('p', {}, h('strong', {}, ret.total ? `Abrufquote ${Math.round(ret.rate * 100)} %` : 'Abrufquote: noch keine Daten')),
        h('p', { class: 'muted small' }, ret.total ? `${ret.ok} von ${ret.total} Wiederholungen gewusst, letzte 30 Tage` : 'Sie erscheint, sobald du Karten an einem späteren Tag wiederholst.')),
      h('div', { class: 'bars' }, groups.map((g) => {
        const fill = h('i', { class: 'fill' });
        fill.style.width = (g.n / max) * 100 + '%';
        return [h('span', {}, g.label, h('small', {}, g.hint)), h('div', { class: 'track' }, fill), h('b', {}, g.n)];
      }))),
  ];
}

// ---------- Sprechen ----------
/** Alle Paketsätze (in der Fassung des Nutzers, falls geladen), danach eigene vollständige Karten. */
function speakList() {
  const list = cards(), text = (c) => C.fold(c.back);
  const pack = PACK.cards.map((p) => S.cards.get(p.id) || list.find((c) => text(c) === text(p)) || p);
  const ids = new Set(pack.map((c) => c.id));
  return { pack, own: list.filter((c) => !ids.has(c.id) && C.isLearnable(c)).sort((a, b) => a.createdAt - b.createdAt) };
}
let practice = null; // { timer, unsaved } misst die Sprechzeit
function savePractice() {
  if (!practice?.unsaved) return;
  const day = today(), rec = { day, seconds: 0, cards: 0, ...S.days.get(day) };
  rec.seconds += practice.unsaved;
  rec.speak = (rec.speak || 0) + practice.unsaved;
  practice.unsaved = 0;
  S.days.set(day, rec);
  db.write({ put: { days: [rec] } }).catch(console.error);
}
function endPractice() {
  if (!practice) return;
  clearInterval(practice.timer);
  savePractice();
  practice = null;
}
function startPractice(tick = () => {}) {
  practice = { unsaved: 0, timer: setInterval(() => { if (!document.hidden) { practice.unsaved++; tick(); } }, 1000) };
}

function viewSpeak(arg) {
  const { pack, own } = speakList();
  if (arg === 'heute') return speakRound();
  if (arg) {
    const all = [...pack, ...own], i = all.findIndex((c) => c.id === arg);
    if (i < 0) { location.replace('#/sprechen'); return []; }
    startPractice();
    const next = all[i + 1];
    return [h('div', { class: 'session' },
      h('div', { class: 'row between' }, h('a', { class: 'link', href: '#/sprechen' }, 'Alle Sätze'), h('span', { class: 'muted small' }, `Satz ${i + 1} von ${all.length}`)),
      speakFace(all[i]),
      next ? h('a', { class: 'btn primary', href: '#/sprechen/' + next.id }, 'Nächster Satz') : h('a', { class: 'btn primary', href: '#/sprechen' }, 'Fertig'))];
  }
  const done = pack.filter((c) => spokenToday(c.id)).length;
  const row = (c) => { const ok = spokenToday(c.id); return h('li', {}, h('a', { class: 'item speak' + (ok ? ' done' : ''), href: '#/sprechen/' + c.id },
    h('span', { class: 'nr', 'aria-hidden': 'true' }, ok ? icon('check') : icon('mic')),
    h('div', {}, h('div', { class: 'zz', lang: 'kiu' }, c.back), h('div', { class: 'muted small' }, c.front)),
    h('span', { class: 'sr' }, ok ? 'heute geübt' : 'heute noch nicht geübt'))); };
  const fill = h('i');
  fill.style.width = (done / pack.length) * 100 + '%';
  return [
    h('header', {}, h('h1', {}, 'Sprechen'), h('p', { class: 'muted' }, 'Anhören, nachsprechen, vergleichen. Deine Aufnahmen bleiben auf diesem Gerät.')),
    h('div', { class: 'stack' },
      h('p', {}, h('strong', {}, `Heute geübt: ${done} von ${pack.length}`)), h('div', { class: 'meter', role: 'presentation' }, fill),
      h('ul', { class: 'list' }, pack.map(row)),
      own.length > 0 && [h('h2', {}, 'Eigene Karten'), h('ul', { class: 'list' }, own.map(row))].flat()),
  ];
}
function speakFace(c, onSpoken) {
  const mark = h('p', { class: 'small' });
  const draw = () => { mark.replaceChildren(spokenToday(c.id) ? h('span', { class: 'tag ok' }, 'Heute geübt') : h('span', { class: 'tag' }, 'Heute noch nicht geübt')); onSpoken?.(); };
  const clip = c.audioKind === 'link' && clipOf(c);
  draw();
  return h('div', { class: 'face' }, zazaki(c), de(c, 'minor'), pronBox(c), voiceBox(c), clip && player(() => clip), recordBox(c, draw), mark, hearBox(c.hear));
}
/** Schritt 3 des Tages: ein Satz nach dem anderen, noch nicht geübte zuerst. */
function speakRound() {
  const set = C.speakCards(cards(), S.settings, today());
  if (!set.length) { location.replace('#/sprechen'); return []; }
  const limit = S.settings.speakMinutes * 60;
  const root = h('div', { class: 'session' }), info = h('span', { class: 'muted small' }), fill = h('i'), body = h('div', { class: 'session-body' });
  let queue = [], elapsed = 0, free = false, seen = 0;
  const open = () => set.filter((c) => !spokenToday(c.id));
  startPractice(() => { elapsed++; fill.style.width = Math.min(100, (elapsed / limit) * 100) + '%'; });
  root.append(h('div', { class: 'row between' }, h('a', { class: 'link', href: '#/heute' }, 'Beenden'), info), h('div', { class: 'meter', role: 'presentation' }, fill), body);
  const put = (...kids) => { audio.stop(); mic.cancel(); body.replaceChildren(...kids); scrollTo(0, 0); };
  const next = () => {
    const over = elapsed >= limit && !free;
    if (!queue.length || over) {
      const left = open().length;
      info.textContent = '';
      savePractice();
      put(h('div', { class: 'face' }, h('h1', {}, over && left ? `${S.settings.speakMinutes} Minuten sind um` : left ? 'Runde fertig' : 'Alle Sätze nachgesprochen'),
        h('p', { class: 'muted' }, left ? `${set.length - left} von ${set.length} Sätzen sind heute geübt.${over ? ' Der Rest hat Zeit.' : ' Bei den übrigen fehlt noch eine Aufnahme.'}` : `Heute geübt: ${n(set.length, 'Satz', 'Sätze')}.`)),
      h('div', { class: 'stack' }, btn('Zur Übersicht', () => location.replace('#/heute'), 'primary'), btn('Noch eine Runde', () => { free = true; begin(); })));
      return;
    }
    const c = queue.shift();
    seen++;
    info.textContent = `Satz ${seen} von ${seen + queue.length}`;
    put(speakFace(c), btn(queue.length ? 'Nächster Satz' : 'Fertig', next, 'primary'));
  };
  const begin = () => { queue = open().length ? open() : [...set]; seen = 0; next(); };
  begin();
  return [root];
}

// ---------- Kartenliste ----------
let query = '';
function viewCards(filter = 'alle') {
  const list = cards();
  const own = list.filter((c) => !c.placeholder);
  const filters = [
    ['alle', 'Alle', () => true],
    ['offen', 'Unvollständig', (c) => !c.placeholder && C.missing(c).length],
    ['ohne-audio', 'Ohne Audio', (c) => !c.placeholder && !c.audioKind],
    ['pausiert', 'Pausiert', (c) => c.paused],
  ];
  const active = filters.find((f) => f[0] === filter) || filters[0];
  const box = h('div');
  const draw = () => {
    const q = C.fold(query.trim());
    const hits = list.filter(active[2])
      .filter((c) => !q || C.fold([c.front, c.back, c.pron || '', c.merkhilfe || '', c.source, c.grammar].join(' ')).includes(q))
      .sort((a, b) => a.placeholder - b.placeholder || b.createdAt - a.createdAt);
    box.replaceChildren(hits.length ? h('ul', { class: 'list' }, hits.map((c) => h('li', {}, cardRow(c))))
      : h('p', { class: 'muted' }, q ? 'Keine Karte passt zur Suche.' : 'Hier ist gerade nichts.'));
  };
  draw();
  return [
    h('header', { class: 'row between' }, h('h1', {}, 'Karten'), h('a', { class: 'btn primary slim', href: '#/karte/neu' }, 'Neue Karte')),
    h('div', { class: 'stack' },
      h('p', { class: 'muted' }, n(own.length, 'eigene Karte', 'eigene Karten')),
      own.length > 5 && h('input', { type: 'search', value: query, placeholder: 'Suchen', 'aria-label': 'Karten durchsuchen', oninput: (e) => { query = e.target.value; draw(); } }),
      h('div', { class: 'chips' }, filters.map(([id, label, fn]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(id === active[0]),
        onclick: () => location.replace('#/karten/' + id) }, `${label} ${list.filter(fn).length}`))),
      box),
  ];
}
function cardRow(c) {
  if (c.placeholder) return h('a', { class: 'item', href: '#/karte/' + c.id },
    h('span', { class: 'tag warn' }, 'Beispiel-Platzhalter'), h('div', {}, `Thema: ${c.front}`),
    h('div', { class: 'muted small' }, 'Antippen und durch einen Satz aus deiner Quelle ersetzen'));
  const miss = C.missing(c);
  const status = c.paused ? 'Pausiert' : miss.length ? null : !c.introducedOn ? 'Wartet'
    : c.due <= today() ? 'Heute fällig' : `In ${n(C.diffDays(today(), c.due), 'Tag', 'Tagen')}`;
  return h('a', { class: 'item', href: '#/karte/' + c.id },
    h('div', {}, c.front || '(ohne deutschen Satz)'),
    c.back && h('div', { class: 'zz', lang: 'kiu' }, c.back),
    c.pron && h('div', { class: 'small', 'aria-label': 'Aussprache-Hilfe: ' + c.pron }, c.pron),
    h('div', { class: 'muted small' }, miss.length ? h('span', { class: 'tag warn' }, 'Fehlt: ' + miss.join(', ')) : status,
      c.audioKind ? (c.audioKind === 'file' ? ' · Audiodatei' : ' · Audio-Link') : '', c.hear ? ' · Hör-Link' : ''));
}

// ---------- Karte bearbeiten ----------
let guard = null; // () => true, solange ungespeicherte Änderungen offen sind

function viewEdit(id) {
  const isNew = id === 'neu';
  const old = isNew ? C.newCard() : S.cards.get(id);
  if (!old) { location.replace('#/karten'); return []; }
  const d = { ...old };
  if (old.placeholder) { d.front = ''; d.back = ''; }
  let rec = null; // neu gewählte Audiodatei
  let dirty = false;
  const touch = () => { dirty = true; };
  guard = () => dirty;

  const text = (key, props) => h('textarea', { id: 'f-' + key, value: d[key], rows: '2', ...props, oninput: (e) => { d[key] = e.target.value; touch(); } });
  const zz = { class: 'zz', lang: 'kiu', autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off', spellcheck: 'false' };
  const front = text('front', { placeholder: old.placeholder ? `Deutscher Satz zum Thema ${old.front}` : 'Was willst du sagen können?' });
  const back = text('back', { ...zz, placeholder: 'Genau so, wie es in der Quelle steht' });
  const keys = h('div', { class: 'keys', 'aria-label': 'Sonderzeichen' }, S.settings.specialChars.split(/\s+/).filter(Boolean).map((ch) =>
    h('button', { type: 'button', 'aria-label': `${ch} einfügen`, onpointerdown: (e) => e.preventDefault(), onclick: () => {
      back.setRangeText(ch, back.selectionStart, back.selectionEnd, 'end');
      d.back = back.value; touch(); back.focus();
    } }, ch)));

  const pron = text('pron', { ...zz, class: '', placeholder: 'So, wie du den Satz auf Deutsch lesen würdest' });

  const merkhilfe = text('merkhilfe', { placeholder: 'Womit merkst du dir den Satz?' });

  const hear = h('input', { type: 'url', id: 'f-hear', value: d.hear, placeholder: 'https://…', autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off', oninput: () => { d.hear = hear.value; touch(); drawHear(); } });
  const hearOpen = h('div');
  const drawHear = () => { const u = C.safeUrl(hear.value); hearOpen.replaceChildren(...(u ? [hearBox(u)] : [])); };
  drawHear();

  // Audio
  const audioBox = h('div', { class: 'stack' });
  let clip = null;
  const getClip = () => {
    const start = C.parseTime(from.value), end = C.parseTime(to.value);
    if (d.audioKind === 'file' && clip) { clip.start = start || null; clip.end = end || null; return clip; }
    if (d.audioKind === 'link') {
      const url = C.safeUrl(link.value);
      if (!url) { toast('Der Link muss mit https:// beginnen.'); return null; }
      return { kind: 'link', url, start: start || null, end: end || null };
    }
    return null;
  };
  const time = (key) => h('input', { type: 'text', id: 'f-' + key, value: C.formatTime(d[key]), placeholder: 'z. B. 0:12,5', autocomplete: 'off', oninput: touch });
  const from = time('audioStart'), to = time('audioEnd');
  const link = h('input', { type: 'url', value: d.audioUrl, placeholder: 'https://…', 'aria-label': 'Audio-Link', autocapitalize: 'off', autocorrect: 'off', oninput: () => { d.audioUrl = link.value; touch(); drawOpen(); } });
  const openBox = h('div');
  const drawOpen = () => { const u = C.safeUrl(link.value); openBox.replaceChildren(...(u ? [openLink(u, 'Link im Browser öffnen')] : [])); };
  const file = h('input', { type: 'file', accept: audio.ACCEPT, hidden: true, onchange: async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    try {
      rec = await audio.readFile(f);
      d.audioId = rec.id; d.audioName = rec.name;
      touch(); await loadClip(); drawAudio();
    } catch (e) { fail(e); }
  } });
  const loadClip = async () => {
    clip = d.audioId ? { kind: 'file', id: d.audioId, rec } : null;
    if (clip) await audio.prepare(clip);
  };
  const cut = h('details', { open: d.audioStart !== null || d.audioEnd !== null },
    h('summary', { class: 'link' }, 'Nur einen Ausschnitt abspielen'),
    h('div', { class: 'two' }, h('div', {}, h('label', { for: 'f-audioStart' }, 'Von'), from), h('div', {}, h('label', { for: 'f-audioEnd' }, 'Bis'), to)),
    h('p', { class: 'muted small hint' }, 'Minuten:Sekunden. Praktisch, wenn eine Datei viele Sätze enthält.'));
  const drawAudio = () => {
    const kids = [];
    if (d.audioKind === 'file') {
      kids.push(d.audioId && h('p', {}, d.audioName), d.audioId && player(getClip),
        btn(d.audioId ? 'Andere Datei wählen' : 'Audiodatei wählen', () => file.click()), file, d.audioId && cut,
        h('p', { class: 'muted small' }, 'Die Datei wird auf dem iPhone gespeichert und läuft offline.'));
    } else if (d.audioKind === 'link') {
      drawOpen();
      kids.push(link, player(getClip), openBox, cut,
        h('p', { class: 'muted small' }, 'Direkte Audio-Links (etwa .mp3) spielt die App ab, andere Seiten öffnest du im Browser. Braucht Internet; beim Abspielen sieht der fremde Server deine Anfrage.'));
    }
    audioBox.replaceChildren(...kids.filter(Boolean));
  };
  if (d.audioKind === 'file') loadClip();
  drawAudio();

  // Quelle
  const source = h('input', { type: 'text', id: 'f-source', value: d.source, placeholder: 'Titel, Autor, Seite oder Webseite', autocomplete: 'off', oninput: () => { d.source = source.value; touch(); } });
  const rights = seg([['owned', 'Besitze ich rechtmäßig'], ['free', 'Frei lizenziert']], d.rights, (v) => { d.rights = v; touch(); }, 'Nutzungsrecht');
  const recent = new Map();
  for (const c of cards().sort((a, b) => b.updatedAt - a.updatedAt)) if (c.source && !recent.has(c.source) && recent.size < 4) recent.set(c.source, c.rights);
  recent.delete(d.source);
  const grammar = text('grammar', { placeholder: 'Was fällt dir an der Form auf?' });

  async function save() {
    const start = C.parseTime(from.value), end = C.parseTime(to.value);
    const next = { ...old, front: C.clean(d.front), back: C.clean(d.back), pron: C.clean(d.pron), merkhilfe: C.clean(d.merkhilfe), source: C.clean(d.source), rights: d.rights, grammar: C.clean(d.grammar), paused: d.paused,
      audioKind: '', audioId: '', audioName: '', audioUrl: '', audioStart: null, audioEnd: null, placeholder: false, updatedAt: Date.now() };
    if (!next.front) { toast('Der deutsche Satz fehlt noch.'); front.focus(); return; }
    if (isPackCard(next)) next.rev = PACK.rev; // ab jetzt gilt die Fassung des Nutzers
    next.hear = '';
    if (hear.value.trim()) {
      next.hear = C.safeUrl(hear.value);
      if (!next.hear) { toast('Der Hör-Link muss mit https:// beginnen.'); hear.focus(); return; }
    }
    if (d.audioKind === 'file' && d.audioId) Object.assign(next, { audioKind: 'file', audioId: d.audioId, audioName: d.audioName });
    if (d.audioKind === 'link' && link.value.trim()) {
      const url = C.safeUrl(link.value);
      if (!url) { toast('Der Audio-Link muss mit https:// beginnen.'); link.focus(); return; }
      Object.assign(next, { audioKind: 'link', audioUrl: url });
    }
    if (next.audioKind) {
      if (Number.isNaN(start) || Number.isNaN(end)) { cut.open = true; toast('Zeiten bitte als Minuten:Sekunden angeben, z. B. 0:12,5.'); return; }
      if (!C.validCut(start, end)) { cut.open = true; toast('„Bis“ muss nach „Von“ liegen.'); return; }
      Object.assign(next, { audioStart: start, audioEnd: end });
    }
    if (old.placeholder) next.createdAt = Date.now();
    try {
      await db.write({ put: { cards: [next], ...(rec && next.audioId === rec.id ? { audio: [rec] } : {}) } });
    } catch (e) {
      fail(e?.name === 'QuotaExceededError' ? new Error('Der Speicher ist voll. Entferne große Audiodateien oder schneide sie kürzer.') : e);
      return;
    }
    S.cards.set(next.id, next);
    guard = null;
    navigator.storage?.persist?.().catch(() => {});
    sweepAudio().catch(console.error);
    const miss = C.missing(next);
    toast(miss.length ? `Gespeichert. Zum Lernen fehlt noch: ${miss.join(', ')}.` : 'Gespeichert.');
    location.replace('#/karten');
  }
  async function remove() {
    if (!(await confirmBox('Karte löschen?', 'Satz, Audio, Aufnahme und Lernverlauf dieser Karte werden entfernt. Das lässt sich nicht rückgängig machen.', 'Karte löschen', 'danger'))) return;
    const gone = S.reviews.filter((r) => r.cardId === old.id).map((r) => r.id);
    await db.write({ del: { cards: [old.id], reviews: gone, takes: [old.id] } });
    S.cards.delete(old.id);
    S.reviews = S.reviews.filter((r) => r.cardId !== old.id);
    guard = null;
    sweepAudio().catch(console.error);
    toast('Karte gelöscht.');
    location.replace('#/karten');
  }
  async function reset() {
    if (!(await confirmBox('Von vorn beginnen?', 'Die Karte gilt wieder als neu. Text und Audio bleiben.', 'Lernstand zurücksetzen'))) return;
    Object.assign(old, { stage: 0, due: '', introducedOn: '', updatedAt: Date.now() });
    await db.write({ put: { cards: [old] } });
    progress.replaceChildren('Die Karte wartet wieder auf ihren ersten Lerntag.');
  }
  const progress = h('div', {}, old.introducedOn
    ? [h('p', {}, `Stufe ${old.stage} von ${C.MAX_STAGE}, wieder fällig am ${new Date(old.due + 'T12:00').toLocaleDateString('de-DE')}`), h('button', { type: 'button', class: 'link', onclick: () => reset().catch(fail) }, 'Lernstand zurücksetzen')]
    : 'Die Karte wartet auf ihren ersten Lerntag.');
  const paused = h('input', { type: 'checkbox', class: 'switch', id: 'f-paused', checked: d.paused, onchange: () => { d.paused = paused.checked; touch(); } });
  const field = (key, label, ...kids) => h('div', { class: 'field' }, h('label', { for: 'f-' + key }, label), kids);

  return [
    h('div', { class: 'bar' }, h('a', { class: 'link', href: '#/karten' }, 'Abbrechen'), btn('Speichern', () => save().catch(fail), 'primary slim')),
    h('h1', {}, isNew || old.placeholder ? 'Neue Karte' : 'Karte bearbeiten'),
    h('form', { class: 'stack section', onsubmit: (e) => e.preventDefault() },
      field('front', 'Deutscher Satz', front),
      field('back', 'Zazaki-Satz', back, keys),
      field('pron', 'Aussprache-Hilfe (optional)', pron, h('p', { class: 'muted small hint' }, `${isPackPron(old) ? 'Nach Keskin-Alphabet, keine Aufnahme' : 'Eine Lesehilfe, keine Aufnahme'}. ${LISTEN}`)),
      field('merkhilfe', 'Merkhilfe (optional)', merkhilfe),
      field('hear', 'Hör-Link (optional)', hear, h('p', { class: 'muted small hint' }, 'Zum Beispiel ein Video mit dem Satz. Es öffnet sich außerhalb der App.'), hearOpen),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Audio (optional)'),
        h('div', { class: 'stack' }, seg([['', 'Keins'], ['file', 'Datei'], ['link', 'Link']], d.audioKind, (v) => { d.audioKind = v; touch(); audio.pause(); if (v === 'file') loadClip(); drawAudio(); }, 'Audio'), audioBox)),
      field('source', 'Quelle', source,
        recent.size > 0 && h('div', { class: 'chips wrap' }, [...recent].map(([s, r]) => h('button', { type: 'button', class: 'chip', onclick: () => { source.value = d.source = s; d.rights = r; rights.set(r); touch(); } }, s)))),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Nutzungsrecht'), rights,
        h('p', { class: 'muted small hint' }, 'Nur eigene, rechtmäßig erworbene oder frei lizenzierte Quellen. Kopiere nichts aus anderen Lern-Apps.')),
      field('grammar', 'Grammatikhinweis (optional)', grammar)),
    !isNew && !old.placeholder && old.back && h('section', { class: 'section stack' }, h('h2', {}, 'Sprechen'), voiceBox(old), recordBox(old)),
    !isNew && !old.placeholder && h('section', { class: 'section stack' }, h('h2', {}, 'Lernstand'), progress,
      h('div', { class: 'row between' }, h('label', { for: 'f-paused' }, 'Karte pausieren'), paused)),
    !isNew && h('div', { class: 'section' }, btn(old.placeholder ? 'Platzhalter löschen' : 'Karte löschen', () => remove().catch(fail), 'danger')),
  ];
}

// ---------- Lernen ----------
let session = null;

function viewSession(mode) {
  const t = today(), list = cards();
  const fresh = C.waitingCards(list).slice(0, C.newBudget(list, S.settings, t).count);
  session = {
    limit: mode === 'block' ? S.settings.blockMinutes * 60 : 0,
    queue: [...C.dueCards(list, t).map((c) => ({ id: c.id, step: 'recall' })), ...fresh.map((c) => ({ id: c.id, step: 'intro' }))],
    elapsed: 0, unsaved: 0, recalls: 0, known: 0, undo: null, item: null,
  };
  const s = session;
  s.root = h('div', { class: 'session' });
  s.meter = h('i');
  s.info = h('span', { class: 'muted small' });
  s.undoBtn = h('button', { type: 'button', class: 'link', hidden: true, onclick: () => undo().catch(fail) }, 'Zurücknehmen');
  s.body = h('div', { class: 'session-body' });
  s.root.append(h('div', { class: 'row between' }, h('button', { type: 'button', class: 'link', onclick: () => finish() }, 'Beenden'), s.info, s.undoBtn),
    s.limit ? h('div', { class: 'meter', role: 'presentation' }, s.meter) : '', s.body);
  s.timer = setInterval(() => {
    if (document.hidden) return;
    s.elapsed++; s.unsaved++;
    if (s.limit) s.meter.style.width = Math.min(100, (s.elapsed / s.limit) * 100) + '%';
  }, 1000);
  advance();
  return [s.root];
}
const show = (...kids) => { mic.cancel(); session.body.replaceChildren(...kids.flat().filter(Boolean)); scrollTo(0, 0); };

/** Tagesprotokoll fortschreiben (Lernzeit und Aktivität). */
function dayRecord(add) {
  const day = today(), s = session;
  const rec = { day, seconds: 0, cards: 0, ...S.days.get(day) };
  rec.seconds += s.unsaved; rec.cards += add;
  s.unsaved = 0;
  S.days.set(day, rec);
  return rec;
}
function endSession() {
  if (!session) return;
  clearInterval(session.timer);
  if (session.unsaved >= 1) db.write({ put: { days: [dayRecord(0)] } }).catch(console.error);
  session = null;
}

function advance() {
  const s = session;
  audio.stop();
  s.undoBtn.hidden = !s.undo;
  s.item = null;
  const more = s.queue.length > 0;
  if (s.limit && s.elapsed >= s.limit) {
    if (!more) { finish(); return; }
    s.info.textContent = '';
    show(h('div', { class: 'face' }, h('h1', {}, `${S.settings.blockMinutes} Minuten sind um`),
      h('p', { class: 'muted' }, `Gut gemacht. ${n(new Set(s.queue.map((q) => q.id)).size, 'Karte bleibt', 'Karten bleiben')} liegen, das ist in Ordnung.`)),
      h('div', { class: 'stack' }, btn('Für jetzt beenden', () => finish(), 'primary'), btn('Ohne Zeitlimit weiterlernen', () => { s.limit = 0; s.meter.parentElement.remove(); advance(); })));
    return;
  }
  if (more) {
    s.item = s.queue.shift();
    const c = S.cards.get(s.item.id);
    s.info.textContent = `Noch ${n(new Set([s.item, ...s.queue].map((q) => q.id)).size, 'Karte', 'Karten')}`;
    if (s.item.step === 'intro') showIntro(c); else showFront(c);
    return;
  }
  finish();
}

const de = (c, cls = '') => h('p', { class: 'de ' + cls }, c.front);
const zazaki = (c) => h('p', { class: 'zz' + (c.back.length > 60 ? ' long' : ''), lang: 'kiu' }, c.back);
const extras = (c) => [
  c.audioKind === 'link' && openLink(c.audioUrl, 'Audio-Link im Browser öffnen'),
  c.grammar && h('div', {}, h('p', { class: 'small muted' }, 'Grammatik'), h('p', { class: 'pre' }, c.grammar)),
  h('p', { class: 'muted small' }, 'Quelle: ' + c.source),
];
/** Eigene Audiodatei oder Link der Karte (p), sonst die mitgelieferte Stimme; dazu immer der Aufnahme-Knopf. */
const sound = (c, p) => { const v = c.audioKind === 'file' ? null : voiceBox(c); return { v, kids: [v, p, recordBox(c), hearBox(c.hear)] }; };
/** Dateien und mitgelieferte Stimme dürfen von selbst starten, Links nie. */
const autoplay = (c, p, v) => { if (S.settings.autoplay) (c.audioKind === 'file' ? p : v)?.start(); };

function showIntro(c) {
  const clip = clipOf(c), p = clip && player(() => clip);
  audio.prepare(clip).catch(fail);
  show(h('div', { class: 'face' }, h('p', {}, h('span', { class: 'tag' }, 'Neuer Satz')), de(c, 'minor'), zazaki(c), pronBox(c), hintBox(c), sound(c, p).kids, extras(c)),
    h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, clip || packVoice(c) ? 'Hör zu und sprich den Satz dreimal laut nach. Gleich wirst du abgefragt.' : 'Lies den Satz dreimal laut. Gleich wirst du abgefragt.'),
      btn('Weiter', async () => {
        const next = { ...c, introducedOn: today(), due: today(), stage: 0, updatedAt: Date.now() };
        try { await db.write({ put: { cards: [next] } }); } catch (e) { fail(e); return; }
        S.cards.set(c.id, next);
        session.queue.push({ id: c.id, step: 'recall' });
        session.undo = null;
        advance();
      }, 'primary')));
}

function showFront(c) {
  const clip = clipOf(c);
  audio.prepare(clip).catch(fail);
  original(c); // schon laden, damit nach dem Umdrehen sofort Ton da ist
  show(h('div', { class: 'face' }, de(c), h('p', { class: 'muted' }, 'Sag den Satz laut auf Zazaki.')),
    btn('Laut gesagt, umdrehen', () => showBack(c, clip), 'primary'));
}
function showBack(c, clip) {
  const p = clip && player(() => clip), snd = sound(c, p);
  const rate = (rating, label) => h('button', { type: 'button', onclick: (e) => { e.currentTarget.parentElement.inert = true; answer(c, rating).catch(fail); } },
    label, h('small', {}, C.intervalLabel(C.nextStage(c.stage, rating))));
  show(h('div', { class: 'face' }, de(c, 'minor'), h('hr'), zazaki(c), pronBox(c), hintBox(c), snd.kids, extras(c)),
    h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'Wie gut kam der Satz? Darunter steht, wann er wiederkommt.'),
      h('div', { class: 'rates' }, rate('again', 'Nochmal'), rate('hard', 'Schwer'), rate('good', 'Gut'), rate('easy', 'Leicht'))));
  autoplay(c, p, snd.v);
}

async function answer(c, rating) {
  const s = session, day = today();
  const next = { ...c, ...C.schedule(c, rating, day), updatedAt: Date.now() };
  const review = { id: C.uid(), cardId: c.id, day, ts: Date.now(), rating, stageBefore: c.stage };
  const undoState = { card: c, review, item: s.item, queue: [...s.queue], recalls: s.recalls, known: s.known };
  try {
    await db.write({ put: { cards: [next], reviews: [review], days: [dayRecord(1)] } });
  } catch (e) { showBack(c, clipOf(c)); throw e; }
  if (session !== s) return;
  S.cards.set(c.id, next);
  S.reviews.push(review);
  s.undo = undoState;
  s.recalls++;
  if (rating === 'again') s.queue.splice(Math.min(3, s.queue.length), 0, { id: c.id, step: 'recall' });
  else s.known++;
  advance();
}
async function undo() {
  const s = session, u = s.undo;
  if (!u) return;
  await db.write({ put: { cards: [u.card], days: [dayRecord(-1)] }, del: { reviews: [u.review.id] } });
  S.cards.set(u.card.id, u.card);
  S.reviews = S.reviews.filter((r) => r.id !== u.review.id);
  Object.assign(s, { queue: [u.item, ...u.queue], recalls: u.recalls, known: u.known, undo: null });
  if (s.limit && s.elapsed >= s.limit) s.elapsed = s.limit - 1; // Karte trotz abgelaufener Zeit zeigen
  advance();
}

function finish() {
  const s = session;
  if (!s) return;
  audio.stop();
  const { recalls, known, elapsed } = s;
  endSession();
  mic.cancel();
  if (!recalls) { location.replace('#/heute'); return; }
  const min = Math.round(elapsed / 60);
  const { speak } = C.daySteps(cards(), S.reviews, S.settings, today(), S.days.get(today()));
  const more = speak.total > 0 && !speak.complete;
  $main.replaceChildren(h('div', { class: 'session' }, h('div', { class: 'face' }, h('h1', {}, 'Karten fertig'),
    h('p', {}, `${n(recalls, 'Abruf', 'Abrufe')}, davon ${known} gewusst.`),
    h('p', { class: 'muted' }, min < 1 ? 'Unter einer Minute gelernt.' : `${n(min, 'Minute', 'Minuten')} gelernt.`)),
    h('div', { class: 'stack' }, more && h('p', { class: 'muted small' }, `Als Nächstes: Schritt 3, ${S.settings.speakMinutes} Minuten anhören und nachsprechen.`),
      more && btn('Weiter: Anhören & Nachsprechen', () => location.replace('#/sprechen/heute'), 'primary'),
      btn('Zur Übersicht', () => location.replace('#/heute'), more ? '' : 'primary'))));
}

// ---------- Mehr: Einstellungen, Daten, Erklärung ----------
function viewMore() {
  const save = (key, value) => { S.settings = { ...S.settings, [key]: value }; setMeta('settings', S.settings).catch(fail); };
  const stepper = (key, label, hint, min, max) => {
    const out = h('output', {}, S.settings[key]);
    const step = (d) => { const v = Math.min(max, Math.max(min, S.settings[key] + d)); out.textContent = v; save(key, v); };
    return h('li', { class: 'setting' }, h('div', {}, label, hint && h('div', { class: 'muted small' }, hint)),
      h('div', { class: 'stepper', role: 'group', 'aria-label': label }, h('button', { type: 'button', 'aria-label': 'weniger', onclick: () => step(-1) }, '−'), out, h('button', { type: 'button', 'aria-label': 'mehr', onclick: () => step(1) }, '+')));
  };
  const toggle = (key, label, hint) => h('li', { class: 'setting' }, h('label', { for: 's-' + key }, label, hint && h('div', { class: 'muted small' }, hint)),
    h('input', { type: 'checkbox', class: 'switch', id: 's-' + key, checked: S.settings[key], onchange: (e) => save(key, e.target.checked) }));
  const file = h('input', { type: 'file', accept: '.json,.csv,.txt,application/json,text/csv,text/plain', hidden: true, onchange: () => { const f = file.files[0]; file.value = ''; if (f) importFile(f).catch(fail); } });
  const usage = h('p', { class: 'muted small' });
  navigator.storage?.estimate?.().then((e) => { usage.textContent = `Belegter Speicher: etwa ${((e.usage || 0) / 1048576).toFixed(1).replace('.', ',')} MB`; }).catch(() => {});

  return [
    h('h1', {}, 'Mehr'),
    h('section', { class: 'section stack' }, h('h2', {}, 'Lernen'), h('ul', { class: 'list' },
      stepper('newPerDay', 'Neue Karten pro Tag', '', 0, 20),
      stepper('newDaysPerWeek', 'Tage mit neuen Karten', 'pro Woche, Tage frei wählbar', 0, 7),
      stepper('blockMinutes', 'Wiederholen und neue Karten', 'in Minuten, Schritt 1 und 2', 2, 60),
      stepper('speakMinutes', 'Anhören und Nachsprechen', 'in Minuten, Schritt 3', 2, 60),
      toggle('autoplay', 'Beim Umdrehen von selbst vorlesen', 'Links startest du immer selbst'),
      toggle('showStreak', 'Serie anzeigen'))),
    h('section', { class: 'section stack' }, h('h2', {}, PACK.title), packBox()),
    h('section', { class: 'section stack' }, h('h2', {}, 'Aussprache-Zeichen'),
      h('p', { class: 'muted' }, `Annäherungen mit deutschen Vergleichen, abgeleitet aus dem Alphabet in Keskin 2012. Keine Aufnahme. ${LISTEN}`), h('div', { class: 'panel' }, legend())),
    h('section', { class: 'section stack' }, h('h2', {}, 'Eingabehilfe'),
      h('div', {}, h('label', { for: 's-chars' }, 'Sonderzeichen unter dem Zazaki-Feld'),
        h('input', { type: 'text', id: 's-chars', class: 'zz', value: S.settings.specialChars, autocapitalize: 'off', autocorrect: 'off', onchange: (e) => save('specialChars', e.target.value.normalize('NFC').slice(0, 80)) }),
        h('p', { class: 'muted small hint' }, 'Mit Leerzeichen trennen. Passe die Liste an die Schreibweise deiner Quelle an.'))),
    h('section', { class: 'section stack' }, h('h2', {}, 'Deine Daten'),
      h('p', { class: 'muted' }, 'Alles liegt nur auf diesem Gerät. Löschst du die App vom Home-Bildschirm, sind auch die Karten weg. Sichere deshalb regelmäßig.'),
      btn('Vollständig sichern (JSON)', exportJson, 'primary'), btn('Texte exportieren (CSV)', exportCsv), btn('Importieren (JSON oder CSV)', () => file.click()), file,
      h('p', { class: 'muted small' }, 'Deine Sprachaufnahmen sind in der Sicherung nicht enthalten.'),
      h('p', { class: 'muted small' }, S.meta.lastExport ? `Letzte Sicherung: ${new Date(S.meta.lastExport).toLocaleDateString('de-DE')}` : 'Noch keine Sicherung erstellt.'), usage,
      btn('Alle Daten löschen', () => wipe().catch(fail), 'danger')),
    h('section', { class: 'section stack' }, h('h2', {}, 'So plant die App'),
      h('p', {}, 'Jede Karte hat eine Stufe von 0 bis 8. Die Stufe allein bestimmt, wann die Karte wiederkommt.'),
      h('div', { class: 'panel' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Stufe'), h('th', {}, 'Kommt wieder'))),
        h('tbody', {}, C.INTERVALS.map((d, i) => h('tr', {}, h('td', {}, i), h('td', {}, d ? `nach ${n(d, 'Tag', 'Tagen')}` : 'noch in derselben Runde')))))),
      h('ul', {}, h('li', {}, 'Nochmal: zurück auf Stufe 0'), h('li', {}, 'Schwer: Stufe bleibt, mindestens 1'), h('li', {}, 'Gut: eine Stufe höher'), h('li', {}, 'Leicht: zwei Stufen höher')),
      h('p', { class: 'muted small' }, 'Neue Sätze lernst du erst kennen und wirst in derselben Runde abgefragt. Verpasste Tage werden nicht bestraft: Fällige Karten warten einfach.')),
    h('section', { class: 'section stack' }, h('h2', {}, 'Inhalte und Privatsphäre'),
      h('p', { class: 'muted' }, 'Die App bringt nur die Sätze aus dem Kartenpaket mit, jeweils mit Quelle, und prüft keine Richtigkeit. Was du lernst, ist so verlässlich wie deine Quelle. Es gibt keine Konten, keine Tracker und keinen Server. Nur wenn du einen Audio- oder Hör-Link antippst, geht eine Anfrage an dessen Anbieter, bei den Hörbeispielen des Kartenpakets an Instagram.'),
      h('p', { class: 'muted' }, 'Deine Aufnahmen werden nur in diesem Browser gespeichert und nie hochgeladen. Je Satz bleibt die letzte.'),
      h('p', { class: 'muted' }, `${VOICE_CREDIT} (facebook/mms-tts-zza). Eine Computerstimme, keine Muttersprachlerin: Betonung und Laute können abweichen. Im Zweifel gelten echte Sprecher.`)),
  ];
}

// ---------- Export & Import ----------
async function deliver(name, blob, isBackup) {
  const file = new File([blob], name, { type: blob.type });
  const size = (blob.size / 1048576).toFixed(1).replace('.', ',');
  const done = () => { if (isBackup) setMeta('lastExport', Date.now()).then(render).catch(fail); };
  const url = URL.createObjectURL(file);
  const kids = [h('p', {}, `${name} (${size} MB)`)];
  const close = () => document.getElementById('dialog').close();
  // Eigener Antipper nötig: iOS öffnet das Teilen-Menü nur direkt aus einer Berührung heraus.
  if (navigator.canShare?.({ files: [file] })) kids.push(btn('Teilen oder in „Dateien“ sichern', async () => {
    try { await navigator.share({ files: [file] }); done(); close(); } catch (e) { if (e.name !== 'AbortError') fail(new Error('Teilen ging nicht. Nutze „Herunterladen“.')); }
  }, 'primary'));
  kids.push(h('a', { class: 'btn', href: url, download: name, onclick: () => { done(); setTimeout(close, 300); } }, 'Herunterladen'));
  await dialog('Datei ist bereit', h('div', { class: 'stack' }, kids), [['Schließen', null]]);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function exportJson() {
  try {
    const json = IO.toJson({ cards: cards(), reviews: S.reviews, days: [...S.days.values()], settings: S.settings, audio: await db.all('audio') });
    await deliver(`zazaki-sicherung-${today()}.json`, new Blob([json], { type: 'application/json' }), true);
  } catch (e) { fail(e); }
}
function exportCsv() {
  deliver(`zazaki-karten-${today()}.csv`, new Blob([IO.toCsv(cards())], { type: 'text/csv' }), false).catch(fail);
}

async function readText(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1254').decode(buf); }
}
async function importFile(file) {
  const text = await readText(file);
  const isJson = /^\uFEFF?\s*[{[]/.test(text);
  if (isJson) await importJson(IO.parseJson(text)); else await importCsv(text);
}
async function importCsv(text) {
  const plan = IO.planCsv(text, cards());
  const changed = [...plan.create, ...plan.update];
  const open = plan.create.filter((c) => C.missing(c).length).length;
  const body = h('div', { class: 'stack' }, h('p', {}, `${plan.create.length} neu, ${plan.update.length} geändert, ${plan.same} schon vorhanden.`),
    open > 0 && h('p', { class: 'muted' }, `Bei ${n(open, 'neuen Karte', 'neuen Karten')} fehlt noch etwas, etwa Quelle oder Nutzungsrecht. Sie warten unter „Unvollständig“.`),
    plan.skipped.length > 0 && h('ul', { class: 'small' }, plan.skipped.slice(0, 5).map((s) => h('li', {}, s)), plan.skipped.length > 5 && h('li', {}, `und ${plan.skipped.length - 5} weitere`)));
  if (!changed.length) { await dialog('Nichts zu importieren', body, [['Schließen', null, 'primary']]); return; }
  if (!(await dialog('CSV importieren?', body, [['Importieren', true, 'primary'], ['Abbrechen', null]]))) return;
  await db.write({ put: { cards: changed } });
  await load(); await sweepAudio(); render();
  toast(`${n(changed.length, 'Karte', 'Karten')} importiert.`);
}
async function importJson(data) {
  const plan = IO.planMerge(data, cards());
  const own = data.cards.filter((c) => !c.placeholder).length;
  const choice = await dialog('Sicherung einspielen', h('div', { class: 'stack' },
    h('p', {}, `Die Datei enthält ${n(own, 'Karte', 'Karten')} und ${n(data.audio.length, 'Audiodatei', 'Audiodateien')}.`),
    data.dropped > 0 && h('p', { class: 'muted' }, `${n(data.dropped, 'Eintrag ist', 'Einträge sind')} beschädigt und bleiben außen vor.`),
    h('p', { class: 'muted small' }, `Zusammenführen: ${plan.create.length} neu, ${plan.update.length} neuer als hier, ${plan.same} unverändert. Ersetzen: Alles hier wird durch die Sicherung ersetzt, samt Einstellungen.`)),
  [['Zusammenführen', 'merge', 'primary'], ['Alles ersetzen', 'replace', 'danger'], ['Abbrechen', null]]);
  if (choice === 'replace') {
    if (cards().some((c) => !c.placeholder) && !(await confirmBox('Wirklich alles ersetzen?', 'Deine jetzigen Karten und dein Lernverlauf auf diesem Gerät gehen verloren.', 'Alles ersetzen', 'danger'))) return;
    await db.write({ clear: ['cards', 'audio', 'reviews', 'days'], put: { cards: data.cards, audio: data.audio, reviews: data.reviews, days: data.days, meta: [{ key: 'settings', value: data.settings }] } });
  } else if (choice === 'merge') {
    const put = [...plan.create, ...plan.update];
    const audioIds = new Set(put.map((c) => c.audioId));
    const known = new Set([...S.cards.keys(), ...put.map((c) => c.id)]);
    await db.write({ put: { cards: put, audio: data.audio.filter((a) => audioIds.has(a.id)), reviews: data.reviews.filter((r) => known.has(r.cardId)),
      days: data.days.map((d) => { const o = S.days.get(d.day); return IO.mergeDay(d, o); }) } });
  } else return;
  await load(); await sweepAudio(); render();
  toast('Sicherung eingespielt.');
}
async function wipe() {
  if (!(await confirmBox('Alle Daten löschen?', 'Karten, Audio, Aufnahmen, Verlauf und Einstellungen verschwinden von diesem Gerät. Ohne Sicherung sind sie verloren.', 'Alles löschen', 'danger'))) return;
  await db.write({ clear: ['cards', 'audio', 'reviews', 'days', 'meta', 'takes'], put: { meta: [{ key: 'seeded', value: true }] } });
  await load(); render();
  toast('Alles gelöscht.');
}

// ---------- Navigation ----------
let shown = '';
const parse = () => { const [, view = 'heute', arg] = (location.hash || '#/heute').split('/'); return { view, arg }; };
const views = { heute: viewToday, karten: viewCards, karte: viewEdit, sprechen: viewSpeak, mehr: viewMore, lernen: viewSession };

function render() {
  const { view, arg } = parse();
  endSession();
  endPractice();
  mic.cancel();
  audio.stop();
  guard = null;
  shown = location.hash;
  const tab = view === 'karte' ? 'karten' : view;
  document.body.classList.toggle('full', view === 'lernen' || view === 'karte' || (view === 'sprechen' && Boolean(arg)));
  for (const a of document.querySelectorAll('#tabs a')) { if (a.hash === '#/' + tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  const nodes = (views[view] || viewToday)(arg);
  // Eine Lernrunde ohne Karten beendet sich schon beim Aufbau selbst.
  if (view === 'lernen' && !session) return;
  $main.replaceChildren(...nodes.flat().filter(Boolean));
  scrollTo(0, 0);
}
async function onHash() {
  if (location.hash === shown) return;
  if (guard?.()) {
    const target = location.hash;
    history.pushState(null, '', shown); // stehen bleiben, bis entschieden ist
    if (!(await confirmBox('Änderungen verwerfen?', 'Diese Karte ist noch nicht gespeichert.', 'Verwerfen', 'danger'))) return;
    guard = null;
    location.replace(target);
    return;
  }
  render();
}

async function registerWorker() {
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.register('sw.js');
  const ready = (w) => { updateReady = w; if (parse().view === 'heute') render(); };
  if (reg.waiting && navigator.serviceWorker.controller) ready(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ready(w); });
  });
  reg.active?.postMessage('stimmen'); // fehlende Stimmen nachladen, z. B. nach einem Start ohne Netz
  let had = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); had = true; });
}

async function boot() {
  try {
    await db.open();
    await load();
    if (!S.meta.seeded) {
      const ph = ['Begrüßung', 'Familie', 'Beim Essen'].map((front, i) => C.newCard({ front, placeholder: true, createdAt: Date.now() - i }));
      await db.write({ put: { cards: ph, meta: [{ key: 'seeded', value: true }] } });
      await load();
    }
  } catch (e) {
    console.error(e);
    $main.replaceChildren(h('h1', {}, 'Speicher nicht verfügbar'), h('p', {}, 'Die App kann hier keine Daten speichern. Schalte den privaten Modus aus und lade sie neu.'));
    return;
  }
  addEventListener('hashchange', () => onHash());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) mic.stop(); // Anruf oder App-Wechsel: das bisher Gesprochene behalten
    if (document.hidden) { savePractice(); if (session?.unsaved) db.write({ put: { days: [dayRecord(0)] } }).catch(console.error); }
    else if (parse().view === 'heute') render(); // neuer Tag, neue Karten
  });
  render();
  registerWorker().catch(console.error);
}
boot();
