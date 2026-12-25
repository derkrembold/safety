# BDD: Reduktion zum ROBDD (#101)

Anforderung e) aus `requirements/Binary Decision Diagram.md`. Im BDD-Reiter steht in der
Seitenleiste der Abschnitt **Reduktion** mit dem Knopf **Reduzieren**. Er macht aus dem
gezeichneten BDD ein reduziertes, geordnetes BDD (ROBDD).

| Vorher: Teilbaum Pumpe 1 / Pumpe 2 doppelt, Sensor überflüssig | Nachher |
|---|---|
| ![Vorher](bdd-reduktion-101-vorher.png) | ![Nachher](bdd-reduktion-101-nachher.png) |

## Regeln

Von unten nach oben auf die Zeichnung angewandt:

1. **Zusammenlegen:** Ein Knoten mit derselben Komponente und denselben Nachfolgern für
   „funktioniert“ und „ausgefallen“ wie ein schon gesehener Knoten wird mit diesem
   zusammengelegt.
2. **Entfernen:** Ein Knoten, dessen beide Ausgänge (nach dem Reduzieren darunter) zum
   selben Nachfolger führen, ist überflüssig und wird entfernt.

Im Beispiel oben werden die beiden Pumpe-2-Knoten und danach die beiden Pumpe-1-Knoten
zusammengelegt. Dann führen beide Ausgänge von „Sensor“ zum selben Knoten, „Sensor“ fällt
weg. Die Funktion Ventil ∨ (Pumpe 1 ∧ Pumpe 2) bleibt gleich.

## Verhalten

- **Meldung:** Nach dem Reduzieren steht im Abschnitt, wie viele Knoten zusammengelegt und
  wie viele entfernt wurden und wie viele Knoten übrig sind, z. B. „Reduziert: 2 Knoten
  zusammengelegt, 1 überflüssiger Knoten entfernt. Jetzt 3 statt 6 Knoten.“ Seit #134 kürzer: „6 → 3 Knoten: 2 zusammengelegt, 1 entfernt.“
- **Rückgängig:** Die App hat kein allgemeines Rückgängig. Für die Reduktion gibt es deshalb
  den Knopf „Rückgängig“. Er stellt die Zeichnung von vorher wieder her und bleibt sichtbar,
  bis das BDD weiter bearbeitet wird.
- **Anordnung:** Das Ergebnis wird neu angeordnet wie ein abgeleitetes BDD (#84): eine Zeile
  je Komponente in der Variablenreihenfolge, 0 links und 1 rechts in der untersten Zeile,
  freie Linienwege. Kommentare bleiben erhalten.
- **Schon reduziert:** „Das BDD ist bereits reduziert.“ Die Zeichnung bleibt unverändert.
- **Konstante Funktion:** wird abgewiesen, die Zeichnung bleibt unverändert (siehe Nachtrag).
- **Nicht möglich** bei unvollständigen, nicht monotonen oder mehrwurzeligen BDDs. Es erscheint
  die Meldung der Prüfung aus #99, z. B. „Reduzieren nicht möglich: Der Ausgang „ausgefallen“
  von „A“ ist nicht verbunden.“
- **Ableitung:** Die Reduktion ist eine normale Änderung im BDD-Reiter. Beim Verlassen werden
  Fehlerbaum und Zuverlässigkeitsdiagramm wie in #100 neu abgeleitet. Da die Funktion gleich
  bleibt, gibt es keine Rückfrage, wenn sie vorher zum BDD passten.
- **Protokoll:** `bdd-reduced` mit Anzahl zusammengelegt, entfernt, vorher, nachher und ob
  umgeordnet wurde; `bdd-reduction-undone`.

## Variablenreihenfolge (Heuristik)

Entscheidung Derk: eine einfache Heuristik, Optimierung später. Verwendet wird die gezeichnete
Reihenfolge (`drawnOrder` aus #4): Steht auf einer Verbindung Komponente a über b, kommt a vor b;
daraus eine topologische Sortierung. Widersprechen sich Pfade (links A über B, rechts B über A),
entscheidet, welche Komponente von der Wurzel aus zuerst erreicht wird.

Ist die Zeichnung nicht auf allen Pfaden gleich geordnet, wird sie dabei umgeordnet. Die
Meldung nennt dann die neue Reihenfolge, z. B. „Die Komponenten stehen jetzt auf allen Pfaden
in derselben Reihenfolge: A, B.“ Die beiden Regeln auf der Zeichnung erklären in diesem Fall
die neue Größe nicht allein, deshalb nennt die Meldung nur die Teile, die tatsächlich vorkamen.

## Umsetzung

- `src/sync/bddReduce.ts`: `reduceBddDiagram` zählt die beiden Regeln auf der Zeichnung und
  baut das Ergebnis aus `buildBddFromBddDiagram` (dasselbe ROBDD, mit dem gerechnet wird) mit
  `deriveBddDiagram`. `reductionSummary` erzeugt die Meldung.
- `src/tabs/Bdd.tsx`: Abschnitt „Reduktion“ mit „Reduzieren“ und „Rückgängig“.

## Tests

- `src/sync/bddReduce.test.ts` (8 Tests): Zusammenlegen und Entfernen mit Zählung und Meldung,
  nur Entfernen, Anordnung (Zeilen, 0 links von 1, Kommentare, Linienführung), Umordnen bei
  widersprüchlicher Reihenfolge, schon reduziert, konstante Funktion, Fehlermeldungen. Dazu
  400 zufällige monotone BDDs: gleiche Wahrheitstafel über alle 32 Belegungen, und das
  Ergebnis lässt sich nicht weiter reduzieren.
- `src/sync/bddReduce.integration.test.tsx` (4 Tests): über die Oberfläche reduzieren, Meldung,
  Rückgängig; „bereits reduziert“; kein Rückgängig nach weiterer Bearbeitung; danach wird der
  Fehlerbaum A ODER (B UND C) ohne Rückfrage abgeleitet.

Gegen master schlagen alle neuen Tests fehl. Erste Runde: 553 Tests in 54 Dateien bestanden, Build und
Oxlint ohne Fehler.

## Nachtrag: Codex-Review PR #132

**P2, Absturz bei großen BDDs:** Beim Zählen enthielt der Schlüssel eines Knotens die
vollständigen Schlüssel beider Nachfolger. Bei geteilten Teilgraphen wuchs er exponentiell,
bei 99 Knoten kam es zu `RangeError: Invalid string length`. Jetzt bekommt jeder reduzierte
Knoten eine kurze Nummer, und nur das Tripel aus Komponente, low-Nummer und high-Nummer wird
interniert.

**P2, konstante Funktion:** Die Reduktion ließ nur einen Endknoten übrig. Den lehnen
Berechnung und Reiterwechsel als „Es gibt noch keinen Knoten.“ ab, die konkrete Erklärung ging
verloren. Jetzt weist die Reduktion eine Konstante vorher ab, wie `leaveBdd`: „Reduzieren nicht
möglich: Das BDD hängt von keiner Komponente ab: Das System fällt immer aus. Reduziert bliebe
nur der Endknoten 1, deshalb bleibt die Zeichnung unverändert.“ Die andere Möglichkeit, einen
einzelnen Endknoten überall als Konstante zu unterstützen, hätte Berechnung, Ableitung und
Prüfungen um einen Sonderfall erweitert, ohne dass sich daraus etwas ableiten ließe.

**Regressionstests:** Codex' Beispiel mit 65 Ebenen (97 Knoten, jede Mitte teilt ihre Nachfolger)
wird jetzt gezählt und als bereits reduziert erkannt. Konstante Funktionen (immer und nie
ausgefallen) werden mit Erklärung abgewiesen, in der Oberfläche bleibt die Zeichnung stehen.
Gegen den Stand `242c52a` schlagen die neuen Tests fehl. 555 Tests bestanden, Build und Oxlint
ohne Fehler.

