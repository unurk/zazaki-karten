// Eigene Aufnahme mit dem Mikrofon. Bleibt im Browser, nichts wird hochgeladen.
export const MAX_SECONDS = 20;
const TYPES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
let active = null; // { rec, stream, timer, keep }
let turn = 0;

export const supported = () => Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
export const recording = () => Boolean(active);
const route = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* nur Safari */ } };

/** Fragt das Mikrofon an und nimmt auf. onDone(blob) kommt nach stop() oder nach MAX_SECONDS.
 *  Liefert false, wenn inzwischen abgebrochen wurde. */
export async function start(onDone) {
  cancel();
  const mine = ++turn;
  if (!supported()) throw Object.assign(new Error('MediaRecorder fehlt'), { name: 'NotSupportedError' });
  route('play-and-record');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { route('playback'); throw e; }
  const release = () => { stream.getTracks().forEach((t) => t.stop()); route('playback'); }; // Mikrofon-Anzeige geht aus
  if (mine !== turn) { release(); return false; }
  try {
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined), chunks = [];
    const me = (active = { rec, keep: true });
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      clearTimeout(me.timer);
      release();
      if (active === me) active = null;
      if (me.keep) onDone(new Blob(chunks, { type: (rec.mimeType || mimeType || 'audio/mp4').split(';')[0] }));
    };
    rec.start();
    me.timer = setTimeout(stop, MAX_SECONDS * 1000);
    return true;
  } catch (e) { active = null; release(); throw e; }
}
export function stop() { if (active?.rec.state === 'recording') active.rec.stop(); }
export function cancel() {
  turn++;
  if (!active) return;
  active.keep = false;
  stop();
}

/** Verständliche Meldung statt Fehlercode. */
export function explain(e) {
  switch (e?.name) {
    case 'NotAllowedError': case 'SecurityError':
      return 'Das Mikrofon ist für die App nicht freigegeben. Tippe noch einmal und wähle „Erlauben“. Kommt keine Frage, erlaube es in den iPhone-Einstellungen bei Safari unter „Mikrofon“.';
    case 'NotFoundError': return 'Es wurde kein Mikrofon gefunden.';
    case 'NotReadableError': case 'AbortError': return 'Das Mikrofon ist gerade belegt, zum Beispiel durch einen Anruf. Versuche es gleich noch einmal.';
    case 'NotSupportedError': return 'Dieser Browser kann hier nicht aufnehmen. Auf dem iPhone geht es in Safari und in der App vom Home-Bildschirm.';
    default: return 'Die Aufnahme hat nicht geklappt. Versuche es noch einmal.';
  }
}
