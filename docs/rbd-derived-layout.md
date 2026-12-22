# Anordnung und Linienführung des abgeleiteten Zuverlässigkeitsdiagramms (Issue #94)

Agent: Claude Code.

## Problem

Derk fand mit „Neues Projekt.safety (5).json“: Das aus dem Fehlerbaum
`UND(Eingang 3, ODER(Eingang 1, Eingang 2), ODER(Eingang 4, Block 1))` abgeleitete
Zuverlässigkeitsdiagramm war logisch richtig, sah aber falsch aus. Die Verbindung
Eingang 3 → Ende lief waagerecht genau durch Eingang 2, das Bild wirkte wie eine Serie.

Es gab zwei Ursachen:

1. **Anordnung:** `deriveRbd()` setzte die Spalte nach dem längsten Weg vom Anfang und
   füllte jede Spalte unabhängig von oben auf. Blöcke verschiedener Zweige landeten so in
   derselben Zeile.
2. **Linienführung:** Jede Verbindung ist eine S-Kurve, deren Höhenwechsel in der Mitte der
   Strecke liegt. Eine lange Verbindung, die die Zeile wechselt, überquert dabei die
   Spalten dazwischen und schneidet dort stehende Blöcke. Das passiert auch bei einer
   sauberen Anordnung, zum Beispiel bei `ODER(UND(X, ODER(Y, Z)), UND(U, V))`: X → V
   schnitt Z.

Die Revert-Probe zeigt, dass beide Teile nötig sind. Mit nur einem von beiden schneiden
weiterhin Verbindungen fremde Blöcke, auch in Derks Beispiel.

## Lösung

**Anordnung** (`deriveRbd()` in `src/sync/faultTreeToRbd.ts`) nach der Serien- und
Parallelstruktur:

- Teile einer Serie stehen nebeneinander, Zweige einer Parallelschaltung untereinander.
  Jeder Zweig hat einen eigenen Zeilenbereich und beginnt in der ersten Spalte der Gruppe.
- Teile werden in ihrem Bereich vertikal zentriert. Anfang und Ende stehen auf der Mitte.
- Die Reihenfolge der Zweige folgt dem Fehlerbaum (links im Baum = oben im Diagramm).
- Der Spaltenabstand ist so groß, dass eine Verbindung in der Lücke zwischen zwei Spalten
  die Höhe wechseln kann.

**Linienführung** (`edgeCurve()` in `src/shared/rbdGeometry.ts`, vom Editor und von der
Ableitung gemeinsam verwendet):

- Jede Verbindung ist zunächst die S-Kurve wie bisher.
- Nur eine lange Verbindung (mehr als 128 px waagerecht, nicht waagerecht, nicht rückwärts),
  deren S-Kurve einen fremden Block schneidet oder ihm auf 4 px nahekommt, wird umgeleitet.
  Sie läuft dann waagerecht in ihrer Zeile und wechselt die Höhe erst auf den letzten
  64 px vor dem Ziel. Das gilt aber nur, wenn diese Führung selbst frei ist.

Das gilt auch für selbst gezeichnete Diagramme (Derks Entscheidung „Anordnung +
Linienführung“). Weil die S-Kurve der Standard bleibt und nur ersetzt wird, wenn das
Ergebnis besser ist, wird keine Zeichnung schlechter als vorher (Codex-Review PR #97).

Warum in abgeleiteten Diagrammen nichts mehr schneidet: Innerhalb eines Teils steht rechts von einem seiner
Ausgänge in derselben Zeile kein Block mehr, und alle Eingänge des nächsten Teils stehen in
dessen erster Spalte. Die waagerechte Strecke läuft also durch leere Fläche, und die
Höhenänderung liegt in der leeren Lücke vor dem Ziel. Ist die S-Kurve frei, bleibt sie,
sonst wird diese immer freie Führung gewählt.

![Abgeleitetes Zuverlässigkeitsdiagramm für Derks Beispiel](rbd-layout-94.png)

## Verifikation am 22. Dezember 2026

440 Tests in 41 Dateien bestanden. Neu ist `src/sync/faultTreeToRbd.layout.test.ts` (14):

- **Schnittfreiheit:** Jede Verbindung wird entlang ihrer tatsächlichen Kurve abgetastet,
  und keine darf durch einen fremden Block laufen. Außerdem überlappen sich keine Blöcke.
  Geprüft für Derks Beispiel, das verschachtelte Gegenbeispiel, sechs weitere Strukturen
  und 300 zufällige Fehlerbäume, auch mit mehrfach verwendeten Komponenten.
- **Anordnung:** Zweige liegen in eigenen Zeilen, eine Serie in einer Zeile, Anfang und
  Ende auf der Mitte.
- **Linienführung:** Kurze Verbindungen bleiben unverändert (gleicher Pfad wie vorher).
  Lange laufen waagerecht und biegen erst vor dem Ziel ab. Waagerechte und rückwärts
  laufende bleiben unverändert.

Revert-Probe:

- Alte Anordnung mit neuer Linienführung: 6 der 14 Tests schlagen fehl.
- Neue Anordnung mit alter Linienführung: 4 der 14 Tests schlagen fehl.

Beide schließen Derks Beispiel ein.

Im echten Browser (Chromium, ohne sichtbares Fenster) wurden die abgeleiteten Diagramme
für Derks Projekt und das Gegenbeispiel im Editor dargestellt und angesehen. Das Bild oben
stammt daraus, mit hellen Farben für die Dokumentation.

`npm run build` (inklusive `tsc -b`) und Oxlint erfolgreich.

## Nachtrag: Codex-Review von PR #97

1. **Gespeicherte Ableitungen behalten die alte Anordnung.** Ein Zuverlässigkeitsdiagramm,
   das mit der Version vor #94 abgeleitet und gespeichert wurde, wird beim Laden nicht neu
   angeordnet. Import und bloßer Reiterwechsel ändern nach Konzept.md nichts. Mit Derk
   entschieden: nicht beheben, nur dokumentieren. Betroffen sind nur Ableitungen aus den
   wenigen Tagen zwischen #85 und #94, die danach nicht angefasst wurden. Abhilfe: eine
   beliebige inhaltliche Änderung im Fehlerbaum leitet neu ab.
2. **Neue Linienführung verdeckte in selbst gezeichneten Diagrammen Blöcke, an denen die
   S-Kurve vorbeiführte** (Codex-Fall: Quelle (0, 0), fremder Block (350, 0), Ziel
   (600, 180)). Behoben wie oben beschrieben: Die S-Kurve bleibt Standard, umgeleitet wird
   nur, wenn das hilft. Der Editor gibt dazu die übrigen Blöcke als Hindernisse mit, und
   zwar nur für lange Verbindungen.

Zusätzliche Tests: Codex-Fall, Umleitung bei geschnittenem Block, keine Umleitung, wenn
auch die Alternative schneidet, sowie zwei Oberflächentests im Editor
(`Zuverlaessigkeitsdiagramm.routing.test.tsx`). Die Prüfung auf Schneiden tastet etwa alle
2 px ab. Mit nur 96 Abtastpunkten wurde ein Streifen an einer Blockecke übersehen (zufälliger
Baum Nr. 196). Einmalig lief die Zufallsprüfung mit 3000 Bäumen ohne Befund.

Revert-Probe: Gegen die Linienführung aus dem ersten Stand des PR schlagen 4 der neuen
Geometrietests fehl, darunter der Codex-Fall. Ohne Hindernisse im Editor schlägt der
Oberflächentest zur Umleitung fehl. 444 Tests in 42 Dateien bestanden, Build und Oxlint
erfolgreich.

## Nachtrag: Codex-Nachprüfung von PR #97 (Geschwindigkeit)

**[P2] Die Schnittprüfung bremste den Editor.** Sie tastete jede lange Verbindung etwa
alle 2 px ab, und der Editor berechnet bei jedem Zeichnen und jeder Ziehbewegung alle
Verbindungen neu. Codex maß mit `ODER(UND(ODER(X, Y), A1 … An), UND(B1 … Bn))` bei 4970
Verbindungen rund 1,4 s allein für die Linien.

Jetzt rechnet `crosses()` exakt statt abzutasten. Die von `edgeCurve()` erzeugten Kurven
haben Kontrollpunkte, deren x- und y-Werte nie umkehren, also ändern sich x und y entlang
der Kurve nur in eine Richtung. Für jeden Block in der Nähe wird der Kurvenabschnitt über
seiner Breite bestimmt (Bisektion). Dessen Höhenbereich liegt genau zwischen den beiden
Endpunkten und wird mit der Höhe des Blocks verglichen. Der Aufwand hängt damit nicht mehr
von der Länge der Kurve ab.

Messung mit Codex' Struktur, nur die Linienberechnung:

| n | Verbindungen | vorher | nachher |
|---|---|---|---|
| 40 | 1722 | 238 ms | 36 ms |
| 69 | 4970 | 1449 ms | 94 ms |

Neue Tests:

- Die exakte Prüfung stimmt für 5000 zufällige Verbindungen, sowohl S-Kurven als auch
  Umleitungen, und zufällige Blöcke mit einer Abtastung mit 4000 Punkten überein. Ausgenommen
  sind Fälle, in denen die Kurve näher als 1 px am Blockrand vorbeiläuft.
- 200 Prüfungen sehr langer Verbindungen (1 000 000 px) gegen 200 Blöcke bleiben unter
  200 ms. Mit der vorherigen Abtastung dauerte das 190 s.

446 Tests in 42 Dateien bestanden, Build und Oxlint erfolgreich.

