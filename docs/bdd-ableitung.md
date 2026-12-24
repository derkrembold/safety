# Fehlerbaum und Zuverlässigkeitsdiagramm aus dem BDD (#100)

Anforderung d) in `requirements/Binary Decision Diagram.md`. Beim Verlassen des BDD-Reiters
werden Fehlerbaum und Zuverlässigkeitsdiagramm aus dem BDD abgeleitet. Es gilt dasselbe
Synchronisationsmodell wie zwischen Fehlerbaum und Zuverlässigkeitsdiagramm (Konzept.md).

## Ablauf beim Verlassen (`leaveBdd` in `src/sync/bddToDiagrams.ts`)

1. **Negation sperrt immer.** Wie seit #4 sperrt ein nicht monotones BDD den Wechsel, auch
   ohne Änderung, etwa nach einem Import. Dasselbe gilt für ein BDD, das zu groß zum Prüfen ist.
2. **Unverändert:** Wurde der Inhalt seit dem Betreten nicht geändert, passiert nichts. Das
   gilt auch für ein unvollständiges BDD aus einem Import. Zum Inhalt gehören Knoten,
   Komponenten, Verbindungen und deren Ausgang (`bddSignature`). Vertauschte Ausgänge sind
   also eine Änderung, Verschieben ist keine.
3. **Geändert und unvollständig oder ungültig:** Der Wechsel wird gesperrt, mit der Meldung
   aus der Berechnung (#99), etwa: „Das BDD ist noch nicht vollständig. Der Ausgang
   „ausgefallen“ von „Ventil“ ist nicht verbunden.“
4. **Hängt nicht von Komponenten ab** (das System fällt immer oder nie aus): Der Wechsel wird
   gesperrt. Daraus gibt es keinen sinnvollen Fehlerbaum.
5. **Sonst** werden beide Diagramme abgeleitet. Ein leeres BDD leert beide.
6. **Rückfrage:** Vor dem Überschreiben wird nachgefragt, wenn ein Ziel nicht leer ist und
   nicht dieselbe Funktion beschreibt wie das BDD beim Betreten. Beide Ziele werden in einer
   gemeinsamen Rückfrage genannt, zum Beispiel: „Fehlerbaum und Zuverlässigkeitsdiagramm
   passen nicht zum BDD, sie wurden unabhängig erstellt oder geändert. Beide werden jetzt
   überschrieben. Fortfahren?“ Der Vergleich läuft über das kanonische ROBDD mit gemeinsamer
   Variablenreihenfolge. Was zu groß zum Vergleichen ist, gilt als verschieden.

Danach gilt der abgeleitete Stand als Ausgangspunkt der Zielreiter. Ein bloßes Wechseln ändert
dort nichts.

## Ableitung (`deriveFromBdd`)

- Aus dem BDD wird das reduzierte geordnete BDD gebaut (`buildBddFromBddDiagram`, #99).
- Für eine monotone Funktion gilt an jedem Knoten low ≤ high, also f = low ∨ (x ∧ high).
  Daraus entsteht ein Ausdruck ohne NOT (`bddExpression`), bei dem gemeinsame Teile geteilt
  bleiben.
- `factorExpression` macht daraus einen lesbaren ODER/UND-Baum. Das ist derselbe Schritt wie
  bei der Ableitung aus dem Zuverlässigkeitsdiagramm (#58). Die Variablenreihenfolge ist die
  gezeichnete.
- **Fehlerbaum:** dieselbe Anordnung wie bei der Ableitung aus dem Zuverlässigkeitsdiagramm.
  Sie ist dafür als `faultTreeFromGateTree` herausgelöst.
- **Zuverlässigkeitsdiagramm:** aus diesem Fehlerbaum mit `deriveRbd`, also mit dem Layout aus
  #94.
- Beide tragen `provenance.derivedFrom: 'bdd'`. Kommentare auf den Zielflächen bleiben erhalten.

Beispiel: Ventil ODER (Pumpe 1 UND Pumpe 2) ergibt einen Fehlerbaum ODER(Ventil, UND(Pumpe 1,
Pumpe 2)). Das Zuverlässigkeitsdiagramm ist Ventil in Serie mit der Parallelschaltung der
beiden Pumpen.

## In `App.tsx`

`selectTab` behandelt den BDD-Reiter wie die anderen beiden. Eine Ableitung kann jetzt mehrere
Ziele haben. Protokolliert wird je Ziel ein `diagram-derived`. Der Stand beim Betreten des
BDD-Reiters (`enteredBdd`) wird beim Betreten und beim Import gesetzt. Die bisherige eigene
Monotonieprüfung in `selectTab` steckt jetzt in `leaveBdd`.

## Tests

`src/sync/bddToDiagrams.test.ts` (12 Tests):

- Struktur und Herkunft der Ableitung.
- Dieselbe Funktion für 500 zufällige monotone BDDs: Die Ausfallwahrscheinlichkeiten von BDD,
  Fehlerbaum und Zuverlässigkeitsdiagramm stimmen überein.
- Kommentare bleiben erhalten.
- Unverändert, vertauschte Ausgänge, leere Ziele ohne Rückfrage.
- Sperren bei unvollständigem, konstantem und nicht monotonem BDD.
- Rückfrage für ein Ziel, keine Rückfrage für passende Ziele, gemeinsame Rückfrage für beide.

`src/sync/bddToDiagrams.integration.test.tsx` (3 Tests, über die Oberfläche):

- Ein unverändertes unvollständiges BDD lässt sich verlassen.
- Eine Änderung, die es unvollständig lässt, sperrt.
- Nach dem Vervollständigen erscheinen Fehlerbaum (Pumpe 1, Pumpe 2, UND 1) und
  Zuverlässigkeitsdiagramm.

Revert-Probe: Mit dem bisherigen `App.tsx` schlagen 2 der 3 Oberflächentests fehl. Der dritte
prüft nur, dass nichts gesperrt wird. 504 Tests in 48 Dateien bestanden, Build und Oxlint
erfolgreich.

## Nachtrag: Codex-Review PR #126

**Ziel mit mehreren TOP-Elementen:** Ein Fehlerbaum mit zwei unverbundenen Elementen konnte ohne Rückfrage überschrieben werden, etwa nach einem Import. `faultTreeExpression` wertet nur das erste TOP-Element aus. Beschrieb dieses dieselbe Funktion wie das BDD beim Betreten, ging das zweite verloren.

Jetzt wird ein Ziel vor dem Funktionsvergleich auf Vollständigkeit geprüft, mit `faultTreeBlockingMessage` bzw. `rbdBlockingMessage`. Ein unvollständiges Ziel gilt als nicht passend und löst die Rückfrage aus.

Neuer Test: Ventil und Pumpe 1 als unverbundene Basisereignisse, das BDD beim Betreten beschreibt nur Ventil. Gegen den alten Code schlägt der Test fehl. 505 Tests bestanden, Build und Oxlint ohne Fehler.
