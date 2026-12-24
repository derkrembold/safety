# Ergebnisse im BDD-Reiter (#99)

Der BDD-Reiter hat jetzt denselben Ergebnisbereich wie Fehlerbaum und
Zuverlässigkeitsdiagramm (Anforderungen a bis c in `requirements/Binary Decision Diagram.md`).

![Ergebnisbereich für Ventil ODER (Pumpe 1 UND Pumpe 2)](bdd-results-99.png)

## Was berechnet wird

- **a)** Zuverlässigkeit R(t) und Ausfallwahrscheinlichkeit F(t) zur Missionsdauer.
- **b)** Verfügbarkeit A und Nichtverfügbarkeit U, sobald alle Reparaturraten angegeben sind.
- **c)** System-PFDavg zum Prüfintervall τ nach Konzept.md, daraus das SIL-Band.
- Dazu die minimalen Schnittmengen und die Tabelle der Komponenten.

Fehlende oder ungültige Raten werden wie in den anderen Reitern einzeln gemeldet. „Berechnen“
erzeugt einen Stand, der als veraltet markiert wird, sobald sich BDD oder Parameter ändern.
Dazu zählt auch das bloße Vertauschen von „funktioniert“ und „ausgefallen“: `resultsKey`
berücksichtigt jetzt den Ausgang jeder Verbindung.

## Wie

`buildBddFromBddDiagram()` in `src/core/bdd/editor.ts` übersetzt das gezeichnete BDD in
dieselbe Form (`Bdd`, ein reduziertes geordnetes BDD), die Fehlerbaum und
Zuverlässigkeitsdiagramm liefern. Danach läuft genau dieselbe Mathematik
(`calculateResults` in `src/fehlerbaum/results.ts`). Dafür kam nur ein dritter Adapter hinzu.
Die Übersetzung nutzt den Compiler der Monotonieprüfung aus #4 (`compileRoot`, Reihenfolge
wie gezeichnet), damit beide dasselbe Ergebnis sehen.

Voraussetzungen, sonst erscheint eine Meldung statt Werten
(„BDD unvollständig oder ungültig: …“):

- mindestens ein Knoten, nur bekannte Elemente,
- jeder Knoten hat eine Komponente, und beide Ausgänge sind verbunden
  („Der Ausgang „ausgefallen“ von „Pumpe 2“ ist nicht verbunden.“),
- genau ein oberster Knoten („Es gibt mehrere oberste Knoten (…). Ein BDD braucht genau
  einen.“), kein Kreis,
- monoton (dieselbe Meldung wie beim Verbinden),
- nicht zu groß für die Übersetzung (dieselbe Meldung wie beim Verlassen des Reiters).

## Tests

`src/fehlerbaum/results.bdd.test.ts`:

- Für Ventil ODER (Pumpe 1 UND Pumpe 2) stimmen R, F, A, U, PFDavg, Schnittmengen und die
  Komponentenliste mit dem Fehlerbaum derselben Funktion überein.
- Meldungen bei offenem Ausgang, mehreren obersten Knoten, leerem und nicht monotonem BDD.
- Ein bloßes Vertauschen der Ausgänge macht das Ergebnis veraltet.
- Für 1000 zufällige monotone BDDs entspricht die Ausfallwahrscheinlichkeit der
  Wahrheitstafel.

`src/tabs/Bdd.results.test.tsx` prüft dasselbe über die Oberfläche: Berechnen nach Import,
Meldung bei unvollständigem BDD, Veraltet-Markierung nach einer Änderung. In
`Bdd.test.tsx` suchen die Meldungen jetzt gezielt `.ft-notice`, weil der Ergebnisbereich
einen eigenen Status hat.

Revert-Probe: Ohne Ergebnisbereich, BDD-Adapter und Ausgang im Schlüssel schlagen 8 der 9
neuen Tests fehl. Der übrige prüft die Wahrheitstafel direkt am neuen Übersetzer. 485 Tests
in 46 Dateien bestanden, Build und Oxlint erfolgreich.

## Nachtrag: Codex-Review von PR #102

Beide Befunde betreffen Dateien, die der Editor selbst nie erzeugt, die sich aber importieren
lassen. In beiden Fällen entstanden Zahlen für ein ungültiges BDD.

1. **[P2] Mehrfach belegter Ausgang:** Bei zwei „ausgefallen“-Verbindungen eines Knotens
   entschied die Reihenfolge in der Datei über das Ergebnis (F = 0,16 oder 0). Jetzt meldet
   `buildBddFromBddDiagram()`: „Der Ausgang „ausgefallen“ von „A“ ist mehrfach verbunden.“
2. **[P2] Getrennter Kreis:** Zwei Knoten, die über „ausgefallen“ aufeinander zeigen, blieben
   unentdeckt, weil nur die Wurzel kompiliert wurde. Jetzt wird das ganze Diagramm auf Kreise
   geprüft („Das BDD enthält einen Kreis.“).

Außerdem werden Verbindungen aus einem Endknoten und Verbindungen ohne gültigen Ausgang
(weder `low` noch `high`) abgelehnt. Kreisfrei, mit genau einer Wurzel und nur mit Ausgängen
an Knoten hängt damit jeder Knoten an der Wurzel. Eine eigene Erreichbarkeitsprüfung ist
daher nicht nötig.

Tests: mehrfach belegter Ausgang in beiden Reihenfolgen, getrennter Kreis, Verbindung aus
einem Endknoten, ungültiger Ausgang. Mit dem vorherigen Stand schlagen alle vier fehl.
489 Tests in 46 Dateien bestanden, Build und Oxlint erfolgreich.
