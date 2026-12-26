// Mitgelieferte Kartenpakete. Feste IDs sorgen dafür, dass nichts doppelt geladen wird: IDs nie ändern.
import { newCard, clean } from './core.js';

const SOURCE = 'Keskin 2012, Zonê Ma Zanena? (Nord-Zazaki, Pülümür-Erzincan), Lektion 1';

export const PACK = {
  id: 'woche-1',
  title: 'Kartenpaket Woche 1',
  source: SOURCE,
  cards: [
    ['Hallo!', 'Ma be xêr di!', 'In Ost-Dêrsim auch Ma ve xêr di (b wird v). Mit Zone Ma gegenprüfen.',
      'mah be/ve ch-jär di [ma be/ve χʲɛɾ di] – be/ve in Zone Ma prüfen'],
    ['Grüß dich! (Gegengruß)', 'Xêr be sılamet!', 'Antwort auf den Gruß.',
      'ch-jär be sɨ-lah-met'],
    ['Wie heißt du?', 'Namê to çıko?', 'Namê = Name, to = dein, çıko = was ist.',
      'nah-meh to tsi-ko'],
    ['Ich heiße Hesen.', 'Namê mı Heseno.', 'Männlich: Name + -o, weiblich Name + -a. Eigenen Namen erst mit Zone Ma prüfen.',
      'nah-meh mɨ he-seh-no'],
    ['Wie geht es dir?', 'Çıturia?', 'Kurzform aus dem Dialog.',
      'tsi-tu-ri-a'],
    ['Danke, mir geht es gut.', 'Tı wes be, ez rındane.', 'ez = ich. Im Nord-Zazaki geschlechtsneutral.',
      'tɨ wes be, es rɨn-dah-ne'],
    ['Woher kommst du?', 'Tı koti rawa?', 'tı = du, koti = woher/wo.',
      'tɨ koh-ti rah-wa'],
    ['Ich komme aus Pülümür.', 'Ez Pılemoriye rawane.', 'Satzmuster für Herkunft. Pılemoriye = Pülümür.',
      'es pɨ-le-moh-ri-je rah-wah-ne'],
    ['Wo wohnst du?', 'Tı koti nisena ro?', 'Antwortmuster im Buch: Ez Hamburg de nisenane ro.',
      'tɨ koh-ti ni-seh-na roh'],
    ['Auf Wiedersehen!', 'Xatır be to!', 'Gegengruß: Oğır bo!',
      'chah-tɨr be toh (Gegengruß Oğır bo!: oh-ʁɨr boh)'],
  ].map(([front, back, grammar, pron], i) => ({ id: `paket-woche-1-${String(i + 1).padStart(2, '0')}`, front, back, grammar, pron })),
};

/** Paketkarten ohne Aussprache-Zeile (vor deren Einführung geladen oder aus alter Sicherung) ergänzen.
 *  Nur bei unverändertem Zazaki-Satz; eine bewusst geleerte Zeile ('') bleibt leer. Sonst ändert sich nichts. */
export function addPron(cards, pack = PACK) {
  const byId = new Map(pack.cards.map((c) => [c.id, c]));
  return cards.filter((c) => c.pron === undefined && byId.has(c.id) && clean(c.back) === clean(byId.get(c.id).back))
    .map((c) => ({ ...c, pron: byId.get(c.id).pron }));
}
export const isPackPron = (c, pack = PACK) => pack.cards.some((p) => p.pron === c.pron);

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
  return pack.cards.filter((c) => !ids.has(c.id) && !texts.has(key(c)))
    // updatedAt 0: Beim Zusammenführen gewinnt so immer die Karte mit Lernstand aus der Sicherung.
    .map((c, i) => newCard({ ...c, source: pack.source, rights: 'owned', createdAt: now + i, updatedAt: 0 }));
}
