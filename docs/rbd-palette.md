# Blockpalette wie die Elementauswahl im Fehlerbaum (Issue #90)

Agent: Claude Code.

Derks Wunsch vom 20.12.2026: dasselbe Aussehen und Verhalten wie die Elementauswahl rechts
im Fehlerbaum, „genau so wie im Fehlerbaum“.

## Umsetzung

Die rechte Spalte verwendet jetzt dieselben Klassen und denselben Aufbau wie
`FehlerbaumEditor.tsx` mit `Sidebar.tsx`:

| | Fehlerbaum | Zuverlässigkeitsdiagramm |
|---|---|---|
| Rechte Spalte | `.ft-side-column` | `.ft-side-column` |
| Rahmen um die Auswahl | `<aside class="ft-sidebar">` „Elemente“ | `<aside class="ft-sidebar">` „Blöcke“ |
| Einträge | `.ft-sidebar-item`: Symbol 44×44 und Name | dasselbe, für Anfang, Block, Ende |
| Einfügen | Ziehen oder Doppelklick | Ziehen oder Doppelklick (vorher einfacher Klick) |
| Hinweis | Tooltip „In das Feld ziehen oder doppelklicken“ | derselbe Tooltip; bei Anfang/Ende ergänzt um „Optional, kann nicht ausfallen …“ |
| Parameter-Panels | unter der Auswahl in der Spalte | unter der Auswahl in der Spalte (vorher in derselben Box) |
| Leere Fläche | `.ft-empty` „Elemente aus der Seitenleiste in dieses Feld ziehen.“ | `.ft-empty` „Blöcke aus der Seitenleiste in dieses Feld ziehen.“ |
| Meldungen | `.ft-notice` unten links auf der Fläche, verschwindet nach 4 s | dasselbe (vorher Text in der Seitenleiste) |
| Aufteilung | `.ft-editor`: Flex, Spalte `min(19rem, 40%)` | `.rbd-workspace` genauso (vorher Raster mit 150 bis 210 px) |

Das Symbol eines Eintrags ist ein kleiner Block mit der Klasse `.glyph` aus dem Fehlerbaum
(gleiche Füllung und Kontur) und seinen Anschlüssen: Anfang nur rechts, Ende nur links,
Block auf beiden Seiten.

Anfang und Ende, die schon auf der Fläche liegen (#88), sind halb transparent, nicht
ziehbar und reagieren nicht auf Doppelklick. Ihr Tooltip sagt dann, dass es höchstens einen
gibt. Das ist die einzige Zusatzregel gegenüber dem Fehlerbaum, weil es dort keine
Elemente mit Höchstzahl gibt.

## Folgen, die man kennen sollte

- **Einfacher Klick fügt nicht mehr ein**, genau wie im Fehlerbaum.
- **Tastaturbedienung der Palette entfällt.** Die Einträge waren bisher Schaltflächen und
  damit per Tab und Enter erreichbar. Jetzt sind sie wie im Fehlerbaum `div`-Elemente ohne
  Fokus. Wer beide Paletten tastaturbedienbar haben möchte, sollte das als eigenes Issue
  für beide Editoren gemeinsam angehen.
- **Die Hinweistexte unter der Palette** (Verbinden, Löschen, Anfang/Ende) sind entfallen.
  Wie im Fehlerbaum stehen die Hinweise nur noch im Tooltip.

## Verifikation am 20. Dezember 2026

395 Tests in 38 Dateien bestanden. Neu ist `src/tabs/Zuverlaessigkeitsdiagramm.palette.test.tsx`
(5): gleicher Aufbau wie die Fehlerbaum-Seitenleiste (Klassen, ziehbare Karten mit Symbol,
Tooltip, keine Schaltflächen und keine Hinweistexte), Einfügen erst per Doppelklick,
Parameter-Panels außerhalb der Palette, Hinweis bei leerer Fläche, Meldung als
`.ft-notice`, die nach 4 Sekunden verschwindet. Gegen den vorherigen Editor schlagen alle 5
fehl.

Angepasst wurden alle bestehenden Tests, die die Palette per Klick bedienten (8 Dateien).
Sie fügen jetzt per Doppelklick auf die Karte ein.

`npm run build` (inklusive `tsc -b`) und Oxlint erfolgreich. Die neue Regel für nicht
verfügbare Einträge steht im gebauten CSS. Wie bei #69/#82 lässt sich die Darstellung in
jsdom nicht prüfen. Kein manueller Browsertest, weil in dieser Session kein
Browser-Werkzeug verfügbar ist.
