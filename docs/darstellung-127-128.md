# Weniger Unruhe in den Zeichenflächen (#127, #128)

## #127: Keine Beschriftung an den BDD-Übergängen

Bisher stand an jeder Verbindung im BDD-Editor „funktioniert“ oder „ausgefallen“. Das entfällt.
Die Zweige unterscheiden sich weiterhin auf zwei Arten:

- **Linienart:** gestrichelt heißt funktioniert, durchgezogen heißt ausgefallen.
- **Ausgang:** unten links heißt funktioniert, unten rechts heißt ausgefallen.

Der Platz, den die Beschriftungen in der Größe der Zeichenfläche beansprucht haben
(`LABEL_BOX` in `src/tabs/Bdd.tsx`), fällt ebenfalls weg.

Folgendes bleibt unverändert:

- Die Namen der Verbindungen und Ausgänge für Tastatur und Screenreader, etwa
  „Ventil ausgefallen nach 1“ oder „Ausgang funktioniert Ventil“.
- Die Meldungstexte.
- Die Terminale „0 (funktioniert)“ und „1 (ausgefallen)“ in der Palette.

![BDD ohne Beschriftung](bdd-ohne-beschriftung-127.png)

Test: In `src/tabs/Bdd.test.tsx` prüft ein Test, dass eine Verbindung keinen Text mehr
enthält. Gegen den alten Code schlägt er fehl.

## #128: Kein weißer Rahmen beim Anklicken

**Ursache.** Elemente, Verbindungen und Anschlüsse sind fokussierbare SVG-Gruppen mit
`tabindex`. Chromium (und damit Edge) zeichnet für solche Gruppen bei jedem Fokus einen
eigenen hellen Rahmen, auch nach einem Mausklick. Im echten Chromium nachgemessen hatte das
angeklickte Element `outline: auto rgb(238, 238, 238) 5px`, obwohl `:focus-visible` nicht
zutraf. Die eigenen Regeln aus #20 greifen nur bei `:focus-visible` und waren nicht beteiligt.

**Lösung.** Eine globale Regel in `src/index.css`:

```css
:focus:not(:focus-visible) { outline: none; }
```

Damit gilt in allen drei Editoren dasselbe:

- **Anklicken** mit Maus, Stift oder Touch: Es erscheint kein Rahmen, nur die
  Auswahl-Hervorhebung.
- **Tab-Bedienung** (#20): Der blaue Fokusrahmen bleibt. Im Chromium nachgeprüft:
  `:focus-visible` trifft zu, `outline: solid rgb(122, 162, 247)`.

| Vorher (Klick auf ODER 1) | Nachher |
|---|---|
| ![vorher](fokusrahmen-128-vorher.png) | ![nachher](fokusrahmen-128-nachher.png) |

**Im Browser geprüft (headless Chromium)**, Klick jeweils auf ein Element, eine Verbindung
und einen Anschluss:

- **Fehlerbaum:** Element ODER 1 hatte den weißen Rahmen, jetzt keinen mehr.
- **Zuverlässigkeitsdiagramm:** drei Verbindungen hatten den weißen Rahmen, jetzt keinen
  mehr. Blöcke und Anschlüsse sind HTML-Buttons und hatten nie einen.
- **BDD:** zwei Verbindungen hatten den weißen Rahmen, jetzt keinen mehr. Knoten und
  Anschlüsse hatten nie einen.

**Test.** jsdom kennt `:focus-visible` nicht, die Wirkung lässt sich dort nicht prüfen.
`src/focus.test.ts` hält deshalb beide Regeln in `index.css` fest: die neue und die
Tastaturregel aus #20. Damit der Test die CSS-Datei lesen kann, verarbeitet Vitest nur
`src/index.css` (`test.css.include` in `vite.config.ts`). Gegen den alten Code schlägt der
Test für die neue Regel fehl.

Gesamt: 507 Tests in 49 Dateien bestanden, Build und Oxlint ohne Fehler.

## Nachtrag: Codex-Review PR #129

**Tests über die Oberfläche je Editor** (`src/focus.integration.test.tsx`). In Fehlerbaum,
Zuverlässigkeitsdiagramm und BDD wird mit dem echten CSS aller Dateien geprüft:

- **Mausklick:** Das Element ist ausgewählt und fokussiert, hat aber keinen Rahmen.
- **Tastatur:** Nach einem Tab-Tastendruck zeigt dasselbe Element den Rahmen
  `2px solid` in Akzentfarbe.

Die Tests sind möglich, weil jsdom die Heuristik für `:focus-visible` nachbildet: Nach einer
Zeigereingabe trifft sie nicht zu, nach einer Tastatureingabe schon. Chromiums
Standardrahmen fehlt in jsdom. Der Test stellt ihn deshalb mit minimaler Spezifität vor das
App-CSS, sodass jede App-Regel ihn überstimmt, wie im Browser.

Gegenproben:

- Mit dem CSS von master schlagen alle drei Editor-Tests fehl.
- Mit einer eingeschleusten Editorregel `.rbd-lines g:focus { outline: … }` bzw.
  `.rbd-lines g:focus-visible { outline: none }` schlagen die RBD- und BDD-Tests sowie die
  statischen Prüfungen fehl.

**Statische Prüfung über alle CSS-Dateien** (`src/focus.test.ts`):

- Keine Regel setzt bei bloßem `:focus` einen Rahmen.
- Keine Regel schaltet den Tastaturrahmen ab.

Vitest verarbeitet dafür CSS nur bei ausdrücklichem `?inline`-Import (`test.css.include` in
`vite.config.ts`). Normal importiertes CSS bleibt in den übrigen Tests wirkungslos. Ein
Versuch, alles CSS zu verarbeiten, hat drei bestehende Tests gebrochen.

**Firefox und Edge** sind auf dem Entwicklungsrechner nicht installiert. Die Prüfung dort
steht noch aus und erfolgt von Hand. Erwartung:

- **Edge** verwendet dieselbe Engine wie Chromium und sollte sich gleich verhalten.
- **Firefox** zeichnet seinen Standardrahmen nur bei `:focus-visible`. Dort war vermutlich
  nie ein Rahmen beim Klicken zu sehen. Die neue Regel ändert für Firefox nichts.

**Aufräumen:** veralteten Kommentar zur Beschriftungsfläche in `Bdd.tsx` entfernt.

513 Tests in 50 Dateien bestanden, Build und Oxlint ohne Fehler.
