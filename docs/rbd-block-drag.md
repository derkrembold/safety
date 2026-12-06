# Blöcke im Zuverlässigkeitsdiagramm flüssig verschieben (Issue #68)

Agent: Claude Code.

Bestehende Blöcke ließen sich bisher nur per nativem HTML5-Drag-and-Drop verschieben:
`.rbd-block` war `draggable`, und `drop()` setzte beim Loslassen die **Blockmitte**
unter den Zeiger (`clientX - rect.left - width / 2`, entsprechend für y) — unabhängig
davon, an welcher Stelle der Block gegriffen wurde. Dadurch sprang der Block beim
Loslassen auf eine neue Position, sobald nicht exakt in der Mitte gegriffen wurde, und
folgte während des Ziehens nur dem nativen Browser-Drag-Abbild, nicht der tatsächlichen
Position im Diagramm.

## Umsetzung

Verschieben läuft jetzt über dieselbe Zeiger-Mechanik wie im Fehlerbaum (`startMove` in
`FehlerbaumEditor.tsx`) und wie das Verbinden im RBD selbst seit #61: `track()` aus
`src/shared/pointerTracking.ts` liefert fenster-weite `pointermove`/`pointerup`/
`pointercancel`-Ereignisse. Die neue Funktion `startMove()`:

- merkt sich die Blockposition und die Zeigerposition (in Canvas-Koordinaten über
  `toCanvas()`, das bereits Scrollversatz über `getBoundingClientRect()` korrekt
  berücksichtigt) beim Zugbeginn,
- berechnet bei jeder Bewegung die neue Position als `startPosition + (aktueller Punkt -
  Startpunkt)` -- der Versatz zwischen Zeiger und Block bleibt dadurch über die gesamte
  Bewegung erhalten, unabhängig vom Greifpunkt,
- speichert kontinuierlich über `save()`, nicht erst beim Loslassen, sodass Block und
  seine Verbindungslinien (die aus derselben `position()`-Funktion lesen) der Bewegung
  sichtbar folgen.

Eine untere Grenze von 0 je Achse verhindert, dass ein Block vollständig negativ aus dem
Canvas heraus verschoben wird -- das wachsende Canvas nach oben/links (analog zu #34 im
Fehlerbaum) ist ausdrücklich #56s Aufgabe, nicht Teil dieses Tickets.

Die Palette-Erzeugung eines neuen Blocks (natives Drag aus der Seitenleiste, `blockType`)
ist unverändert und bleibt #64s Zuständigkeit (Edge-Kompatibilität dieses nativen
Drag-Mechanismus). `drop()` behandelt jetzt ausschließlich diesen Fall.

## Codex-Fund: gelöschter Block kehrte mitten im Zug zurück

Codex fand im Review zu PR #76 einen echten, im Chromium reproduzierten Bug: Wurde ein
gerade gezogener Block währenddessen per Entf gelöscht, stellte die *nächste*
Zeigerbewegung ihn (samt Kanten) wieder her. Ursache: `startMove()`s Bewegungs-Callback
schließt `diagram`/`project` beim Zugbeginn ein; `erase()` entfernte den Block zwar aus
dem aktuellen Projektstand, brach aber die laufende Zeigerverfolgung nicht ab. Die
nächste Bewegung schrieb deshalb den veralteten, eingefangenen Diagrammstand -- Block
und Kante eingeschlossen -- zurück.

Fix: `erase()` bricht jetzt zuerst eine eventuell laufende Verfolgung ab
(`cancelTracking.current?.()`), bevor es löscht -- dieselbe Absicherung, die der
Unmount-Effekt aus #63 schon für den Reiterwechsel bietet, jetzt auch für das Löschen
mitten im Zug. Da `startMove()` beim Drücken immer selbst `select(nodeId)` aufruft, ist
während eines laufenden Blockzugs stets genau dieser Block ausgewählt; `erase()` löscht
also nie einen anderen Block als den gerade gezogenen.

## Verifikation am 6. Dezember 2026

294 Tests in 28 Dateien bestanden (6 neue für #68 plus ein Regressionstest für den
Codex-Fund: pointerDown → Entf → pointerMove → pointerUp lässt den Block und seine Kante
gelöscht, der übrige Block bleibt unberührt). Per Revert-Probe bestätigt: vier der sechs
#68-Tests schlagen gegen den vorherigen (nativen Drag-)Stand korrekt fehl, die beiden
übrigen (Klick-Auswahl, Abbruch bei Reiterwechsel) bestehen erwartungsgemäß auch vorher;
der Regressionstest schlägt gegen den Stand vor dem `erase()`-Fix korrekt fehl (exakt die
von Codex beschriebene Wiederherstellung). `npm run build`, TypeScript-Typecheck und
Oxlint erfolgreich.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar. Insbesondere
der von der Akzeptanzkriterien-Liste explizit geforderte Vergleichstest in Edge bleibt
Codex' bzw. Derks eigener Prüfung vorbehalten.
