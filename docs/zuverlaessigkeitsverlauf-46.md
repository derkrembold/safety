# Verlauf R(t) und F(t) bis zur Missionsdauer (#46)

Entscheidung Derk vom 25.12.2026: #46 umfasst nur R(t) und F(t). Der Verlauf der PFD über das
Prüfintervall (Sägezahn) folgt in #140.

![Verlauf im BDD-Reiter, Fadenkreuz bei 3066 h](zuverlaessigkeitsverlauf-46.png)

## Was angezeigt wird

Nach „Berechnen“ zeigt der Ergebnisbereich unter den Systemwerten den Abschnitt „Verlauf R(t) und
F(t) bis zur Missionsdauer“. Er ist aufgeklappt und lässt sich einklappen. Der Ergebnisbereich ist
derselbe in Fehlerbaum, RBD und BDD, deshalb sieht der Verlauf überall gleich aus.

- **Zeitachse:** von 0 bis zur Missionsdauer aus den Projektparametern, ohne eigene Eingabe. Die
  Teilstriche sind runde Werte, die Missionsdauer steht immer am Ende. Ein runder Teilstrich zu nah
  an der Missionsdauer entfällt, damit sich die Beschriftungen nicht überdecken.
- **Werte am Ende:** Am Kurvenende stehen R und F zur Missionsdauer. Das sind genau die Systemwerte
  darüber.
- **Werte an einem Zeitpunkt:**
  - Mit der Maus zeigt ein Fadenkreuz R(t) und F(t).
  - Mit der Tastatur geht das ebenso: Fläche anwählen, dann Pfeiltasten, mit Umschalt in
    Zehnerschritten, sowie Pos1 und Ende.
  - Screenreader lesen den Wert vor.
- **Wertetabelle:** „Werte als Tabelle“ zeigt den Verlauf in Zehntelschritten der Missionsdauer.
- **Erklärung:** Was R(t) und F(t) bedeuten, steht als Tooltip an der Abschnittsüberschrift (#51).

## Modell

Für jede Komponente gilt R_i(t) = exp(−λ_i·t), ohne Prüfung und ohne Reparatur, also ohne Reset. Das
System wird wie bei den Systemwerten über das BDD ausgewertet (`systemReliability`), nur an 121
Zeitpunkten. Der letzte Punkt ist genau die Missionsdauer. F(t) wird nicht als 1 − R(t) gerechnet,
sondern direkt (`expm1`), damit kleine Werte nicht durch Rundung verloren gehen.

Die Systemkurve ist im Allgemeinen keine reine Exponentialfunktion. Im Beispielprojekt fällt das
System erst aus, wenn mehrere Komponenten ausgefallen sind, deshalb beginnt F(t) flach.
`sharedSensorProject` (Sensor UND (Ventil A ODER Ventil B)) zeigt das am einfachsten: Am Anfang
wächst F(t) quadratisch statt linear.

Fehlt eine Ausfallrate oder ist die Missionsdauer ungültig, steht im Abschnitt die Fehlermeldung
statt der Kurve.

## Gestaltung

- Eine y-Achse von 0 bis 1 mit dünnen Gitterlinien. Linien 2 px.
- Legende oben. Beide Kurven sind zusätzlich am Ende beschriftet, die Farbe allein unterscheidet sie
  also nie. Liegen die Endwerte nah beieinander, werden die Beschriftungen auseinandergeschoben.
- Linienfarben: die Akzente der App, eine Stufe dunkler, R(t) blau `#6b93ea`, F(t) orange
  `#dc8069`. Auf der dunklen Fläche geprüft: Helligkeitsband, Unterscheidbarkeit bei
  Farbsehschwäche, Kontrast mindestens 3:1. Texte bleiben in den Textfarben.

## Prüfung

- `src/fehlerbaum/reliabilityCurve.test.tsx` (8 Tests):
  - Die Kurve beginnt bei R = 1, F = 0.
  - Sie endet genau beim Systemwert.
  - An jedem Punkt stimmt sie mit der geschlossenen Formel überein, und R + F = 1.
  - F(t) wächst bei Redundanz am Anfang quadratisch.
  - Bei fehlender Ausfallrate steht die Fehlermeldung statt der Kurve.
  - Teilstriche, Tooltip, Fadenkreuz per Tastatur und Wertetabelle verhalten sich wie beschrieben.
- **Gegenprobe:** Gegen master schlagen 7 der 8 Tests fehl. Der Test der Teilstriche hängt nicht am
  Ergebnisbereich.
- **Chromium:** In allen drei Editoren gemessen, mit identischen Werten (R(8760 h) = 0,7673378).
  Keine Beschriftungen überdecken sich, das Fadenkreuz zeigt bei 3066 h R = 0,9853496 und
  F = 0,01465042.
- **Gesamt:** 571 Tests bestanden, Build und Oxlint ohne Befund.

![Verlauf im Fehlerbaum-Reiter](zuverlaessigkeitsverlauf-46-fehlerbaum.png)

## Nachtrag: Codex-Review zu PR #141

1. **[P2] Kurze Missionsdauern als „0 h“:** Bei 0,01 h waren alle Zeitmarken, das Fadenkreuz und die
   Tabelle mit „0 h“ beschriftet.
   - Unter 1 h zeigt die Achse jetzt Minuten, unter 1 min Sekunden. Gerechnet wird weiter in Stunden.
   - Die Nachkommastellen richten sich nach dem Abstand der Kurvenpunkte bzw. der Teilstriche. So
     werden verschiedene Zeitpunkte nie gleich beschriftet.
   - Bei 0,01 h: Start „0 s“, erster Schritt „0,3 s“, Ende „36 s“.
   - Code: `src/fehlerbaum/chartTicks.ts` (`timeScale`, `decimalsFor`, `formatTime`).
2. **[P3] Überlappende Achsenbeschriftung bei 9000 h:** Die feste 90-Prozent-Grenze ließ „8.000 h“
   neben „9.000 h“ stehen.
   - `visibleTicks` lässt jetzt jede Zwischenmarke weg, deren halbe Beschriftungsbreite plus 8 px
     Abstand die rechtsbündige Endmarke berühren würde.
   - Die Breite wird für die Monospace-Schrift geschätzt (0,62 em je Zeichen). Im Chromium weicht
     die Schätzung um höchstens 0,4 px von der echten Breite ab.
   - Gemessen bei 8760, 9000, 9900, 1500, 100 000, 0,75 und 0,01 h: keine Überdeckung, kleinster
     Abstand 9,9 px (9900 h).

Tests in `src/fehlerbaum/reliabilityCurve.test.tsx`, jetzt 18:

- Je Missionsdauer: keine Überdeckung und keine doppelten Beschriftungen.
- Bei 9000 h entfällt „8.000 h“.
- Bei 0,01 h sind Start, erster Schritt und Ende unterscheidbar.
- Einheitenwechsel und Nachkommastellen.
