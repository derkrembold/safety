# Verlauf PFD(t) über drei Prüfintervalle (#140)

Abgespalten von #46. Entscheidungen Derk vom 25.12.2026:

- Mehrere Prüfintervalle, damit der Reset sichtbar wird.
- Dazu eine Vergleichskurve ohne Prüfung.

![PFD-Verlauf im BDD-Reiter, λ = 10⁻⁵/h, τ = 8760 h](pfd-verlauf-140.png)

## Was angezeigt wird

Nach „Berechnen“ steht im Ergebnisbereich unter dem Verlauf R(t)/F(t) der Abschnitt „Verlauf PFD(t)
über drei Prüfintervalle“. Er sieht in allen drei Editoren gleich aus.

- **PFD(t), Prüfung alle τ** (durchgezogen): Die Kurve steigt bis zur Prüfung an und springt danach
  auf 0 (Sägezahn).
- **ohne Prüfung** (gestrichelt, dieselbe Farbe etwas zurückgenommen): Dasselbe System ohne
  Wiederholungsprüfung. Die Kurve steigt einfach weiter. Im ersten Intervall deckt sie sich mit
  PFD(t).
- **PFDavg** (waagerechte gestrichelte Linie, beschriftet): Die mittlere Höhe eines Zahns. Das ist
  genau der Wert im Abschnitt „Rechnerische SIL-Einordnung“.
- **SIL-Grenzen** (feine gepunktete Linien): Gezeigt werden nur die Grenzen, die im sichtbaren
  Bereich liegen und sich mit mindestens 5 % der Achsenhöhe von der Nulllinie abheben. Die
  Einstufung selbst steht weiterhin als Text darüber.
- **Zeitachse:** 0, τ, 2τ und 3τ aus dem Prüfintervall der Projektparameter.
- **Werte an einem Zeitpunkt:** Fadenkreuz per Maus oder Tastatur wie bei R(t). Die Wertetabelle
  zeigt die Werte in Vierteln des Intervalls. Zu den Prüfzeitpunkten zeigen Fadenkreuz und Tabelle
  den Wert unmittelbar vor der Prüfung.
- **Annahmen:** Sie stehen als Tooltip an der Abschnittsüberschrift (#51):
  - Die Prüfung findet jeden Ausfall.
  - Die Reparatur erfolgt sofort.
  - Während der Prüfung tritt kein Bedarf ein.
  - Die Prüfung verursacht keine Ausfälle.

## y-Achse

Die Achse richtet sich nach dem Sägezahn. Sie reicht bis zur Vergleichskurve, aber höchstens bis
zum Dreifachen des höchsten Zahns, aufgerundet auf einen runden Wert.

Hintergrund: Ohne Prüfung wächst die PFD eines Systems, das erst bei k Ausfällen versagt, mit tᵏ.
Im Beispiel (vier Komponenten nötig) liegt sie nach 3τ um das 81-Fache über dem Zahn. Eine Achse
bis dorthin drückt den Sägezahn an die Nulllinie.

- **Komponenten in Reihe** (PFD ~ t): Die Vergleichskurve erreicht nach 3τ genau das Dreifache und
  bleibt ganz im Bild.
- **Redundante Strukturen:** Die Vergleichskurve läuft oben aus dem Bild. Ihr Endwert steht mit
  „↑“ am oberen Rand. Tooltip, Tabelle und Screenreader zeigen immer die echten Werte.

## Modell

Gerechnet wird wie bei PFDavg:

- Je Komponente gilt q_i(u) = min(1, λ_i·u), dabei ist u die Zeit seit der letzten Prüfung.
- Das System wird über das BDD ausgewertet (`instantaneousSystemPfd`).
- Ohne Prüfung gilt u = t.
- Je Intervall gibt es 40 Stützstellen. Der Sprung nach der Prüfung ist ein eigener Punkt zur
  selben Zeit.
- Bei λ·τ ≥ 0,1 erscheint weiterhin die bekannte Warnung zur linearen Näherung.

## Ein Baustein für beide Diagramme

`src/fehlerbaum/TimeChart.tsx` ist jetzt das gemeinsame Zeitdiagramm. `ReliabilityChart` (#46)
und `PfdChart` (#140) legen nur Kurven, Achsen und Bezugslinien fest. Darstellung, Fadenkreuz,
Tabelle und Beschriftung am Rand sind damit in beiden gleich.

Die Beschriftungen am rechten Rand werden auseinandergeschoben, bei mehr als zwei Beschriftungen
mit mindestens 17 px Abstand. Linien werden auf die Zeichenfläche begrenzt.

## Prüfung

`src/fehlerbaum/pfdCurve.test.tsx` enthält 9 Tests:

- Drei Intervalle, nach jeder Prüfung ein Sprung auf 0.
- An jedem Punkt stimmt die Kurve mit der geschlossenen Formel überein und wiederholt sich je
  Intervall.
- Die Kurve ohne Prüfung ist im ersten Intervall gleich und danach größer.
- Der Mittelwert eines Zahns (Trapezregel) ergibt PFDavg.
- Fehlerfälle (fehlende Ausfallrate, ungültiges Prüfintervall).
- y-Achse und Kurzformat der Werte.
- Diagramm: Sägezahn, Vergleichskurve, PFDavg, sichtbare SIL-Grenze, Annahmen im Tooltip.
- Die gekappte Vergleichskurve hat „↑“ und keinen Punkt. Eine einzelne Komponente bleibt ganz im
  Bild.
- Fadenkreuz zum Prüfzeitpunkt und Wertetabelle.

Die Tests aus #46 laufen unverändert gegen den gemeinsamen Baustein.

- **Gegenprobe:** Gegen master schlagen 8 der 9 Tests fehl. Der Test der Achsenhilfen hängt nicht
  am Ergebnisbereich.
- **Chromium:** In allen drei Editoren gemessen, mit identischen Werten. Keine Beschriftung
  überdeckt eine andere, geprüft mit realistischen Raten (λ = 10⁻⁵/h), mit großen Raten
  (λ·τ = 0,88) sowie bei 9900 h und 0,01 h Missionsdauer.
- **Gesamt:** 590 Tests bestanden, Build und Oxlint ohne Befund.

## Nachtrag: Codex-Review zu PR #142

1. **[P2] Sättigung:** Bei großem λ·τ wird q_i = min(1, λ_i·u) schon vor der Prüfung 1. Die
   gleichmäßigen Stützstellen trafen den Knick bei u = 1/λ_i nicht. Die Linie verband über ihn
   hinweg, und die gezeichnete Fläche wich von PFDavg ab. Bei λ = 1/h und τ = 1000 h ergab sie
   0,9875 statt 0,9995.
   - Jetzt kommen die Knicke als zusätzliche Stützstellen hinzu: im Sägezahn in jedem Intervall bei
     kτ + 1/λ_i, in der Vergleichskurve bei t = 1/λ_i.
   - Die Fläche ergibt dann genau PFDavg.
   - Das Fadenkreuz wählt den zeitlich nächsten Punkt, weil die Stützstellen nicht mehr gleichmäßig
     liegen.
   - Die Tabelle wählt ihre Zeilen nach Zeitpunkten (Viertel von τ bzw. Zehntel der Missionsdauer)
     statt nach jeder n-ten Stützstelle.
2. **[P2] Gebrochene Prüfintervalle:** Bei τ = 40,4 h stand am Prüfzeitpunkt „40 h“ und danach
   „41 h“ statt 41,41 h.
   - `timeDecimals` wählt die Nachkommastellen so, dass jede Stützstelle, jede Achsenmarke und jede
     Tabellenzeit auf 0,1 % des kleinsten Abstands genau angezeigt wird.
   - Achse: 0 h, 40,4 h, 80,8 h, 121,2 h. Fadenkreuz: 40,4 h, dann 41,41 h. Tabelle: 10,1 h,
     20,2 h usw.

Tests:

- 4 neue in `pfdCurve.test.tsx`, jetzt 13: Fläche bei Sättigung gleich PFDavg (0,9995), Knick in
  jedem Intervall, nächster Punkt beim Fadenkreuz, τ = 40,4 h in Achse, Fadenkreuz und Tabelle,
  Nachkommastellen.
- Gegenprobe: Mit der alten Rechnung schlagen die beiden Sättigungstests fehl, mit der alten
  Zeitformatierung der Test für τ = 40,4 h.
- Chromium: keine überlappenden Beschriftungen bei τ = 40,4 h, bei Sättigung (λ = 1/h) und im
  Beispiel.
- Gesamt: 594 Tests bestanden, Build und Oxlint ohne Befund.
