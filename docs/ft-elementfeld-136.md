# Fehlerbaum-Elementfeld wie RBD und BDD (#136)

Von Derk am 25.12.2026 bemerkt: Das Elementfeld des Fehlerbaums wich in Aussehen und Bedienung
vom Zuverlässigkeitsdiagramm und vom BDD ab.

![Fehlerbaum mit dunklem Elementfeld, ohne Höhenregler](ft-elementfeld-136.png)

## Änderungen

- **Kein Regler „Höhe Elementfeld“ mehr.** Er kam mit #42, weil der Ergebnisbereich zu viel Platz
  wegnahm. Inzwischen lässt sich der Ergebnisbereich in allen drei Editoren einklappen und hat
  einen eigenen Regler. Der Regler für das Elementfeld wird dafür nicht mehr gebraucht.
- **Feste Höhe** wie in RBD und BDD: 72vh plus Rand (vorher 560 px, per Regler einstellbar).
- **Dunkler Hintergrund** `--bg-sunken` statt `--bg` (Entscheidung Derk), Punktraster 20 px statt
  24 px, Eckenradius 6 px statt 8 px, alles wie in RBD und BDD.

Im echten Chromium bei 1440 × 900 gemessen, jeweils die Außenhöhe (`offsetHeight`) des
Scrollbereichs mit Rand: Fehlerbaum `.ft-canvas` 650 px, RBD und BDD `.rbd-scroll` je 650 px.
Der Hintergrund ist überall `rgb(14, 14, 20)`. Die feste Höhe aus PR #50 (`flex-shrink: 0`) bleibt,
sonst würde das Feld neben dem Ergebnisbereich zusammengedrückt.

## Tests

- `src/canvasLook.test.ts` (neu): vergleicht die CSS-Regeln des Fehlerbaums mit denen des RBD.
  Geprüft werden sichtbare Außenhöhe samt Rand, Hintergrund, Punktraster und Eckenradius.
- `src/fehlerbaum/FehlerbaumEditor.test.tsx`: Der Test für den Regler aus #42 ist ersetzt. Jetzt
  wird geprüft, dass es keinen Regler „Höhe Elementfeld“ mehr gibt und das Feld keine eigene
  Höhe per Style setzt.

Gegen den alten Stand schlagen alle drei neuen Tests fehl. 559 Tests in 56 Dateien bestanden, Build
und Oxlint ohne Fehler.

## Nachtrag: Codex-Review PR #137

P3: Die sichtbaren Außenhöhen unterschieden sich um 2 px. Im RBD und BDD kommen die beiden
1-px-Ränder zu den 72vh von `.rbd-scroll` hinzu (content-box). Im Fehlerbaum liegen sie in
`.ft-canvas` innerhalb des 72vh hohen Rahmens. Die erste Messung hatte außerdem verschiedene Boxen
verglichen: den Fehlerbaum-Rahmen mit der inneren Fläche `.rbd-canvas` statt mit `.rbd-scroll`.

Fix: `.ft-canvas-frame` ist jetzt `calc(72vh + 2px)` hoch. RBD und BDD bleiben unverändert. Der
CSS-Test leitet die erwartete Höhe aus Höhe und Rand von `.rbd-scroll` ab und prüft den Rand von
`.ft-canvas`. Gegen den Stand `33797e5` schlägt er fehl. Gemessen und oben korrigiert: Die
Außenhöhe ist in allen drei Editoren 650 px.

