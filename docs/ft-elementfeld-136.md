# Fehlerbaum-Elementfeld wie RBD und BDD (#136)

Von Derk am 25.12.2026 bemerkt: Das Elementfeld des Fehlerbaums wich in Aussehen und Bedienung
vom Zuverlässigkeitsdiagramm und vom BDD ab.

![Fehlerbaum mit dunklem Elementfeld, ohne Höhenregler](ft-elementfeld-136.png)

## Änderungen

- **Kein Regler „Höhe Elementfeld“ mehr.** Er kam mit #42, weil der Ergebnisbereich zu viel Platz
  wegnahm. Inzwischen lässt sich der Ergebnisbereich in allen drei Editoren einklappen und hat
  einen eigenen Regler. Der Regler für das Elementfeld wird dafür nicht mehr gebraucht.
- **Feste Höhe von 72vh** wie in RBD und BDD (vorher 560 px, per Regler einstellbar).
- **Dunkler Hintergrund** `--bg-sunken` statt `--bg` (Entscheidung Derk), Punktraster 20 px statt
  24 px, Eckenradius 6 px statt 8 px, alles wie in RBD und BDD.

Im echten Chromium bei 900 px Fensterhöhe gemessen: Das Elementfeld ist im Fehlerbaum 648 px hoch
und im RBD ebenfalls 648 px. Der Hintergrund ist in beiden `rgb(14, 14, 20)`. Die feste Höhe aus
PR #50 (`flex-shrink: 0`) bleibt, sonst würde das Feld neben dem Ergebnisbereich zusammengedrückt.

## Tests

- `src/canvasLook.test.ts` (neu): vergleicht die CSS-Regeln des Fehlerbaums mit denen des RBD.
  Geprüft werden Höhe, Hintergrund, Punktraster und Eckenradius.
- `src/fehlerbaum/FehlerbaumEditor.test.tsx`: Der Test für den Regler aus #42 ist ersetzt. Jetzt
  wird geprüft, dass es keinen Regler „Höhe Elementfeld“ mehr gibt und das Feld keine eigene
  Höhe per Style setzt.

Gegen den alten Stand schlagen alle drei neuen Tests fehl. 559 Tests in 56 Dateien bestanden, Build
und Oxlint ohne Fehler.
