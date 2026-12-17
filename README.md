# OASENWERK

**Baue eine Wüste. Erwecke eine Oase.**

## Jetzt spielen

**→ [https://bonnydercoole.github.io/oasenwerk/](https://bonnydercoole.github.io/oasenwerk/)**

Einfach im Browser öffnen (Desktop, Tablet oder Handy). Kein Konto, keine Installation, keine Anmeldung. Spielstände bleiben lokal im Browser.

Selbst starten:

```bash
npm install
npm run dev
```

Danach <http://localhost:3000> öffnen. Alles Weitere (Steuerung, Regeln, Tests, Aufbau des Projekts) steht unten.

OASENWERK ist ein handgemachtes Aufbau-Spiel für den Browser: eine Wüsten-Oase aufbauen, Wasser durch den Sand leiten, Dattelpalmen pflanzen, mit Karawanen handeln und aus ein paar Lehmhütten eine blühende Gemeinschaft wachsen lassen. Alles läuft lokal im Browser, ohne Server und ohne Konto; Spielstände liegen im `localStorage`.

Die Grafik ist komplett im Code gezeichnet (Canvas 2D, isometrische Karte, Papierkorn, leicht versetzte Riso-/Siebdruckfarben). Es gibt keine externen Bilddateien. Die Schriften (Fraunces, DM Sans) werden als Paket mitgeliefert.

## Start

Voraussetzungen: Node.js (Version 20 oder neuer) und npm.

```bash
npm install
npm run dev
```

Danach die angezeigte Adresse öffnen (standardmäßig <http://localhost:3000>).

```bash
npm run build     # Produktionsbuild nach dist/
npm run preview   # Build lokal ansehen
```

Der Build nutzt relative Pfade (`base: "./"`), damit die `dist/`-Dateien auf GitHub Pages unter `/oasenwerk/` funktionieren. Der Einstieg ist `index.html`.

## Spielziel

Du beginnst mit drei Bewohnern, einem Lehmhaus, einem Brunnen und zwei Dattelpalmen. Das Auftragsbuch führt dich in acht Aufträgen vom ersten Gemüsebeet bis zu Schule, Tempel und allen Technologien. Danach darfst du frei weiterbauen.

Die wichtigsten Regeln:

- **Wasser** ist der Anfang von allem. Brunnen fördern Wasser und bewässern Pflanzen im Umkreis von 2 Feldern. Wassergräben müssen an einen Brunnen oder einen aktiven Graben anschließen, reichen bis zu 6 Felder weit (mit Bewässerungstechnik 9) und bewässern alle 8 angrenzenden Felder. Pflanzen ohne Wasser dürsten, welken und liefern keinen Ertrag mehr.
- **Bewohner** brauchen Wasser, Nahrung, ein Dach, Arbeit und gute Laune. Wachstum gibt es nur, wenn Wohnraum, Arbeitsplätze, Wasser- und Nahrungsreserven, Zufriedenheit und freie Arbeit stimmen. Bei akutem Mangel verlassen Bewohner die Oase.
- **Ressourcen**: Wasser, Nahrung, Lehm, Holz, Tonwaren, Stoff, Gewürze, Wolle, Münzen und Wissen. Holz kommt nur über Karawanen. Lehmgruben brauchen ein Lehmvorkommen, Töpferei und Weberei verarbeiten Rohstoffe zu Handelswaren.
- **Zeit**: Ein Spieltag dauert 240 echte Sekunden bei 1×. Es gibt drei Jahreszeiten (Regenzeit, Hitze, Sandsturm-Saison) mit je 6 Tagen und drei Wetterereignisse: Regen (Pflanzen sind kostenlos bewässert, Brunnen fördern mehr), Hitzewelle (mehr Wasserbedarf, weniger Ernte) und Sandsturm (deutlich weniger Ernte, langsamere Handwerksbetriebe). Mauern schützen Pflanzen und Ställe in den 8 Nachbarfeldern.
- **Handel**: Karawanen kommen regelmäßig, bringen Holz und eine weitere Ware mit und suchen Handwerksgüter, Nahrung und Gewürze. Preise schwanken täglich und hängen von Angebot, Nachfrage, Lagermenge und Gebäuden (Marktplatz, Karawanserei) ab.
- **Fortschritt**: 7 Technologien in vier Zweigen (schalten 6 Gebäude frei), 8 Aufträge mit Belohnungen, 5 Meilensteine und 13 Erfolge. Das Tutorial zeigt die ersten Schritte und lässt sich überspringen.
- **Steuern**: 0–25 % einstellbar. Über 10 % sinkt die Zufriedenheit.

## Steuerung

### Maus

| Aktion | Wirkung |
| --- | --- |
| Ziehen | Karte schwenken |
| Mausrad | Zoomen |
| Klick auf freies Feld (im Baumodus) | Gebäude setzen |
| Klick auf Gebäude | Infopanel mit Zustand, Wirkung, Personal und Abreißen |
| Rechtsklick | Baumodus beenden / Auswahl schließen |
| Klick auf Karawane | Handelsfenster öffnen |

### Touch

| Aktion | Wirkung |
| --- | --- |
| Mit einem Finger ziehen | Karte schwenken |
| Mit zwei Fingern | Zoomen |
| Tippen | Bauen oder auswählen |

Auf Handy und Tablet öffnet der Knopf „Bauen“ eine Schublade von links. Nach dem Setzen schließt sich der Baumodus automatisch.

### Tastatur

| Taste | Wirkung |
| --- | --- |
| `Leertaste` | Pause / Weiter |
| `1` `2` `3` | Zeitgeschwindigkeit |
| `B` | Baumenü |
| `Q` | Wasseransicht (bewässerte Felder) |
| `G` | Auftragsbuch & Dorf |
| `T` | Forschung |
| `H` | Handel |
| `E` | Erfolge |
| `M` oder `Esc` | Menü / Abbrechen |
| `Strg`+`Z` | Letzten Bau rückgängig machen |
| `W A S D` / Pfeiltasten | Karte bewegen |
| `+` `−` | Zoomen |
| `Pos1` | Oase finden |
| `F` | Ganze Karte zeigen |
| `Entf` | Ausgewähltes Gebäude abreißen (zweimal drücken: fragen, bestätigen) |

## Oberfläche

- **Ressourcenleiste** oben: Wasser und Bevölkerung sind anklickbar und öffnen die Detailansicht.
- **Wetter-Karte**: öffnet Wetter, Jahreszeit, Vorhersage und aktuelle Werte.
- **Zielkarte & Tutorial** links, **Dock** unten mit Bauen, Wasser, Aufträgen, Forschung, Handel, Erfolgen und Menü.
- **Infopanel** rechts beim Klick auf ein Gebäude: Status, Beschreibung, laufende Raten, Personal, Wirkung, Abreißen mit Bestätigung und Erstattung.
- **Modals** pausieren das Spiel. Das Handelsfenster lässt das Spiel weiterlaufen, bis die Karawane eingetroffen ist, und pausiert dann automatisch.
- **Speichern**: Autosave (regelmäßig, beim Verlassen und beim Schließen des Tabs), drei manuelle Spielstand-Plätze, Export und Import als JSON. Einstellungen (Ton, Lautstärke) werden separat gespeichert.
- **Ton**: WebAudio erzeugt Umgebung (Wind, Regen, Sturm, Nachtklang), Vogelrufe und Klick-/Spielgeräusche; im Menü abschaltbar und in der Lautstärke regelbar.

## Tests

```bash
npm test          # Logik-Tests (Vitest)
npm run test:e2e  # Browser-Tests (Playwright)
```

Für die Browser-Tests muss einmalig ein Browser installiert werden:

```bash
npx playwright install chromium
```

Die Playwright-Tests starten den Dev-Server bei Bedarf selbst (`playwright.config.js`, Port 3000).

- `tests/game.test.js`: Karte und Startzustand, Bauen/Abreißen/Rückgängig, Bewässerung, Welken, Wasserbilanz, Bevölkerungswachstum, Produktionsketten, Forschung, Aufträge, Tutorial, Wetter, Marktpreise, Karawanenhandel, Speichern/Laden, Export/Import, Determinismus.
- `tests/e2e/game.spec.js`: Startbildschirm und neues Spiel, Bauen per Klick, Rückgängig, Infopanel, Abriss, Tastatur und Kamera, alle Anzeige-Modals, Forschung, Karawanenhandel mit Auto-Pause, Speichern, Export/Import sowie ein Touch-Durchlauf auf Handy-Größe. Die Tests prüfen auch, dass keine Konsolenfehler auftreten.

## Projektstruktur

```
index.html              DOM-Grundgerüst (Startbildschirm, HUD, Panels, Modals)
src/main.js             App: Renderloop, Eingaben, Modal-Pause, Autosave, Speichern/Laden
src/styles.css          Gestaltung im Riso-/Siebdruck-Look, responsiv
src/audio.js            WebAudio-Klangmotor
src/game/               Spiellogik ohne DOM-Abhängigkeit
  constants.js          Zeit, Ressourcen, Jahreszeiten, Wetter, Formatierer
  rng.js                deterministischer Zufall
  map.js                prozedurale 40×40-Karte mit Start-Oase
  buildings.js          21 Gebäudetypen in 6 Kategorien
  tech.js               Technologien, Aufträge, Meilensteine, Erfolge, Tutorial
  state.js              Spielzustand, abgeleitete Daten, Speichern/Hydrieren
  sim.js                Simulation: Zeit, Wetter, Wasser, Pflanzen, Produktion, Bewohner
  economy.js            Wetterplan, Markt, Karawanen, Preise, Handel
  actions.js            Bauen, Abreißen, Rückgängig, Forschung, Steuern, Tutorial
  progress.js           Aufträge, Tutorial, Erfolge, Meilensteine
  save.js               localStorage-Spielstände, JSON-Export/Import, Einstellungen
  path.js, feed.js      Wegfindung und Meldungen
src/render/             Canvas-Grafik
  palette.js            Farbpalette
  sprites.js            Terrain- und Gebäudezeichnungen, Icons, Kartenvorschau
  renderer.js           isometrische Karte, Tag/Nacht, Wetter, Animationen, Startbildschirm-Szene
src/ui/                 Oberfläche (HUD, Baumenü, Infopanel, Modals) und SVG-Icons
tests/                  Logik- und Browser-Tests
```

## Technik-Hinweise

- Vite 8 mit Vanilla JavaScript (ES-Module), keine Laufzeit-Abhängigkeiten außer den Schriftpaketen.
- Spielstände unter dem Schlüsselpräfix `oasenwerk:v1:`; unbekannte oder zu neue Versionen werden mit einer Meldung abgelehnt.
- Die Spielschleife klemmt große Zeitschritte (Tab-Wechsel) auf 0,25 s und teilt die Simulation in kleine Schritte, damit Erträge und Preise stabil bleiben.
- Es werden keine Daten an einen Server gesendet.
