# Look and Feel: Überschrift und Knöpfe in allen drei Editoren gleich (#138)

Bei #136 bemerkt, Entscheidungen Derk vom 25.12.2026.

| Fehlerbaum | Zuverlässigkeitsdiagramm |
|---|---|
| ![Fehlerbaum](look-and-feel-138-fehlerbaum.png) | ![RBD](look-and-feel-138-rbd.png) |

## Überschrift

Vorher hatten RBD und BDD eine sichtbare Überschrift über der Zeichenfläche, der Fehlerbaum nicht.
Entscheidung Derk (Variante B): Die sichtbare Überschrift fällt weg, denn der aktive Reiter zeigt
den Namen schon. Alle drei Editoren haben jetzt eine `<h2>` nur für Screenreader (Klasse
`visually-hidden` in `src/index.css`), auch der Fehlerbaum („Fehlerbaumanalyse“).

Im echten Chromium beginnt die Zeichenfläche jetzt in allen drei Editoren bei 165 px. Vorher lag sie
im RBD und BDD um die Höhe der Überschrift tiefer.

## Knöpfe in der Seitenleiste

Bemerkt wurden die gestrichelten Knöpfe „Übernehmen“/„Abbrechen“ der Projektparameter. Die Ursache
reichte weiter:

- Im Fehlerbaum hatten diese Knöpfe keine eigene Gestaltung und sahen aus wie der Standardknopf des
  Browsers, der in Firefox und Edge anders aussieht. Ausgegraut galten die globalen Regeln aus
  `index.css`: gestrichelt, halbe Deckkraft.
- Im RBD und BDD bekamen sie über `.rbd button` die Gestaltung der Diagrammknöpfe. Diese Regel
  überschrieb dabei den gestrichelten Rahmen: gleiche Spezifität, später geladen.

Jetzt haben alle Knöpfe in den Seitenleisten-Abschnitten (`.ft-parameters`: Projektparameter,
Komponente, Reduktion) eine gemeinsame Gestaltung, wie die Knöpfe im Ergebnisbereich. Ausgegraut
sind sie überall gestrichelt. Die Sonderregeln für die Reduktionsknöpfe aus #101 entfallen bis auf
die Ausrichtung.

Im echten Chromium gemessen, „Übernehmen“ ausgegraut, in allen drei Editoren gleich: gestrichelt,
Rahmen `rgb(65, 72, 104)`, Hintergrund `rgb(36, 40, 59)`, Text `rgb(192, 202, 245)`, Abstand
5 px 10 px, Ecken 6 px.

## Tests

`src/lookAndFeel.integration.test.tsx` lädt das echte CSS in der Reihenfolge der App (index.css
zuerst) und prüft für alle drei Editoren:

- Die Überschrift gibt es nur für Screenreader.
- Ausgegraute Knöpfe sind gestrichelt.
- Der Knopf „Übernehmen“ hat in RBD und BDD dieselben berechneten Werte wie im Fehlerbaum:
  Rahmen, Ecken, Hintergrund, Farbe, Abstand, Deckkraft und Mauszeiger.

Gegen master schlagen alle vier Tests fehl. Mit nur der alten RBD-Regel schlägt die Prüfung des
gestrichelten Rahmens in RBD und BDD fehl, mit der alten Knopfgestaltung der Vergleichstest. 563
Tests in 57 Dateien bestanden, Build und Oxlint ohne Fehler.
