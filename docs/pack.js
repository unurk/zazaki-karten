// Mitgelieferte Kartenpakete. Feste IDs sorgen dafür, dass nichts doppelt geladen wird: IDs nie ändern.
import { newCard, clean } from './core.js';

const SOURCE = 'Keskin 2012, Zonê Ma Zanena? (Nord-Zazaki, Pülümür-Erzincan), Lektion 1';

// Hörbeispiele: nur verlinkt, nie geladen oder eingebettet.
const reel = (id) => `https://www.instagram.com/reel/${id}/`;
const GREET = reel('DW4Gi0Hss-q'), NAME = reel('DXzR39VtjoA'), SMALLTALK = reel('De43AYvNE5N'), FROM = reel('DWt5PnLNnxr');
const HEAR_INFO = {
  [GREET]: 'Instagram @zazacrashkurs. Begrüßung, im Video mit „ve“ gesprochen.',
  [NAME]: 'Instagram @zazaca_turkuler. Dersim-Lektion zur Frage nach dem Namen.',
  [SMALLTALK]: 'Instagram @zazacrashkurs. Begrüßung, Wie geht’s, Verabschiedung.',
  [FROM]: 'Instagram @zazacrashkurs. Woher kommst du, mit Personenformen.',
};
/** Quellenhinweis zum Hör-Link; bei eigenen Links der Name der Website. */
export const hearInfo = (url) => 'Hörbeispiel: ' + (HEAR_INFO[url] || new URL(url).hostname.replace(/^www\./, ''));

/** Frühere Paket-Texte, die seit rev 2 korrigiert sind. Bei neuen Korrekturen hier ergänzen und PACK.rev erhöhen. */
const CHANGED = {
  'paket-woche-1-01': {
    back: 'Ma be xêr di!',
    pron: 'mah be/ve ch-jär di [ma be/ve χʲɛɾ di] – be/ve in Zone Ma prüfen',
    grammar: 'In Ost-Dêrsim auch Ma ve xêr di (b wird v). Mit Zone Ma gegenprüfen.',
  },
  'paket-woche-1-02': { grammar: 'Antwort auf den Gruß.' },
  'paket-woche-1-10': { grammar: 'Gegengruß: Oğır bo!' },
};

/** Merkhilfen je Karte (Nummer im Paket). Karten ohne Eintrag haben bewusst keine. */
const MERKHILFEN = {
  1: 'xêr kennst du aus dem Türkischen: hayır (Gutes/Wohl).',
  2: 'sılamet = türkisch selamet (Wohlbefinden).',
  3: 'namê = Name, to = du – beides mit Deutsch verwandt.',
  4: 'namê = Name; Endung -o für Männer, -a für Frauen.',
  6: 'ez = ich, tı = du (verwandt mit deutsch du).',
  10: 'xatır = türkisch hatır (Abschied/Gedenken).',
};

export const PACK = {
  id: 'woche-1',
  rev: 2,
  title: 'Kartenpaket Woche 1',
  source: SOURCE,
  cards: [
    ['Hallo!', 'Ma ve xêr di!', 'Schreibweise Keskin: be; in Pilemurîye gesprochen: ve (von Muttersprachlerin bestätigt).',
      'mah ve ch-jär di [ma ve χʲɛɾ di]', GREET],
    ['Grüß dich! (Gegengruß)', 'Xêr be sılamet!', 'Antwort auf den Gruß. In Pilemurîye vermutlich ebenfalls ve statt be gesprochen, noch zu prüfen.',
      'ch-jär be sɨ-lah-met', GREET],
    ['Wie heißt du?', 'Namê to çıko?', 'Namê = Name, to = dein, çıko = was ist.',
      'nah-meh to tsi-ko', NAME],
    ['Ich heiße Hesen.', 'Namê mı Heseno.', 'Männlich: Name + -o, weiblich Name + -a. Eigenen Namen erst mit Zone Ma prüfen.',
      'nah-meh mɨ he-seh-no'],
    ['Wie geht es dir?', 'Çıturia?', 'Kurzform aus dem Dialog.',
      'tsi-tu-ri-a', SMALLTALK],
    ['Danke, mir geht es gut.', 'Tı wes be, ez rındane.', 'ez = ich. Im Nord-Zazaki geschlechtsneutral.',
      'tɨ wes be, es rɨn-dah-ne', SMALLTALK],
    ['Woher kommst du?', 'Tı koti rawa?', 'tı = du, koti = woher/wo.',
      'tɨ koh-ti rah-wa', FROM],
    ['Ich komme aus Pülümür.', 'Ez Pılemoriye rawane.', 'Satzmuster für Herkunft. Pılemoriye = Pülümür.',
      'es pɨ-le-moh-ri-je rah-wah-ne', FROM],
    ['Wo wohnst du?', 'Tı koti nisena ro?', 'Antwortmuster im Buch: Ez Hamburg de nisenane ro.',
      'tɨ koh-ti ni-seh-na roh'],
    ['Auf Wiedersehen!', 'Xatır be to!', 'Gegengruß: Oğır bo! In Pilemurîye vermutlich ebenfalls ve statt be gesprochen, noch zu prüfen.',
      'chah-tɨr be toh (Gegengruß Oğır bo!: oh-ʁɨr boh)', SMALLTALK],
  ].map(([front, back, grammar, pron, hear], i) => ({ id: `paket-woche-1-${String(i + 1).padStart(2, '0')}`, front, back, grammar, pron,
    ...(hear ? { hear } : {}), ...(MERKHILFEN[i + 1] ? { merkhilfe: MERKHILFEN[i + 1] } : {}) })),
};

/** Paketkarten auf den Stand des Pakets bringen (früher geladen oder aus alter Sicherung). Lernstand bleibt immer.
 *  1. Korrekturen (CHANGED): einmal je Karte, nur bei unverändertem Zazaki-Satz und nur Felder mit altem Paket-Text.
 *  2. Aussprache, Hör-Link und Merkhilfe, falls das Feld noch ganz fehlt; ein bewusst geleertes Feld ('') bleibt leer. */
export function fillPack(cards, pack = PACK) {
  const byId = new Map(pack.cards.map((c) => [c.id, c]));
  const out = [];
  for (const c of cards) {
    const p = byId.get(c.id);
    if (!p) continue;
    const add = {};
    if ((c.rev || 1) < pack.rev) {
      add.rev = pack.rev;
      const was = CHANGED[c.id];
      if (was && clean(c.back) === clean(was.back || p.back))
        for (const k of Object.keys(was)) if (clean(c[k]) === clean(was[k])) add[k] = p[k];
    }
    if (clean(add.back || c.back) === clean(p.back))
      for (const k of ['pron', 'hear', 'merkhilfe']) if (c[k] === undefined && p[k]) add[k] = p[k];
    if (Object.keys(add).length) out.push({ ...c, ...add });
  }
  return out;
}
/** Mitgelieferte Stimme zu einem Satz. Gilt nur, solange der Zazaki-Satz dem Paket entspricht. */
export const VOICE_CREDIT = 'Synthetische Stimme: Meta MMS-TTS, CC BY-NC 4.0';
const letters = (s) => clean(s).toLowerCase().replace(/[^\p{L}]+/gu, ' ').trim(); // Satzzeichen hört man nicht
export function packVoice(c, pack = PACK) {
  const said = letters(c.back || '');
  const i = pack.cards.findIndex((p) => letters(p.back) === said);
  if (i < 0) return null;
  const base = `audio/woche1/${String(i + 1).padStart(2, '0')}`;
  return { normal: base + '.mp3', slow: base + '-langsam.mp3' };
}
export const isPackCard = (c, pack = PACK) => pack.cards.some((p) => p.id === c.id);
export const isPackPron = (c, pack = PACK) => pack.cards.some((p) => c.pron && (p.pron === c.pron || CHANGED[p.id]?.pron === c.pron));

/** Zeichen-Legende zur Aussprache-Hilfe (Annäherungen, abgeleitet aus dem Alphabet bei Keskin 2012). */
export const LEGEND = [
  ['ê', 'nach Konsonant wie „je“ in jetzt, im Auslaut wie e in eben'],
  ['ı', 'dumpfes kurzes i wie e in Bitte'],
  ['ç', 'vor ı, o, a = ts wie in Zimmer; vor i, ê = tsch'],
  ['ş', 'sch'],
  ['x', 'ch wie in Bach'],
  ['ğ', 'Rachen-r, kein g'],
  ['w', 'wie im englischen water'],
  ['v', 'wie w im deutschen Wasser'],
];

/** Liefert nur die Karten, die noch fehlen. Vorhandene (gleiche ID oder gleicher Text) bleiben unberührt. */
export function planPack(cards, pack = PACK, now = Date.now()) {
  const key = (c) => clean(c.front) + '\u0000' + clean(c.back);
  const ids = new Set(cards.map((c) => c.id));
  const texts = new Set(cards.filter((c) => !c.placeholder).map(key));
  const had = (c) => texts.has(key(c)) || (CHANGED[c.id]?.back && texts.has(key({ ...c, back: CHANGED[c.id].back })));
  return pack.cards.filter((c) => !ids.has(c.id) && !had(c))
    // updatedAt 0: Beim Zusammenführen gewinnt so immer die Karte mit Lernstand aus der Sicherung.
    .map((c, i) => newCard({ ...c, rev: pack.rev, source: pack.source, rights: 'owned', createdAt: now + i, updatedAt: 0 }));
}
