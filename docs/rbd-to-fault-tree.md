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

`rbdGateTree()` arbeitet auf dem Logikausdruck, nicht auf der Zeichnung:

1. Ausfallausdruck des Diagramms wie bisher für die Ergebnisse (`rbdFailureExpression()`,
   aus `buildBddFromRbdDiagram()` herausgelöst). Pro Block gilt
   `ausgefallen(n) = n ODER (UND über alle Nachfolger)`, gemeinsame Teile werden geteilt.
2. `factorExpression()` in `src/core/logic/factor.ts` vereinfacht diesen Ausdruck von unten
   nach oben mit drei algebraischen Regeln:
   - **Zusammenfassen:** `ODER(a, ODER(b, c)) = ODER(a, b, c)`, ebenso für UND.
   - **Absorption:** `ODER(x, UND(x, y)) = x`, ebenso dual.
   - **Ausklammern:** `UND(ODER(a, x), ODER(b, x)) = ODER(x, UND(a, b))`, ebenso dual.
   Gleiche Teilausdrücke werden dabei als ein Objekt geführt, sodass sie erkannt werden.
3. Das Ergebnis wird zum Baum aufgefaltet. Kinder sind in Flussrichtung sortiert.

Über das Ausklammern entsteht wieder die Serien-/Parallelform: Serie → ODER,
Parallelschaltung → UND. Das gilt auch für eine vollständig überkreuzte Verschaltung. Derks
Beispiel vom 20.12.2026 (drei Parallelpaare, jeder Block eines Paars mit beiden Blöcken
des nächsten verbunden) ergibt `ODER(B7, UND(B1,B4), UND(B2,B5), UND(B3,B6), B8)`, obwohl
der Graph selbst keine reine Serien-/Parallelschaltung ist.

Folgen dieser Entscheidung:

- Bei einer Brückenschaltung lässt sich das Querglied nicht ausklammern. Es erscheint
  dann zweimal als Eingangsereignis (dieselbe Komponente), zum Beispiel
  `ODER(s, UND(ODER(a, UND(c, d)), ODER(b, d)), e)`. Das ist korrekt und bleibt lesbar.
- Dieselbe Komponente auf mehreren Zweigen wird zusammengefasst, soweit die Algebra das
  hergibt. Die Komponentenidentität bleibt immer erhalten, es entstehen keine Kopien in der
  Registry.
- Wird beim Auffalten der Baum größer als 2000 Elemente, bricht die Ableitung kontrolliert
  ab (siehe Codex-Befunde).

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

## Codex-Befunde (PR #87)

Die erste Fassung zerlegte die Funktion über ihre minimalen Schnitt- und Pfadmengen.
Codex fand zwei P2-Befunde:

- **[P2] Exponentielle Laufzeit.** Die Dualisierung des Ausdrucks für die Pfadmengen
  kopierte gemeinsam genutzte Teilausdrücke pro Vorkommen neu. Bei verketteten Diamanten
  wuchs die Laufzeit wieder exponentiell, derselbe Fehler, den PR #78 für die
  Ergebnisberechnung schon behoben hatte. Gemessen von Codex: 16 Diamanten ca. 275 ms,
  obwohl die Funktion nur eine Variable hat.
- **[P2] Unbehandelter Fehler beim Reiterwechsel.** Selbst bei korrekter Dualisierung hat
  eine Serie von n Parallelpaaren 2ⁿ minimale Pfadmengen. Ab etwa 12 Paaren griff die
  Arbeitsgrenze von `minimalCutSets()`. Die Ausnahme wurde nicht abgefangen: kein Wechsel,
  keine Meldung, nur ein Fehler in der Browser-Konsole.

Behebung:

- Die Zerlegung über Schnitt- und Pfadmengen ist ersetzt durch das Ausklammern direkt auf
  dem geteilten Logikausdruck (`factorExpression()`, siehe oben). Das zählt keine Mengen
  mehr auf und ist polynomiell in der Diagrammgröße.
- Die Prüfung „passt der Fehlerbaum“ vergleicht jetzt die kanonischen BDDs beider
  Darstellungen statt der Schnittmengen, mit den Variablen in Flussrichtung des
  Zuverlässigkeitsdiagramms. In alphabetischer Reihenfolge (a0…a29, b0…b29) lägen die
  Partner eines Paars weit auseinander, das BDD sprengte sein Knotenlimit, und jeder
  abgeleitete Fehlerbaum eines solchen Modells sähe fälschlich unabhängig aus.
- Scheitert die Ableitung trotzdem an einer Grenze, liefert `leaveRbd()` den Fall
  `failed`. Die App bleibt im Reiter, zeigt „Der Fehlerbaum konnte nicht abgeleitet werden
  (…). Zuverlässigkeitsdiagramm und bisheriger Fehlerbaum bleiben unverändert.“ und
  protokolliert den Fehler mit `appLogger.logError` (auch ohne Debug-Modus).

Bekannte, davon unabhängige Grenze: Die Ergebnisberechnung (R(t), PFDavg) in beiden Reitern
ordnet die BDD-Variablen weiterhin alphabetisch nach Komponentenkennung und kann bei vielen
Parallelpaaren ihr Knotenlimit erreichen. Das bestand schon vor diesem Issue.

## Verifikation am 20. Dezember 2026

366 Tests in 35 Dateien bestanden. Neu sind:

- `src/sync/rbdToFaultTree.test.ts` (24): Serie, Parallel, verschachtelt, überkreuzte
  Parallelpaare, einzelner Block, Brücke, mehrfach verwendete Komponente, gleiche
  Ergebnisse (R(t), PFDavg) in beiden Reitern, ladbar im Fehlerbaum-Editor mit TOP oben,
  Kommentare bleiben, Meldungstexte, alle Fälle von `leaveRbd()`, sowie die
  Regressionsfälle aus dem Review: 25 verkettete Diamanten mit einer Komponente (76
  Blöcke), 30 Parallelpaare in Serie, Codex' 13-Diamanten-Fall und eine absichtlich
  erreichte Ableitungsgrenze.
- `src/sync/rbdToFaultTree.integration.test.tsx` (9) über die echte Oberfläche: Ableitung
  beim Wechsel, verhinderter Wechsel mit Meldung (auch über die Befehlspalette), leeres
  Diagramm, Anordnung des Fehlerbaums bleibt beim reinen Verschieben erhalten,
  Protokollierung, Import ohne Änderung, Rückfrage mit Ablehnen und Zustimmen, keine
  Rückfrage bei abgeleitetem Fehlerbaum.
- `src/sync/rbdToFaultTree.limits.test.tsx` (3): gezielt ausgelöste Ableitungsgrenze über
  Reiterleiste und Befehlspalette; Meldung, Fehlerprotokoll und unveränderte Diagramme.

Revert-Proben:
- Gegen das alte `App.tsx` schlagen 7 der 9 Oberflächentests fehl. Die beiden übrigen
  (leeres Diagramm, Import ohne Änderung) prüfen, dass die neue Logik nicht zu viel tut.
- Gegen die erste Fassung der Umwandlung bricht `rbdToFaultTree.test.ts` mit
  „JavaScript heap out of memory“ ab, die von Codex gemeldete Explosion.
- Ohne die Behandlung von `failed` in `App.tsx` schlagen alle 3 Grenztests fehl.

Angepasste bestehende Tests: Drei Tests verließen den Reiter mit zwei unverbundenen
Blöcken. Seit der Wechselsperre wären zwei davon nur noch zufällig durchgelaufen, ohne den
Wechsel zu prüfen. Sie verbinden die Blöcke jetzt vorher und prüfen ausdrücklich, dass der
Reiter gewechselt hat.

`npm run build` (inklusive `tsc -b`) und Oxlint erfolgreich. Kein manueller Browsertest,
weil in dieser Session kein Browser-Werkzeug verfügbar ist.

## Nachtrag: nie angelegtes Zuverlässigkeitsdiagramm (Fix nach #58)

Bei der Arbeit an #85 gefunden: In einem neuen Projekt gibt es das Zuverlässigkeitsdiagramm
noch gar nicht (`undefined`). `contentSignature(undefined)` lieferte eine andere Signatur als
ein leeres Diagramm. Wer einen Fehlerbaum baute, das Zuverlässigkeitsdiagramm nur ansah und
zurückwechselte, löste deshalb eine Ableitung aus: Die App wollte den Fehlerbaum durch einen
leeren ersetzen und fragte nach. Mit OK war der Fehlerbaum weg, mit Abbrechen blieb man im
Reiter. Jetzt haben ein fehlendes und ein leeres Diagramm dieselbe Signatur. Ein
Oberflächentest deckt den Ablauf ab und schlägt gegen den vorherigen Stand fehl.
