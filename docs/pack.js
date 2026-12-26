// Mitgelieferte Kartenpakete. Feste IDs sorgen dafür, dass nichts doppelt geladen wird: IDs nie ändern.
import { newCard, clean } from './core.js';

const SOURCE = 'Keskin 2012, Zonê Ma Zanena? (Nord-Zazaki, Pülümür-Erzincan), Lektion 1';

export const PACK = {
  id: 'woche-1',
  title: 'Kartenpaket Woche 1',
  source: SOURCE,
  cards: [
    ['Hallo!', 'Ma be xêr di!', 'In Ost-Dêrsim auch Ma ve xêr di (b wird v). Mit Zone Ma gegenprüfen.'],
    ['Grüß dich! (Gegengruß)', 'Xêr be sılamet!', 'Antwort auf den Gruß.'],
    ['Wie heißt du?', 'Namê to çıko?', 'Namê = Name, to = dein, çıko = was ist.'],
    ['Ich heiße Hesen.', 'Namê mı Heseno.', 'Männlich: Name + -o, weiblich Name + -a. Eigenen Namen erst mit Zone Ma prüfen.'],
    ['Wie geht es dir?', 'Çıturia?', 'Kurzform aus dem Dialog.'],
    ['Danke, mir geht es gut.', 'Tı wes be, ez rındane.', 'ez = ich. Im Nord-Zazaki geschlechtsneutral.'],
    ['Woher kommst du?', 'Tı koti rawa?', 'tı = du, koti = woher/wo.'],
    ['Ich komme aus Pülümür.', 'Ez Pılemoriye rawane.', 'Satzmuster für Herkunft. Pılemoriye = Pülümür.'],
    ['Wo wohnst du?', 'Tı koti nisena ro?', 'Antwortmuster im Buch: Ez Hamburg de nisenane ro.'],
    ['Auf Wiedersehen!', 'Xatır be to!', 'Gegengruß: Oğır bo!'],
  ].map(([front, back, grammar], i) => ({ id: `paket-woche-1-${String(i + 1).padStart(2, '0')}`, front, back, grammar })),
};

/** Liefert nur die Karten, die noch fehlen. Vorhandene (gleiche ID oder gleicher Text) bleiben unberührt. */
export function planPack(cards, pack = PACK, now = Date.now()) {
  const key = (c) => clean(c.front) + '\u0000' + clean(c.back);
  const ids = new Set(cards.map((c) => c.id));
  const texts = new Set(cards.filter((c) => !c.placeholder).map(key));
  return pack.cards.filter((c) => !ids.has(c.id) && !texts.has(key(c)))
    // updatedAt 0: Beim Zusammenführen gewinnt so immer die Karte mit Lernstand aus der Sicherung.
    .map((c, i) => newCard({ ...c, source: pack.source, rights: 'owned', createdAt: now + i, updatedAt: 0 }));
}
