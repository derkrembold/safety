# BDD aus Zuverlässigkeitsdiagramm und Fehlerbaum ableiten (#84)

Teilaufgabe d aus `requirements/Zuverlaessigkeitsdiagramm.md`, BDD-Teil. Nach einer
inhaltlichen Änderung im Zuverlässigkeitsdiagramm wird beim Verlassen des Reiters neben dem
Fehlerbaum (#58) jetzt auch das BDD abgeleitet.

**Auch aus dem Fehlerbaum.** Beim Verlassen des Fehlerbaums entsteht ebenfalls ein neues BDD,
nicht nur ein neues Zuverlässigkeitsdiagramm. Das stand nicht im Issue. Ohne diese Ableitung
würde das BDD nach Änderungen im Fehlerbaum veralten. Mit #100 (BDD → beide anderen) gilt
jetzt durchgehend: Der aktive Reiter ist die Quelle, die beiden anderen werden abgeleitet.

## Ableitung (`deriveBddDiagram` in `src/sync/bddFunction.ts`)

- **Grundlage** ist das reduzierte geordnete BDD aus dem Kern (`buildBdd`).
- **Variablenreihenfolge** beim Zuverlässigkeitsdiagramm: die Flussreihenfolge, wie schon beim
  Fehlerbaumvergleich. Parallele Blöcke stehen dadurch nebeneinander, das BDD bleibt klein.
  Beim Fehlerbaum: die Reihenfolge, in der die Komponenten im Baum vorkommen.
- **Knoten:** ein `BDD_NODE` je Entscheidung, mit dem Verweis auf die Komponente des Blocks bzw.
  Ereignisses. Es entstehen keine Kopien. „funktioniert“ (`low`) und „ausgefallen“ (`high`)
  führen zu den Nachfolgern, Terminale 0 und 1 je höchstens einmal.
- **Anordnung von oben nach unten:**
  - eine Zeile je Komponente in der Variablenreihenfolge;
  - die Terminale in der untersten Zeile, 0 links von 1;
  - innerhalb einer Zeile unter den Ausgängen, die zu einem Knoten führen, mit freien Wegen
    (siehe zweiter Nachtrag).

  Jede Verbindung führt dadurch nach unten.
- **Leeres Quelldiagramm:** ergibt ein leeres BDD.
- **Kommentare** auf der BDD-Fläche bleiben erhalten.
- **Herkunft:** `provenance.derivedFrom` nennt die Quelle.

![Abgeleitetes BDD: Ventil in Serie mit zwei parallelen Pumpen](bdd-abgeleitet-84.png)

## Rückfrage und Fehler

- **Rückfrage:** Vor dem Überschreiben wird nachgefragt, wenn das vorhandene BDD nicht leer ist
  und nicht dieselbe Funktion beschreibt wie die Quelle beim Betreten (`bddTargetMatches`).
  Ein unvollständiges oder nicht monotones BDD passt nie.
- **Gemeinsame Frage:** Alle Ziele, die nicht passen, stehen in einer gemeinsamen Rückfrage
  (`overwriteConfirm`), zum Beispiel: „Fehlerbaum und BDD passen nicht zum
  Zuverlässigkeitsdiagramm, sie wurden unabhängig erstellt oder geändert. Beide werden jetzt
  überschrieben. Fortfahren?“ Die bisherigen Texte für ein einzelnes Ziel bleiben
  wortgleich.
- **Zu groß:** Überschreitet das BDD die Knotengrenze (Standard 100 000, wie bei der
  Berechnung), schlägt der Wechsel mit einer Meldung fehl. Alle Diagramme bleiben dann
  unverändert.

## Aufräumen

Der Funktionsvergleich über BDDs (`bddKey`, `bddExpression`, `sameFunction`) liegt jetzt in
`src/sync/bddFunction.ts`. Dieses Modul hängt nur vom Kern ab, damit sich die drei
Sync-Module nicht gegenseitig importieren.

In `App.tsx` nennen RBD und Fehlerbaum jetzt je zwei Ableitungsziele für das Protokoll. Der
Protokolltest in `Zuverlaessigkeitsdiagramm.logging.test.tsx` erwartet deshalb zwei
`diagram-derived`-Einträge.

## Tests

`src/sync/toBdd.test.ts` (16 Tests):

- Serie und Parallel als BDD-Struktur.
- Komponentenidentität.
- Anordnung: oben, Zeilen, Terminale, alle Kanten nach unten.
- Gültig und monoton; das BDD lässt sich anschließend ohne Änderung verlassen.
- Verschieben ändert nichts, leeres Diagramm ergibt leeres BDD, Kommentare bleiben.
- Zu groß.
- Rückfrage: passt, unabhängig erstellt, gemeinsam für Fehlerbaum und BDD, unvollständiges BDD.
- Texte der Rückfrage.
- Ableitung aus dem Fehlerbaum.
- 300 zufällige verschachtelte Serien-/Parallelstrukturen: Das BDD aus dem Fehlerbaum und das
  BDD aus dem Zuverlässigkeitsdiagramm haben dieselbe Ausfallwahrscheinlichkeit wie die Quelle.

`src/sync/toBdd.integration.test.tsx`: Zwei Blöcke in Serie werden über die Oberfläche
verbunden. Beim Wechsel ins BDD erscheinen die erwarteten vier Verbindungen. Es gibt keine
Rückfrage, und das Zurückwechseln geht ohne Sperre.

Revert-Probe:

- Mit den Sync-Modulen von master schlagen 12 der 16 Unit-Tests fehl. Die übrigen 4 prüfen
  Verhalten, das schon vorher galt, oder nur Texte.
- Mit dem `rbdToFaultTree.ts` von master schlägt der Oberflächentest fehl.

530 Tests in 52 Dateien bestanden, Build und Oxlint ohne Fehler.

## Nachtrag: Codex-Review PR #130, erste Runde (überholt)

*Die hier beschriebene Suche ist durch den zweiten Nachtrag ersetzt.*

**Befund:** Bei einer Serie A → B → C → D lief die Verbindung von A nach 1 durch den Kreis
von B. Codex hat rund 6,5 px Überdeckung gemessen.

**Lösung: Wege freiräumen** (`clearPaths` in `src/sync/bddFunction.ts`). Nach dem Grundraster
wird jede gezeichnete Verbindungskurve (`bddEdgePoints`, wie im Editor) gegen alle fremden
Knoten geprüft, mit 8 px Mindestabstand. Gibt es Treffer, rückt ein beteiligter Knoten auf
einen freien Platz seiner Zeile. Beteiligt sind das Hindernis und die beiden Enden der
Verbindung. Gewählt wird der Platz, der die Zahl der Treffer am stärksten senkt, das Raster
hat halbe Spaltenbreiten. Hilft keine einzelne Verschiebung, werden zwei Knoten zugleich
verschoben, sofern höchstens 12 Knoten beteiligt sind. Es wird nur verschoben, wenn die Zahl
sinkt, deshalb endet die Suche immer.

**Rechenbudget:** Die Suche hat ein festes Budget in geprüften Linienpunkten. Ein Zähler
statt einer Uhr hält das Ergebnis reproduzierbar. Gemessen: höchstens etwa 30 ms bei
zufälligen BDDs bis 56 Knoten, 11 ms bei 82 Knoten. Eine einfachere Ausweichregel hatte
bei der Parallelschaltung gependelt. Eine Version ohne Budget brauchte bei 45 Knoten
9,5 s.

**Ergebnis:** Keine Verbindung läuft mehr durch einen fremden Knoten. Verbindungen dürfen
sich weiterhin gegenseitig kreuzen. Am Eingang von 0 und 1 laufen mehrere Linien zusammen,
weil es jedes Terminal nur einmal gibt.

![Serie A → B → C → D nach dem Freiräumen](bdd-abgeleitet-84-serie.png)

**Neue Tests** (`src/sync/toBdd.test.ts`). Die Prüfung tastet jede gezeichnete Kurve mit
400 Punkten ab und prüft sie gegen das Rechteck jedes fremden Knotens. Zusätzlich darf sich
kein Knoten mit einem anderen überlappen.

- Serie aus vier Blöcken: keine Überschneidung.
- Parallelschaltung aus vier Blöcken: keine Überschneidung.
- Die 300 zufälligen Strukturen prüfen jetzt auch freie Wege und Überlappungsfreiheit, je für
  das BDD aus dem Fehlerbaum und das aus dem RBD, also 600 BDDs.

Mit der vorigen Anordnung schlagen alle drei fehl. 532 Tests bestanden, Build und Oxlint
ohne Fehler.

## Nachtrag: Codex-Review PR #130, zweite Runde

**Befund:** Die Suche mit festem Budget hat bei einer Serie aus zwölf Blöcken und bei zehn
parallelen Blöcken zwischen S und E wieder Verbindungen durch fremde Knoten gelassen. Eine
Suche mit Budget kann Schnittfreiheit grundsätzlich nicht zusichern.

**Lösung: konstruktiv statt Suche.** Die Suche und ihr Budget sind entfernt.

1. **Linienführung** (`bddEdgeCurve` in `src/core/bdd/editor.ts`, ersetzt `bddEdgePoints`).
   Liegt das Ziel mehr als 56 px tiefer, läuft die Linie senkrecht unter dem Ausgang hinab
   und biegt erst in einem 56 px hohen Bogen über dem Ziel ab. Dieser Bogen liegt in der
   Lücke zwischen zwei Zeilen (Zeilenabstand 130 px, Knoten 64 px hoch), dort stehen keine
   Knoten. Liegt das Ziel höher oder kaum tiefer, bleibt der bisherige symmetrische Bogen.
2. **Anordnung** (`placeRows` in `src/sync/bddFunction.ts`), Zeile für Zeile von oben nach
   unten. Jede Verbindung über mehr als eine Zeile reserviert ihre senkrechte Bahn in den
   Zeilen dazwischen. Ein Knoten, der hineinragen würde, rückt rechts daneben, mit 8 px
   Abstand. Sonst strebt jeder Knoten unter die Ausgänge, die zu ihm führen.

Damit schneidet keine Verbindung einen fremden Knoten, für jede Größe und ohne Rechenbudget.
Der Aufwand wächst mit Zeilen mal Verbindungen.

**Nur für abgeleitete BDDs** (Entscheidung Derk): Die senkrechte Linienführung hängt an der
neuen optionalen Diagrammeigenschaft `routing: 'lanes'` (`DiagramDocument`).

- Die Ableitung aus RBD oder Fehlerbaum setzt sie. Der Editor behält sie beim Bearbeiten,
  etwa beim Verschieben.
- Gespeichert und geladen wird sie mit dem Projekt, ein unbekannter Wert wird abgewiesen.
- Selbst gezeichnete BDDs haben sie nicht und behalten den bisherigen symmetrischen Bogen.
- Eine Kopplung an `provenance.origin` reicht nicht: Jede Bearbeitung im Editor setzt die
  Herkunft auf „authored“. Ein abgeleitetes BDD würde dann schon beim ersten Verschieben in
  den alten Bogen zurückfallen.

Ändert sich RBD oder Fehlerbaum, wird das BDD wie bisher beim Verlassen des Reiters neu
abgeleitet und erhält wieder freie Wege.

| Serie A–F | Parallelschaltung P1–P4 zwischen S und E |
|---|---|
| ![Serie](bdd-abgeleitet-84-serie.png) | ![Parallel](bdd-abgeleitet-84-parallel.png) |

**Neue Tests** (`src/sync/toBdd.test.ts`):

- Serie aus zwölf Blöcken.
- Zehn parallele Blöcke zwischen S und E, Kanten paarweise angelegt, wie im Review.
- Serie aus 40 Blöcken und 60 zufällige tiefe Strukturen mit 12 Komponenten (BDDs mit über
  30 Knoten). Freie Wege und keine Überlappung.
- Oberfläche (`src/sync/toBdd.integration.test.tsx`): Ein abgeleitetes BDD zeichnet lange
  Verbindungen senkrecht mit Bogen, auch nach dem Verschieben eines Knotens. Ein selbst
  gezeichnetes BDD behält den symmetrischen Bogen. Gegenproben: Mit „immer senkrecht“ schlägt
  der zweite Test fehl, mit „nie senkrecht“ der erste.
- Speichern (`src/core/serialization.test.ts`): `routing` bleibt erhalten, fehlt bei selbst
  gezeichneten BDDs, ein unbekannter Wert wird abgewiesen.

Die 600 Zufalls-BDDs der ersten Runde laufen weiter. Gegen die Fassung der ersten Runde
schlagen die drei neuen Ableitungstests fehl. 539 Tests in 52 Dateien bestanden, Build und Oxlint
ohne Fehler.

## Nachtrag: Codex-Review PR #130, dritte Runde

**Befund (Testgüte):** `sampleEdge` (`src/shared/rbdGeometry.ts`) hat das gerade Vorstück
(`lead`) nur waagerecht abgetastet, wie es im RBD vorkommt: y blieb konstant. Senkrechte
Vorstücke im BDD wurden dadurch nicht geprüft. Die gezeichnete Linie war richtig, nur die
Kollisionsprüfung der Tests war auf diesem Abschnitt blind.

**Fix:** Beim Vorstück werden jetzt x und y interpoliert. Für das RBD ändert sich nichts,
dort ist y am Anfang und Ende des Vorstücks gleich.

**Regressionstests** (`src/sync/toBdd.test.ts`):

- `sampleEdge` trifft für `bddEdgeCurve((55, 55), (432, 455), lanes)` den Kreis mit Radius 32
  um (55, 255) auf dem senkrechten Abschnitt. Das ist Codex' Beispiel.
- Die Kollisionsprüfung erkennt einen absichtlich auf die senkrechte Bahn gesetzten Knoten.

Gegen das alte `sampleEdge` schlagen beide fehl. Alle Tests auf freie Wege bestehen auch mit
der korrigierten Abtastung. 541 Tests bestanden, Build und Oxlint ohne Fehler.
