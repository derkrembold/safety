# BDD-Editor (#4)

Der Reiter „Binary Decision Diagram“ ist jetzt ein Editor. Aufbau, Palette und Bedienung
entsprechen dem Zuverlässigkeitsdiagramm und damit dem Fehlerbaum (#90).

![BDD-Editor mit Ventil, Pumpe 1, Pumpe 2 und den Endknoten 0 und 1](bdd-editor-4.png)

## Elemente

| Element | Darstellung | Anschlüsse |
|---|---|---|
| Knoten | Kreis mit dem Namen seiner Komponente | Eingang oben; Ausgänge unten links „funktioniert“ und unten rechts „ausgefallen“ |
| Endknoten 0 | Rechteck „0“, Erfolg | nur Eingang oben |
| Endknoten 1 | Rechteck „1“, Ausfall | nur Eingang oben |

- Das Diagramm läuft von oben nach unten. „funktioniert“ ist gestrichelt, „ausgefallen“
  durchgezogen; beide Linien tragen ihre Beschriftung am Ausgang.
- 0 und 1 gibt es je höchstens einmal (Entscheidung von Derk). Liegt einer schon auf der
  Fläche, ist seine Palettenkarte ausgegraut, wie Anfang und Ende im Zuverlässigkeitsdiagramm.
- Es gibt kein NOT, der Editor kennt nur diese drei Elemente (monotone Funktionen, Konzept.md).

## Bedienung

- Einfügen per Ziehen aus der Palette oder Doppelklick auf die Karte. Ein einfacher Klick
  fügt nichts ein.
- Verbinden per Ziehen von einem Ausgang zu einem Eingang oder umgekehrt, mit gestrichelter
  Vorschaulinie (wie #61).
- Verschieben per Ziehen am Element, Löschen der Auswahl mit Entf oder Rücktaste. Die Fläche
  wächst in alle Richtungen mit (#56).
- Meldungen erscheinen auf der Fläche und verschwinden nach 4 Sekunden.

## Regeln beim Verbinden

`bddConnectError()` in `src/core/bdd/editor.ts` prüft:

- Jeder Ausgang hat höchstens einen Nachfolger. Ein zweiter Versuch meldet
  „Der Ausgang „funktioniert“ ist schon verbunden.“
- Endknoten haben keinen Ausgang; ein Knoten kann nicht mit sich selbst verbunden werden.
- Kreise sind nicht erlaubt.
- Ausgang zu Ausgang bzw. Eingang zu Eingang wird abgelehnt.
- Beide Ausgänge eines Knotens dürfen zum selben Nachfolger führen. Das ist in einem
  unreduzierten BDD erlaubt; die Reduktion (Anforderung e) entfernt solche Knoten später.

## Komponenten

Ein neuer Knoten bekommt eine neue Komponente „Ereignis N“. Im Panel „Knoten“ lässt sich
stattdessen eine vorhandene Komponente wählen, auch eine aus dem Fehlerbaum oder dem
Zuverlässigkeitsdiagramm. So steht dieselbe Variable an mehreren Knoten, wie es ein BDD
braucht. Name, λ und μ werden im Panel „Komponente“ bearbeitet und gelten in allen Reitern
(#55).

## Gespeichert

Das BDD liegt im Projekt unter `diagrams.bdd`, mit den Kinds `BDD_NODE`, `BDD_ZERO` und
`BDD_ONE`. Verbindungen haben `fromPort` `low` (funktioniert) oder `high` (ausgefallen) und
`toPort` `top`. Export und Import übernehmen es wie die anderen Diagramme. Der Reiter löst
beim Verlassen keine Ableitung aus.

## Nicht in diesem Issue

Ergebnisse (Zuverlässigkeit, Verfügbarkeit, PFDavg, SIL), die Ableitung von Fehlerbaum und
Zuverlässigkeitsdiagramm aus dem BDD, die Ableitung des BDD aus dem Zuverlässigkeitsdiagramm
(#84) und die Reduktion zum ROBDD folgen in eigenen Issues.

## Tests

`src/tabs/Bdd.test.tsx`, 14 Tests: Palette, Einfügen per Doppelklick und Ziehen, Anschlüsse,
0/1 höchstens einmal, Verbinden in beide Richtungen, Beschriftung und Linienstil, Löschen,
ein Nachfolger je Ausgang, Kreise, Komponentenwahl, Endknoten ohne Panel, Reiterwechsel,
`bddConnectError()`.

Revert-Probe: Mit dem bisherigen Platzhalter schlagen 12 der 14 Tests fehl (die beiden
übrigen prüfen nur `bddConnectError()`). 460 Tests in 43 Dateien bestanden, Build und
Oxlint erfolgreich.
