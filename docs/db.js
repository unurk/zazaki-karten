// Dünne Schicht über IndexedDB. Alle Daten bleiben auf dem Gerät.
// Version 2: „takes“ (eigene Sprachaufnahmen, eine je Karte). Vorhandene Daten bleiben unberührt.
const STORES = { cards: 'id', audio: 'id', reviews: 'id', days: 'day', meta: 'key', takes: 'cardId' };
let db;

export function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('zazaki-karten', 2);
    req.onupgradeneeded = () => {
      for (const [name, keyPath] of Object.entries(STORES)) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath });
    };
    req.onsuccess = () => {
      db = req.result;
      db.onversionchange = () => db.close();
      resolve();
    };
    req.onerror = () => reject(req.error);
  });
}
const wait = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
export const all = (store) => wait(db.transaction(store).objectStore(store).getAll());
export const get = (store, key) => wait(db.transaction(store).objectStore(store).get(key));
export const keys = (store) => wait(db.transaction(store).objectStore(store).getAllKeys());

/** Schreibt alles in einer Transaktion: ganz oder gar nicht.
 *  ops: { put: {store: [werte]}, del: {store: [schlüssel]}, clear: [stores] } */
export function write({ put = {}, del = {}, clear = [] }) {
  const names = [...new Set([...Object.keys(put), ...Object.keys(del), ...clear])];
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('Speichern abgebrochen'));
    for (const s of clear) tx.objectStore(s).clear();
    for (const [s, list] of Object.entries(del)) for (const k of list) tx.objectStore(s).delete(k);
    for (const [s, list] of Object.entries(put)) for (const v of list) tx.objectStore(s).put(v);
  });
}
