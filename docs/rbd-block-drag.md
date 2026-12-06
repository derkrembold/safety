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

## Verifikation am 6. Dezember 2026

293 Tests in 28 Dateien bestanden (6 neu für #68: Greifversatz bleibt erhalten statt
Sprung zur Blockmitte, kontinuierliches Folgen während der Bewegung, Verbindungslinie
bewegt sich mit, Endposition bleibt nach Reiterwechsel erhalten und der jeweils andere
Block bleibt unberührt, einfacher Klick wählt weiterhin ohne Verschieben aus, Abbruch
bei Reiterwechsel mitten im Zug ohne Absturz). Per Revert-Probe bestätigt: vier der sechs
neuen Tests schlagen gegen den vorherigen (nativen Drag-)Stand korrekt fehl; die beiden
übrigen (Klick-Auswahl, Abbruch bei Reiterwechsel) bestehen erwartungsgemäß auch vorher,
da sich dieses Verhalten durch die Umstellung nicht ändert. `npm run build`,
TypeScript-Typecheck und Oxlint erfolgreich.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar. Insbesondere
der von der Akzeptanzkriterien-Liste explizit geforderte Vergleichstest in Edge bleibt
Codex' bzw. Derks eigener Prüfung vorbehalten.
