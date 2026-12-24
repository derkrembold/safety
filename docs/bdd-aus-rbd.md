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
  - innerhalb einer Zeile in der Reihenfolge einer Tiefensuche vom ersten Knoten aus
    (erst „funktioniert“), zentriert zur breitesten Zeile.

  Jede Verbindung führt dadurch nach unten. Die Anordnung ist bewusst schlicht. Bei kleinen
  Modellen stehen die Knoten untereinander, und eine lange Linie zu „1“ läuft dicht an den
  Knoten darunter vorbei.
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
