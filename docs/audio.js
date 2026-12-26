// Abspielen von Audiodateien (offline) und Links (nur auf Antippen, nie im Voraus).
import * as db from './db.js';
import { uid } from './core.js';

const TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', aif: 'audio/aiff', aiff: 'audio/aiff', caf: 'audio/x-caf', webm: 'audio/webm' };
export const ACCEPT = 'audio/*,' + Object.keys(TYPES).map((e) => '.' + e).join(',');
export const MAX_FILE_MB = 50;

const el = new Audio();
el.preload = 'auto';
let current = null; // { key, url, start, end }
let ticker = 0;
let onState = () => {};

function release() {
  clearInterval(ticker);
  el.pause();
  if (current?.blob) URL.revokeObjectURL(current.url);
  current = null;
  el.removeAttribute('src');
  onState(false);
}
export const stop = () => release();
export const pause = () => { clearInterval(ticker); el.pause(); onState(false); };

/** Datei vorab laden, damit sie beim Umdrehen sofort startet. Links werden hier bewusst nicht geladen. */
export async function prepare(clip) {
  release();
  if (!clip || clip.kind !== 'file') return;
  const mine = (current = { clip });
  mine.loading = (async () => {
    const rec = clip.rec || (await db.get('audio', clip.id));
    if (current !== mine || !rec) return;
    setSource(clip, URL.createObjectURL(new Blob([rec.buf], { type: rec.mime })), true);
  })();
  await mine.loading;
}
function setSource(clip, url, blob) {
  current = { clip, url, blob };
  el.src = url;
  el.load();
}

/** Spielt den vorbereiteten Clip. Muss direkt aus einem Antippen heraus aufgerufen werden (iOS). */
export function play(clip, { rate = 1, state = () => {} } = {}) {
  onState(false);
  onState = state;
  if (clip.kind === 'link' && current?.clip !== clip) { release(); onState = state; setSource(clip, clip.url, false); }
  if (current?.clip === clip && current.loading) { // sehr schnell getippt: Laden abwarten
    return current.loading.then(() => { if (current?.clip === clip && current.url) return play(clip, { rate, state }); });
  }
  if (!current?.url) return Promise.reject(new Error('Audio nicht bereit'));
  const start = clip.start || 0;
  el.playbackRate = rate;
  el.defaultPlaybackRate = rate;
  const seek = () => { if (Math.abs(el.currentTime - start) > 0.03) el.currentTime = start; };
  if (el.readyState >= 1) seek();
  else if (start) {
    el.muted = true; // Anfang der Datei nicht kurz anspielen
    el.addEventListener('loadedmetadata', () => {
      el.addEventListener('seeked', () => { el.muted = false; }, { once: true });
      seek();
    }, { once: true });
  }
  clearInterval(ticker);
  ticker = setInterval(() => {
    if (el.ended || (clip.end && el.currentTime >= clip.end)) pause();
  }, 40);
  onState(true);
  return el.play().catch((e) => {
    el.muted = false;
    if (e.name === 'AbortError') return;
    const failed = current;
    pause();
    if (clip.kind === 'link' && current === failed) release(); // nächster Versuch lädt neu
    throw e;
  });
}

/** Prüft, ob dieses Gerät die Datei abspielen kann. */
function playable(url) {
  return new Promise((resolve) => {
    const a = new Audio();
    const done = (v) => { clearTimeout(t); a.removeAttribute('src'); resolve(v); };
    const t = setTimeout(() => done(null), 6000);
    a.onloadedmetadata = () => done(a.duration > 0);
    a.onerror = () => done(false);
    a.preload = 'metadata';
    a.src = url;
    a.load();
  });
}

/** Liest eine vom Nutzer gewählte Datei. Gleiche Datei = gleiche ID, also nur einmal gespeichert. */
export async function readFile(file) {
  if (file.size > MAX_FILE_MB * 1048576) throw new Error(`Die Datei ist größer als ${MAX_FILE_MB} MB. Schneide sie vorher kürzer.`);
  const ext = file.name.split('.').pop().toLowerCase();
  const mime = file.type.startsWith('audio/') ? file.type.split(';')[0] : TYPES[ext];
  if (!mime) throw new Error('Das ist keine Audiodatei, die die App kennt.');
  const buf = await file.arrayBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: mime }));
  const ok = await playable(url);
  URL.revokeObjectURL(url);
  if (ok === false) throw new Error('Dieses Gerät kann das Format nicht abspielen. Wandle die Datei in MP3 oder M4A um.');
  let id = uid();
  if (crypto.subtle) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
    id = [...hash.slice(0, 16)].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  return { id, name: file.name.normalize('NFC'), mime, buf };
}
