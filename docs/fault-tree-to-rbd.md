# Ableitung des Zuverlässigkeitsdiagramms aus dem Fehlerbaum (Issue #85)

Agent: Claude Code.

Gegenrichtung zu #58 (`docs/rbd-to-fault-tree.md`), nach demselben Synchronisierungsmodell
aus Konzept.md: Der aktive Reiter ist die Quelle, übernommen wird beim Verlassen, ein
Reiter lässt sich nur gültig verlassen. Zusammen mit #58 sind Fehlerbaum und
Zuverlässigkeitsdiagramm jetzt in beide Richtungen verbunden.

## Verhalten

`leaveFaultTree()` in `src/sync/faultTreeToRbd.ts` entscheidet beim Verlassen des
Fehlerbaum-Reiters, genau wie `leaveRbd()` für die andere Richtung:

| Situation | Ergebnis |
|---|---|
| Inhalt seit dem Betreten unverändert (auch: nur verschoben, umbenannt, angeschaut, importiert) | Wechsel, nichts wird abgeleitet |
| Inhalt geändert, Fehlerbaum unvollständig | Wechsel verhindert, Meldung nennt die Elemente |
| Inhalt geändert, Fehlerbaum vollständig oder durch Löschen leer geworden | Zuverlässigkeitsdiagramm neu abgeleitet, dann Wechsel |
| wie oben, aber das vorhandene Zuverlässigkeitsdiagramm passt nicht zum Fehlerbaum beim Betreten | vorher Rückfrage; bei Ablehnung bleibt man im Reiter |
| Ableitung erreicht eine Größengrenze | Wechsel verhindert, Meldung, Fehler protokolliert, beide Diagramme unverändert |

Meldungen beim verhinderten Wechsel, zum Beispiel:

- „„ODER 1“ hat noch keinen Eingang.“
- „„Eingang 1“ und „Eingang 2“ haben beide keinen Ausgang nach oben. Nur das TOP-Element
  darf ohne Ausgang sein.“
- „„Sonde 1“: Eine Sonde braucht genau einen Eingang.“ Eine offene Sonde macht den
  Fehlerbaum also ungültig, wie schon bei der Ergebnisberechnung. Damit ist der offene
  Punkt aus dem Issue entschieden.

Die Umbenennung eines Elements zählt nicht als inhaltliche Änderung. Die Beschriftung im
Fehlerbaum gehört zur Darstellung, die Komponente selbst teilen sich beide Reiter ohnehin.

## Übersetzung

1. Der Fehlerbaum wird in einen Logikausdruck übersetzt: ODER/UND bleiben, Standardeingänge
   werden Variablen ihrer Komponente, eine Sonde reicht ihren Eingang durch. Eingänge werden
   in der gezeichneten Reihenfolge (von links nach rechts) gelesen.
2. Derselbe `factorExpression()` wie in #58 fasst zusammen, absorbiert und klammert aus.
   Ein verschachteltes `ODER(a, ODER(b, c))` wird so zu einer Serie aus drei Blöcken.
3. Daraus entsteht das Zuverlässigkeitsdiagramm, **immer mit Anfang und Ende** (#88):
   - Standardeingang → Block mit derselben Komponente,
   - ODER → Serie: Jeder Ausgang eines Teils wird mit jedem Eingang des nächsten verbunden,
   - UND → Parallelschaltung: Die Teile liegen nebeneinander zwischen denselben Nachbarn.

   Ohne Verzweigungspunkte ist das vollständige Verbinden genau die Serienschaltung. Wer
   einen Ausgang des ersten Teils erreicht, kann über jeden Eingang des zweiten weiter.
   `UND(A, B)` ergibt so `Anfang → {A, B} → Ende`, was ohne Anfang und Ende nicht
   darstellbar wäre.
4. Layout von links nach rechts: Spalte = längster Weg vom Anfang, Zeile = Reihenfolge.

Mehrfach verwendete Komponenten werden zu mehreren Blöcken mit derselben Identität, soweit
das Ausklammern sie nicht zusammenfasst. Beispiel: `UND(ODER(a, b), ODER(a, c))` ist
logisch `ODER(a, UND(b, c))` und wird zu `Anfang → a → {b, c} → Ende`.

Hin und zurück ergibt sich derselbe Fehlerbaum. Das prüfen die Tests für alle Beispiele.

## Gemeinsamer Teil mit #58

`selectTab()` in `App.tsx` behandelt jetzt beide Richtungen gleich: Meldung, Rückfrage,
Fehlerbehandlung, Protokollierung (`diagram-derived` mit `from`/`to`). Der Vergleichsstand
wird beim Betreten jedes der beiden Reiter und beim Import gesetzt, und zwar aus dem
Projektstand *nach* einer eventuellen Ableitung. Sonst würde das gerade abgeleitete Diagramm
beim nächsten Verlassen als eigene Änderung gelten.

Bei der Arbeit an #85 wurde ein Fehler in #58 gefunden und vorab als eigener PR behoben:
Ein nie angelegtes Zuverlässigkeitsdiagramm galt beim Verlassen als Änderung gegenüber
einem leeren (siehe Nachtrag in `docs/rbd-to-fault-tree.md`).

## Verifikation am 20. Dezember 2026

422 Tests in 40 Dateien bestanden. Neu sind:

- `src/sync/faultTreeToRbd.test.ts` (18): ODER als Serie, UND als Parallelschaltung,
  Serie von Parallelschaltungen, einzelner Standardeingang, Sonde, mehrfach verwendete
  Komponente, gleiche Ergebnisse und gleicher Fehlerbaum hin und zurück für fünf
  Strukturen, Layout, Meldungen, alle Fälle von `leaveFaultTree()` einschließlich
  Ableitungsgrenze.
- `src/sync/faultTreeToRbd.integration.test.tsx` (8) über die echte Oberfläche: Ableitung
  nach dem Löschen eines Eingangs, verhinderter Wechsel mit Meldung (Reiterleiste und
  Befehlspalette), selbst gebautes Zuverlässigkeitsdiagramm bleibt samt Anordnung
  unberührt, Protokollierung, Rückfrage mit Ablehnen und Zustimmen, keine Rückfrage nach
  Import ohne Änderung und bei abgeleitetem Diagramm.

Revert-Probe: Gegen das `App.tsx` ohne #85 schlagen 6 der 8 Oberflächentests fehl. Die
beiden übrigen prüfen, dass ohne Änderung nichts passiert.

Ein bestehender Test („keeps the fault tree when switching tabs“) prüft jetzt zusätzlich,
dass der Wechsel wirklich stattfindet, damit er durch die neue Sperre nicht unbemerkt zu
einem leeren Test wird.

`npm run build` (inklusive `tsc -b`) und Oxlint erfolgreich. Kein manueller Browsertest,
weil in dieser Session kein Browser-Werkzeug verfügbar ist.

## Nachtrag: Befunde aus dem Codex-Review

1. **Ältere Elementtypen.** Projekte mit `oder`, `und`, `standardeingang` oder `sonde`
   schreibt der Editor beim ersten Eingriff als `or`, `and`, `basicEvent` und `probe` zurück.
   Der Inhaltsvergleich beim Verlassen bildet die Typen jetzt vorher auf die aktuellen
   Namen ab (Komponentenbezug nur bei Standardeingängen). Reines Verschieben eines
   importierten älteren Fehlerbaums lässt das Zuverlässigkeitsdiagramm also in Ruhe.
2. **Verbindungsgrenze.** Eine Serie aus zwei Parallelgruppen braucht ohne
   Verzweigungspunkte n² Verbindungen. `deriveRbd()` prüft deshalb vor dem Anlegen jeder
   Kreuzverbindung, ob insgesamt mehr als `MAX_RBD_EDGES` (5000) Verbindungen entstünden,
   und bricht dann über den bestehenden Fehlerpfad ab: Meldung, Protokoll, beide Diagramme
   unverändert. Die Spaltenberechnung nutzt jetzt Nachfolgerlisten statt für jedes Element
   alle Verbindungen zu durchsuchen.

Neue Tests (3): Typumstellung zählt nicht als Änderung (Einheit und Oberfläche: Import mit
älteren Typen, Sensor verschieben, Zuverlässigkeitsdiagramm samt Anordnung bleibt, keine
Rückfrage); `ODER(UND(a0…a399), UND(b0…b399))` bricht schnell mit Meldung ab; 20×20 liegt
innerhalb der Grenze und wird mit 440 Verbindungen in vier Spalten abgeleitet. Gegen den
vorherigen Stand schlagen die drei Regressionstests fehl (der 20×20-Test lief auch vorher). 426 Tests bestanden, Build und
Oxlint erfolgreich.
