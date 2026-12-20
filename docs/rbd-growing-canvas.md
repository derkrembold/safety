# Scrollbare, bedarfsabhängig wachsende Zeichenfläche für das Zuverlässigkeitsdiagramm (Issue #56)

Agent: Claude Code.

## Ausgangslage

Der RBD-Editor zeichnete Blöcke bisher auf eine Fläche, deren Größe nur aus
`minWidth`/`minHeight` (abgeleitet aus den Blockpositionen) kam, ohne jeden Bezug zum
tatsächlich sichtbaren Ausschnitt. Blöcke konnten dabei nie über den linken/oberen Rand
hinaus verschoben werden: `startMove()`s `positionAt()` klemmte explizit auf
`Math.max(0, ...)`. Im Fehlerbaum wurde genau dieses Problem bereits in mehreren
Schritten gelöst (#22 wachsende/scrollbare Fläche, #34 Wachstum auch nach oben/links, #48
die daraus entstandene Rückkopplungsschleife zwischen Scrollbalken und Viewport, #49
Lernen der realen Scrollbalkenbreite). Dieses Ticket übernimmt exakt diese gehärtete
Lösung aus `src/fehlerbaum/geometry.ts`, statt sie für das Zuverlässigkeitsdiagramm neu
zu erfinden und dieselben, bereits einmal gefundenen Fehler erneut zu begehen.

## Lösung

`geometry.ts`s Hilfsfunktionen (`CANVAS_PADDING`, `canvasOrigin`, `canvasPoint`,
`canvasSize`) sind bereits layoutrichtungsunabhängig (sie arbeiten rein über x/y-Extrema,
ohne Annahme über Aufbaurichtung) und werden direkt wiederverwendet, nicht neu
geschrieben:

- **`origin = canvasOrigin(items)`**: die kleinste x/y-Position über alle Blöcke. Inhalt
  oberhalb/links von (0,0) verschiebt die Zeichnung um denselben Betrag
  (`dx = CANVAS_PADDING - origin.x`, analog `dy`) -- dieselbe Technik, mit der der
  Fehlerbaum negative Modellkoordinaten in einem nur positiv scrollbaren DOM darstellt.
- **`surfaceSize = canvasSize(items, viewport, ..., origin, scrollbarSize)`**: ersetzt die
  bisherigen `minWidth`/`minHeight` durch eine Größe, die mindestens dem Viewport
  entspricht und bei Bedarf in jede Richtung wächst.
- **`toCanvas()`** nutzt jetzt `canvasPoint()` statt direkter Client-Koordinaten, damit
  Zeigerpositionen über den aktuellen Ursprung in Modellkoordinaten umgerechnet werden --
  mit `originRef`, nicht dem React-State `origin` direkt, aus demselben Grund wie im
  Fehlerbaum (Codex-Review PR #35 dort): ein laufender Zug registriert seine Callbacks
  einmalig bei Zugbeginn und würde sonst mit einem veralteten Ursprung weiterlaufen,
  sobald der Zug selbst den Ursprung verschiebt.
- **Viewport-Messung** über `getBoundingClientRect()` statt `clientWidth`/`clientHeight`
  auf dem rollenden Außenrahmen `.rbd-scroll` (nicht mehr der frühere, einzige
  `.rbd-canvas`-Doppelzweck-Container) -- dieselbe Begründung wie Issue #48 im
  Fehlerbaum: Letztere schrumpfen mit dem eigenen Scrollbalken, was sonst eine endlose
  Rückkopplungsschleife erzeugt.
- **`scrollbarSize`** wird einmal gelernt (nie wieder verkleinert) und reserviert bei
  Bedarf Platz auf der jeweils anderen Achse, exakt wie `scrollbarSize` im Fehlerbaum
  (Codex-Review PR #49 dort).
- **Scrollausgleich**: wächst die Fläche nach links/oben, verschiebt ein Effekt
  `scrollLeft`/`scrollTop` um denselben Betrag, damit der sichtbare Ausschnitt visuell
  stabil bleibt, statt sichtbar zu springen.

## CSS-Anpassung

`.rbd-scroll` hatte `max-height: 72vh` (schrumpft mit dem Inhalt). Das hätte dieselbe
Rückkopplungsschleife über die Höhe statt den Scrollbalken erzeugt: der gemessene
Viewport hinge am eigenen Inhalt, der Inhalt wiederum am gemessenen Viewport. Jetzt eine
feste `height: 72vh`, die den Viewport unabhängig vom Inhalt macht -- ohne den
Höhenregler aus dem Fehlerbaum (#42), der für dieses Ticket nicht verlangt ist.

## `CANVAS_PADDING` und bestehende Tests

Die Wiederverwendung von `geometry.ts` bringt automatisch 24px Polsterung rund um den
Inhalt mit (`CANVAS_PADDING`). Bestehende Tests mit festen Pixelerwartungen, deren
Blockposition *nicht* über `toCanvas()` entstand (per Klick aus der Palette platzierte
Blöcke, deren Position direkt im Modellraum berechnet wird), verschieben sich dadurch um
+24 in der Darstellung und wurden entsprechend angepasst. Ein Drop aus der Palette läuft
dagegen einmal durch `toCanvas()` (zieht die Polsterung ab) und beim Rendern wieder
zurück (addiert sie dazu) -- bei Ursprung (0,0) hebt sich das exakt auf, weshalb der
entsprechende Test unverändert blieb (siehe Kommentar dort).

## Codex-Fund: abgeschnittene Verbindungskurven (PR #81)

**[P2]** Die erste Fassung zählte nur die Blöcke für Ursprung und Ausdehnung der Fläche,
nicht die Verbindungskurven. Eine rückwärts laufende Verbindung (Ziel links der Quelle)
schwingt aber über beide Blöcke hinaus: Ihre Kontrollpunkte liegen `bend` rechts vom
Ausgang und `bend` links vom Eingang. Codex hat das in Chromium mit Blöcken bei x=1000 und
x=−1000 nachgestellt. Die Kurve reichte dort auf beiden Seiten rund 150 px über die Fläche
hinaus und war auch durch Scrollen nicht erreichbar, weil das SVG `overflow: hidden` hat.

Fix: Eine gemeinsame Funktion `curve()` berechnet die Kontrollpunkte jeder Verbindung.
Sie wird fürs Zeichnen und für die Flächenberechnung verwendet. Das Rechteck um die vier
Kontrollpunkte geht als zusätzliches Element in `canvasOrigin`/`canvasSize` ein. Eine
Bézierkurve liegt immer innerhalb der konvexen Hülle ihrer Kontrollpunkte, das Rechteck
deckt sie also sicher ab. Anders als die `getBBox()`-Messung im Fehlerbaum braucht das
kein Browser-Layout und lässt sich deshalb auch in jsdom prüfen. Die Vorschaulinie beim
Verbinden zählt nicht mit, weil sie nur vorübergehend sichtbar ist.

## Verifikation am 20. Dezember 2026

329 Tests in 32 Dateien bestanden, davon 6 neu in
`src/tabs/Zuverlaessigkeitsdiagramm.canvas.test.tsx` (nach demselben Muster wie die
"Wachsende Zeichenfläche"-Tests in `FehlerbaumEditor.test.tsx`): Stabilität bei
schwankendem `clientWidth`/`clientHeight`, Lernen der Scrollbalkenbreite, Wachstum
rechts/unten, Wachstum für einen einzelnen, weit negativ gezogenen Block (der historische
Fehlerbaum-Fund, bei dem ein einzelnes Element ohne Anker bei 0 die eigene Verschiebung
gegen sich selbst aufhebt), Wachstum links/oben mit Scrollausgleich, sowie kein Zurück-
springen beim Weiterziehen nach einer Ursprungsverschiebung (Codex-Regression-Muster aus
PR #35 im Fehlerbaum). Per Revert-Probe bestätigt: 5 der 6 neuen Tests schlagen gegen den
vorherigen Stand korrekt fehl (der sechste, Stabilität bei schwankendem `clientWidth`,
ist gegen den alten Code trivial erfüllt, da dieser den Viewport nie gemessen hat -- kein
Regressionsschutz für #56 selbst, aber ein sinnvoller allgemeiner Schutz für die neue
Messlogik). `npm run build` (inklusive `tsc -b`) und Oxlint erfolgreich.

Nach dem Codex-Fix: 330 Tests. Neu ist ein Regressionstest für eine rückwärts laufende
Verbindung (Block 2 → Block 1). Er prüft, dass alle Pfadkoordinaten innerhalb der Fläche
liegen und die Fläche genau 716 px breit ist. Gegen den Stand vor dem Fix schlägt er
korrekt fehl, weil die Fläche dort nur 414 px breit ist.

Kein manueller Browsertest -- kein Browser-Tooling in dieser Session verfügbar.
