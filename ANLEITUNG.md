# Zazaki-Karten: Anleitung

Persönliche Satzkarten mit Wiederholungsplan, als Web-App für das iPhone. Kein Konto, kein Server, keine Tracker, keine Abhängigkeiten. Zazaki-Sätze bringt sie nur im **Kartenpaket Woche 1** mit. Dazu kommen drei markierte Platzhalter, die du ersetzt.

## Auf das iPhone bringen

Damit die App offline läuft, muss sie einmal über eine **https-Adresse** geladen werden. Aus der Dateien-App heraus funktioniert sie nicht. Hosten musst du nur den Inhalt des Ordners `docs`. Deine Karten werden dabei nie hochgeladen.

### GitHub Pages

1. Auf github.com in diesem Repository „Settings“, dann „Pages“ öffnen.
2. Unter „Source“ „Deploy from a branch“ wählen, Branch `main`, Ordner `/docs`, speichern.
3. Nach ein bis zwei Minuten steht dort die Adresse.

Bei kostenlosen GitHub-Konten muss das Repository dafür öffentlich sein; sichtbar ist nur der App-Code, nie deine Karten.

Jeder andere Anbieter für statische Dateien geht ebenso, z. B. Cloudflare Pages, Netlify oder Vercel. Ein Build-Befehl ist nicht nötig, das Ausgabeverzeichnis ist `docs`.

### Installieren

1. Adresse in **Safari** öffnen, „Teilen“, dann „Zum Home-Bildschirm“.
2. App **vom Home-Bildschirm** starten und erst dort Karten anlegen. Safari und die installierte App speichern getrennt.
3. Bleib bei dieser Adresse. Bei einem Umzug: vorher sichern, danach importieren.

## Lokal am Computer starten

```bash
python3 -m http.server 8080 --directory docs
```

Dann http://localhost:8080 öffnen. Ein iPhone im selben WLAN kann die App über die IP-Adresse des Computers zwar ansehen, aber ohne https nicht offline nutzen. Lege dort keine echten Karten an.

## Kartenpaket Woche 1

Unter „Heute“ auf „Kartenpaket Woche 1 laden“ tippen (später auch unter „Mehr“). Das legt 10 Sätze mit Quelle und Grammatikhinweis an. Karten, die es schon gibt, werden übersprungen; eigene Karten und Lernstand bleiben unverändert. Gelöschte Paketkarten lassen sich unter „Mehr“ wieder laden.

Jede Paketkarte hat eine **Aussprache-Hilfe nach Keskin-Alphabet, keine Aufnahme**. Schon geladene Paketkarten bekommen sie beim nächsten App-Start, sofern ihr Zazaki-Satz unverändert ist. Die Zeichen erklärt „Mehr“ unter „Aussprache-Zeichen“. Zum echten Hören: Zone Ma oder Zazakî Quiz.

Jeder Paketsatz hat eine **synthetische Stimme** (Meta MMS-TTS, CC BY-NC 4.0): „Anhören“ spielt langsam, „Originaltempo“ normal, beides auch offline. Es ist eine Computerstimme, Betonung und Laute können abweichen. Änderst du den Wortlaut eines Satzes, entfällt sie dort.

Acht der zehn Paketkarten haben zusätzlich den Link **„Echte Sprecher anhören“** mit einem Hörbeispiel auf Instagram, nur verlinkt und mit Quellenhinweis. Ohne Link sind „Ich heiße Hesen.“ und „Wo wohnst du?“. Die Begrüßung steht als „Ma ve xêr di!“ im Paket: Keskin schreibt „be“, in Pilemurîye wird „ve“ gesprochen (von Muttersprachlerin bestätigt). Schon geladene Karten werden einmalig angepasst, wenn dort noch „Ma be xêr di!“ steht; eigene Änderungen und Lernstand bleiben.

Sechs Paketkarten haben eine **Merkhilfe**. Auch Hör-Links und Merkhilfen werden bei schon geladenen Karten nachgetragen; ein von dir geleertes oder geändertes Feld bleibt so.

## Der Tag in drei Schritten

Unter „Heute“ stehen Fortschritt und nächster Schritt:

1. **Wiederholen** und 2. **Neue Karten** (höchstens 2): zusammen 8 Minuten.
3. **Anhören & Nachsprechen:** 12 Minuten. Geübt werden alle begonnenen Sätze, wackelige zuerst. Der Schritt ist erledigt, wenn alle geübt oder die 12 Minuten um sind.

Beide Zeiten sind unter „Mehr“ einstellbar.

## Sprechen

Der Bereich „Sprechen“ zeigt alle 10 Paketsätze (danach eigene Karten) und welche du heute schon geübt hast. Je Satz: anhören, „Nachsprechen aufnehmen“, eigene Aufnahme abspielen, „Vergleich: Original → Ich“, neu aufnehmen oder löschen. Den Aufnahme-Knopf gibt es auch auf der Rückseite jeder Karte.

- Aufnahmen bleiben in diesem Browser, je Satz die letzte, höchstens 20 Sekunden. Nichts wird hochgeladen, sie stecken auch nicht in der Sicherung.
- Beim ersten Mal fragt das iPhone nach dem Mikrofon. Ohne Erlaubnis lässt sich ein Satz mit „Ohne Aufnahme laut nachgesprochen“ abhaken. Hast du abgelehnt: iPhone-Einstellungen, Safari, „Mikrofon“.

## Karten

| Feld | Pflicht zum Lernen | Hinweis |
|---|---|---|
| Deutscher Satz | ja | Vorderseite |
| Zazaki-Satz | ja | genau wie in der Quelle, z. B. für Ost-Dêrsim |
| Aussprache-Hilfe | nein | Lesehilfe unter dem Zazaki-Satz, keine Aufnahme |
| Merkhilfe | nein | Eselsbrücke, steht unter der Aussprache; leer wird nichts angezeigt |
| Hör-Link | nein | nur https; öffnet z. B. ein Video außerhalb der App |
| Quelle | ja | Titel, Autor, Seite oder Webseite |
| Nutzungsrecht | ja | rechtmäßig im Besitz oder frei lizenziert |
| Audio | nein | Datei **oder** Link, auf Wunsch nur ein Ausschnitt |
| Grammatikhinweis | nein | erscheint auf der Rückseite |

Unvollständige Karten werden gespeichert, aber nicht abgefragt.

- **Audiodatei:** wird auf dem iPhone gespeichert, läuft offline und steckt in der JSON-Sicherung. MP3, M4A und WAV sind die sichere Wahl, höchstens 50 MB. Dieselbe Datei wird für mehrere Karten nur einmal gespeichert.
- **Audio-Link:** nur https und nur mit Internet. Direkte Audio-Adressen (etwa `.mp3`) spielt die App ab, andere Seiten öffnest du im Browser. Die App lädt vom Link nichts herunter und liest keine Seiten aus. Der Anbieter sieht die Anfrage erst, wenn du tippst.

## So plant die App

| Stufe | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|---|
| Tage bis zur Wiederholung | gleich | 1 | 3 | 7 | 14 | 30 | 60 | 120 | 240 |

- **Nochmal** (Again): Stufe 0. **Schwer** (Hard): Stufe bleibt, mindestens 1. **Gut** (Good): +1. **Leicht** (Easy): +2.
- **Neue Karten:** höchstens 2 pro Tag an 5 frei wählbaren Tagen pro Woche (Mo bis So), einstellbar unter „Mehr“.
- **8 Minuten Karten:** erst fällige, dann neue. Läuft die Zeit ab, bleibt der Rest einfach liegen. Nachsprechen ändert keine Termine.
- **Abrufquote:** gewusste Wiederholungen der letzten 30 Tage. Der erste Lerntag einer Karte zählt nicht.
- **Serie:** bis zu 2 Pausentage am Stück unterbrechen sie nicht. Ausblendbar.

## Sichern und übertragen

- **JSON** ist die vollständige Sicherung: Karten, Audiodateien, Verlauf, Einstellungen. Am besten alle ein bis zwei Wochen in „Dateien“ ablegen; die App erinnert nach 14 Tagen.
- **CSV** enthält nur Texte und Links. Zum Import genügen `deutsch` und `zazaki`; weitere Spalten: `aussprache`, `hoer_link`, `quelle`, `nutzungsrecht` (`besitz` oder `frei`), `grammatik`, `merkhilfe`, `audio_link`, `audio_start`, `audio_ende`, `pausiert`. Mit der Spalte `id` aus dem Export werden bestehende Karten aktualisiert, ihr Lernstand bleibt.

Wer die App vom Home-Bildschirm löscht, löscht auch die Karten darin.

## Für Änderungen am Code

`core.js` Planung und Statistik, `io.js` Import/Export, `db.js` Speicher, `audio.js` Wiedergabe, `record.js` Aufnahme, `app.js` Oberfläche, `pack.js` Kartenpaket, `sw.js` Offline-Betrieb. Nach jeder Änderung in `sw.js` die `VERSION` erhöhen, sonst behalten installierte Geräte die alte Fassung. Das gilt auch, wenn Stimmen ersetzt werden: Die App nimmt sie aus `docs/audio-woche1-1.js` bis `-4.js` (MP3 als Data-URI), nur wenn dort eine fehlt aus `docs/audio/woche1/`. `tools/stimmen.py` erzeugt MP3-Dateien für diesen Ordner.

```bash
npm test
```

```bash
npm run test:browser
```

Der zweite Test braucht zusätzlich Playwright.
