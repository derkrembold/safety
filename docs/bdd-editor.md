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

## Nachtrag: Codex-Review von PR #98

**[P2] Negation ohne NOT.** Der Editor nahm „funktioniert“ → 1 und „ausgefallen“ → 0 an.
Dann fällt das System aus, wenn die Komponente funktioniert. Das ist eine Negation und
widerspricht der Beschränkung auf monotone Funktionen.

`bddMonotonicityViolation()` in `src/core/bdd/editor.ts` prüft jetzt exakt. Jede Wurzel,
deren erreichbarer Teil vollständig verbunden ist, wird in ein reduziertes geordnetes BDD
übersetzt (ITE, Komponenten nach Identität sortiert). In einem ROBDD ist die Funktion genau
dann monoton, wenn an jedem Knoten „funktioniert“ höchstens dort zu 1 führt, wo auch
„ausgefallen“ zu 1 führt (low ≤ high). Die Prüfung bewertet die Funktion, nicht jeden
gezeichneten Knoten einzeln. Ein unerreichbarer Zweig einer wiederholten Komponente führt
deshalb zu keiner Ablehnung.

Die Prüfung greift an zwei Stellen, wie mit Derk besprochen:

- **Beim Verbinden:** Macht die neue Verbindung eine vollständige Wurzel nicht monoton,
  wird sie abgelehnt. Die Meldung nennt die Komponente: „Das BDD wäre nicht monoton: Bei
  „Pumpe“ würde ein Ausfall das System wieder funktionieren lassen. …“ Eine Negation über
  mehrere Knoten wird spätestens bei der letzten Verbindung erkannt.
- **Beim Verlassen des Reiters:** Ein importiertes, nicht monotones BDD sperrt den
  Reiterwechsel mit derselben Meldung.

Unvollständige Teile werden nicht geprüft. Zum Abbruch am Limit siehe den folgenden
Nachtrag.

**[P2] Doppelklick verdeckt einen Knoten.** Die Position ergab sich aus der Anzahl der
Knoten. Nach dem Löschen eines Knotens landete ein neuer genau auf einem vorhandenen. Jetzt
kommt er auf den ersten freien Rasterplatz.

Neue Tests:

- Ablehnung von „funktioniert“ → 1 / „ausgefallen“ → 0 mit Komponentenname.
- Negation über zwei Knoten.
- UND, ODER und XOR.
- Unerreichbarer Zweig einer wiederholten Komponente.
- Unvollständige Teile.
- Vergleich mit der Wahrheitstafel für 2000 zufällige BDDs mit bis zu 4 Variablen; beide
  Ergebnisse kommen jeweils über 200-mal vor.
- Freier Platz nach dem Löschen.
- Gesperrter und erlaubter Reiterwechsel nach einem Import (`Bdd.leave.test.tsx`).

Revert-Probe: Mit dem vorherigen Stand von Editor und App schlagen 4 der Oberflächentests
fehl. 470 Tests in 44 Dateien bestanden, Build und Oxlint erfolgreich.

## Nachtrag: Codex-Nachprüfung von PR #98

**[P2] Ein Abbruch der Prüfung galt als bestanden.** Das Limit von 100 000 ROBDD-Knoten
griff schon bei 39 gezeichneten Knoten. Codex' Beispiel war `¬X ∨ ∧ᵢ(Lᵢ ∨ Rᵢ)` mit 18 Paaren,
bei dem alle L-IDs vor den R-IDs sortieren. Der Grund war die Variablenreihenfolge nach
Komponenten-ID. Der Abbruch wurde dann pauschal wie „monoton“ behandelt.

Zwei Änderungen:

- **Reihenfolge wie gezeichnet:** Die Komponenten werden in der Reihenfolge geordnet, in der
  sie von den Wurzeln aus zuerst erreicht werden. Ein geordnet gezeichnetes BDD wird damit
  nicht größer als die Zeichnung. Hinzu kommt je Komponente ein Hilfsknoten. Codex' Beispiel
  braucht jetzt höchstens 76 Knoten statt über 100 000, unabhängig von den IDs.
- **Eigenes Ergebnis für den Abbruch:** `bddMonotonicity()` liefert `monotone`,
  `violation` mit Komponente oder `tooLarge`.
  - Beim Verbinden wird die Verbindung bei `tooLarge` angenommen, damit man weiterzeichnen
    kann. Eine Meldung weist darauf hin, dass sich der Reiter so nicht verlassen lässt.
  - Beim Verlassen sperrt `tooLarge` den Reiterwechsel. Die Meldung lautet: „Das BDD ist zu
    groß, um zu prüfen, ob es monoton ist (keine Negation enthält). Ordne die Komponenten auf
    allen Pfaden in derselben Reihenfolge an oder verkleinere das BDD.“

Tests:

- Codex' Fall mit beiden ID-Reihenfolgen meldet den Verstoß an X.
- Derselbe Fall kommt mit höchstens 76 ROBDD-Knoten aus.
- Bei zu kleinem Limit lautet das Ergebnis `tooLarge`, nicht „bestanden“.

Revert-Probe: Mit sortierter Reihenfolge und pauschalem Bestehen schlagen alle drei Tests
fehl. 473 Tests in 44 Dateien bestanden, Build und Oxlint erfolgreich.


## Nachtrag: zweite Codex-Nachprüfung von PR #98

**[P2] Die Reihenfolge nach erstem Erreichen konnte ein geordnetes BDD vergrößern.** Codex'
Beispiel hat 57 Knoten. Von X führt „funktioniert“ zu A = ∧ Lᵢ, „ausgefallen“ zu
B = ∧ (Lᵢ ∨ Rᵢ). Die Funktion ist monoton, und auf jedem Pfad gilt dieselbe Reihenfolge
`X, L1, R1, L2, …`. Der Pfad zu A überspringt nur die Rᵢ. Die Tiefensuche stellte trotzdem
alle Lᵢ vor alle Rᵢ. Das Limit wurde erreicht, und der Reiter blieb gesperrt.

Jetzt sortiert `drawnOrder()` die Komponenten topologisch. Steht auf einer Verbindung
Komponente a über Komponente b, kommt a vor b. Gleichrangige Komponenten folgen der
Reihenfolge des ersten Erreichens. Widerspricht sich die Zeichnung, weil die Reihenfolge auf
verschiedenen Pfaden unterschiedlich ist, wird für den Rest die früheste offene Komponente
genommen.

Test: Codex' Beispiel ist monoton, sowohl mit dem Standardlimit als auch mit einem Limit von
94 Knoten. Das ist die Zeichnung plus ein Hilfsknoten je Komponente. Mit dem vorherigen Stand
schlägt der Test fehl. 474 Tests in 44 Dateien bestanden, Build und Oxlint erfolgreich.

## Nachtrag: dritte Codex-Nachprüfung von PR #98

**[P2] Ein getrennter, unvollständiger Entwurf beeinflusste die Prüfung.** Die
Variablenreihenfolge wurde aus allen Verbindungen der Fläche bestimmt, auch aus
unvollständigen Teilen, die selbst nicht geprüft werden. Codex fügte zum 57-Knoten-Beispiel
eine offene Kette `R18 → … → R1 → L1` hinzu. Deren widersprüchliche Reihenfolge trieb das
unveränderte, vollständige BDD über das Limit, und der Reiter blieb gesperrt.

Jetzt wird jede Wurzel für sich geprüft (`checkRoot()`), mit eigener Variablenreihenfolge
und eigenem ROBDD aus genau ihrem erreichbaren Teil. Ist in diesem Teil ein Ausgang offen,
wird die Wurzel übersprungen, bevor die Reihenfolge bestimmt wird.

Test: Codex' Beispiel mit der offenen Kette ist weiterhin monoton, auch mit einem Limit von
94 Knoten. Mit dem vorherigen Stand schlägt der Test fehl. 474 Tests in 44 Dateien
bestanden, Build und Oxlint erfolgreich.

## Nachtrag: vierte Codex-Nachprüfung von PR #98

**[P2] Ein unbekannter Knotentyp aus einer importierten Datei warf beim Reiterwechsel einen
Fehler.** Die Vorprüfung in `checkRoot()` übersprang jeden Typ außer `BDD_NODE`. Der Compiler
las dagegen alles außer 0 und 1 als Entscheidung und griff auf fehlende Nachfolger zu.

Jetzt behandelt `checkRoot()` einen unbekannten Typ wie einen offenen Teil. Die Wurzel wird
nicht geprüft, und es entsteht kein Fehler. Vorprüfung und Compiler sehen damit dieselben
Typen.

Tests: Die Prüfung einer Wurzel mit `LEGACY_TERMINAL` ergibt keinen Fehler. Nach dem Import
eines solchen Projekts lässt sich der Reiter ohne Meldung verlassen. Mit dem vorherigen Stand
schlagen beide Tests fehl. 476 Tests in 44 Dateien bestanden, Build und Oxlint erfolgreich.
