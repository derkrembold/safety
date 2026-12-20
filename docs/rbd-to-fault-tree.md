# Ableitung des Fehlerbaums aus dem Zuverlässigkeitsdiagramm (Issue #58)

Agent: Claude Code.

Umgesetzt nach dem am 20.12.2026 festgelegten Synchronisierungsmodell (Konzept.md, PR #86):
Der aktive Reiter ist die Quelle, übernommen wird beim Verlassen, ein Reiter lässt sich
nur gültig verlassen.

## Verhalten

Beim Verlassen des Reiters Zuverlässigkeitsdiagramm (über die Reiterleiste oder die
Befehlspalette) entscheidet `leaveRbd()` in `src/sync/rbdToFaultTree.ts`:

| Situation | Ergebnis |
|---|---|
| Inhalt seit dem Betreten unverändert (auch: nur verschoben, nur angeschaut, gerade importiert) | Wechsel, nichts wird abgeleitet |
| Inhalt geändert, Diagramm unvollständig oder ungültig | Wechsel verhindert, Meldung nennt die betroffenen Blöcke |
| Inhalt geändert, Diagramm gültig oder durch Löschen leer geworden | Fehlerbaum wird neu abgeleitet, dann Wechsel |
| wie oben, aber der vorhandene Fehlerbaum passt nicht zum Stand beim Betreten | vorher Rückfrage; bei Ablehnung bleibt man im Reiter, nichts ändert sich |

„Inhalt“ sind Blöcke, ihre Komponenten und die Verbindungen, nicht die Positionen
(`contentSignature()`). Der Vergleichsstand wird beim Betreten des Reiters und bei jedem
Import neu gesetzt. Dadurch ändern Import und bloßes Wechseln nichts, und ein Reiter, in
dem nie etwas gebaut wurde, leert den Fehlerbaum nicht.

„Passt nicht“ heißt: Der vorhandene, nicht leere Fehlerbaum beschreibt eine andere
logische Funktion als das Zuverlässigkeitsdiagramm beim Betreten, verglichen über die
minimalen Schnittmengen (`faultTreeMatches()`). Das trifft auf unabhängig gebaute
Fehlerbäume aus älteren Dateien zu und auf Fehlerbäume, die im Fehlerbaum-Reiter von Hand
geändert wurden. Ein zuvor abgeleiteter Fehlerbaum passt immer, deshalb gibt es dort keine
erneute Rückfrage.

Die Meldung beim verhinderten Wechsel nennt die Blöcke konkret, zum Beispiel:
„Das Zuverlässigkeitsdiagramm ist noch nicht vollständig. „Block 1“ und „Block 2“ haben
beide keinen Eingang. Nur der Startblock darf ohne Eingang sein. …“

## Übersetzung

`rbdGateTree()` arbeitet auf der logischen Funktion, nicht auf der Zeichnung:

1. Ausfallfunktion des Diagramms wie bisher für die Ergebnisse (`rbdFailureExpression()`,
   aus `buildBddFromRbdDiagram()` herausgelöst).
2. Minimale Schnittmengen der Funktion und minimale Pfadmengen (Schnittmengen der dualen
   Funktion), beide über das vorhandene `minimalCutSets()`.
3. `readOnceTree()` in `src/core/logic/readOnce.ts` zerlegt rekursiv: Zerfallen die
   Schnittmengen in Gruppen ohne gemeinsame Komponenten, ist das eine **Serie → ODER**.
   Zerfallen die Pfadmengen so, ist es eine **Parallelschaltung → UND**. Für monotone
   Funktionen trifft genau eins von beiden zu, solange die Struktur Serie/Parallel ist.
4. Wo keins von beiden zerfällt (Brückenschaltung, oder dieselbe Komponente an mehreren
   Stellen), wird dieser Teil als ODER seiner minimalen Schnittmengen dargestellt. Das ist
   immer korrekt, aber weniger anschaulich.

Weil die Zerlegung auf der Funktion arbeitet, wird auch eine vollständig überkreuzte
Verschaltung richtig erkannt. Derks Beispiel vom 20.12.2026 (drei Parallelpaare, jeder
Block eines Paars mit beiden Blöcken des nächsten verbunden) ergibt
`ODER(B7, UND(B1,B4), UND(B2,B5), UND(B3,B6), B8)`, obwohl der Graph selbst keine reine
Serien-/Parallelschaltung ist.

Folgen dieser Entscheidung:

- Logisch überflüssige Blöcke verschwinden. Beispiel: `A` in Serie mit `(A parallel B)`
  ist logisch nur `A`, `B` taucht im Fehlerbaum nicht auf.
- Dieselbe Komponente auf mehreren Zweigen wird zu einem Eingangsereignis zusammengefasst,
  soweit die Funktion das hergibt. Die Komponentenidentität bleibt immer erhalten, es
  entstehen keine Kopien in der Registry.

## Fehlerbaum-Dokument

- Eingangsereignisse heißen wie ihre Komponente, Verknüpfungen „ODER n“/„UND n“ in
  Lesereihenfolge. Kinder sind in Flussrichtung des Zuverlässigkeitsdiagramms sortiert.
- Automatisches Layout: TOP oben, jede Ebene 120 px tiefer, jeder Teilbaum bekommt so viel
  Breite, wie seine Eingänge samt Beschriftung brauchen.
- `provenance: { origin: 'derived', derivedFrom: 'zuverlaessigkeitsdiagramm' }`.
- Kommentare auf der Fehlerbaum-Zeichenfläche bleiben erhalten, sie gehören zu keinem
  Element.

## Bewusst nicht Teil dieses Issues

- Den Fehlerbaum-Reiter verlassen ist weiterhin immer möglich, die Gegenrichtung ist #85.
- Das BDD als Ziel ist #84.
- `provenance.stale` bleibt im Datenmodell, wird aber nicht mehr gesetzt. Die Markierung
  „veraltet“ gibt es im neuen Modell nicht. Das Feld zu entfernen wäre eine eigene
  Formatänderung.
- Komponenten, die nur im überschriebenen Fehlerbaum vorkamen, bleiben in der Registry,
  genau wie beim Löschen von Elementen bisher auch.

## Verifikation am 20. Dezember 2026

359 Tests in 34 Dateien bestanden. Neu sind:

- `src/sync/rbdToFaultTree.test.ts` (20): Serie, Parallel, verschachtelt, überkreuzte
  Parallelpaare, einzelner Block, Brücke, mehrfach verwendete Komponente, gleiche
  Ergebnisse (R(t), PFDavg) in beiden Reitern, ladbar im Fehlerbaum-Editor mit TOP oben,
  Kommentare bleiben, Meldungstexte, sowie alle Fälle von `leaveRbd()`.
- `src/sync/rbdToFaultTree.integration.test.tsx` (9) über die echte Oberfläche: Ableitung
  beim Wechsel, verhinderter Wechsel mit Meldung (auch über die Befehlspalette), leeres
  Diagramm, Anordnung des Fehlerbaums bleibt beim reinen Verschieben erhalten,
  Protokollierung, Import ohne Änderung, Rückfrage mit Ablehnen und Zustimmen, keine
  Rückfrage bei abgeleitetem Fehlerbaum.

Revert-Probe: Gegen das alte `App.tsx` schlagen 7 der 9 Oberflächentests fehl. Die beiden
übrigen (leeres Diagramm, Import ohne Änderung) prüfen, dass die neue Logik nicht zu viel
tut, und sind deshalb auch mit dem alten Stand erfüllt.

Angepasste bestehende Tests: Drei Tests verließen den Reiter mit zwei unverbundenen
Blöcken. Seit der Wechselsperre wären zwei davon nur noch zufällig durchgelaufen, ohne den
Wechsel zu prüfen. Sie verbinden die Blöcke jetzt vorher und prüfen ausdrücklich, dass der
Reiter gewechselt hat.

`npm run build` (inklusive `tsc -b`) und Oxlint erfolgreich. Kein manueller Browsertest,
weil in dieser Session kein Browser-Werkzeug verfügbar ist.
