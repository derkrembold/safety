# PFD-Verlauf: Warnung zur Linearisierung, SIL-Linien als „SIL k“ (#143)

Folge von #140, Fragen und Entscheidungen Derk vom 25.12.2026.

![Projekt aus dem Anlass: Warnung unter dem PFD-Verlauf, Linie „SIL 3“](pfd-warnung-143.png)

## Anlass

Im Beispielprojekt ist TOP = (E1 ODER E2) UND E3 UND E4. Dabei ist λ1 = λ2 = 10⁻⁶/h und
λ3 = λ4 = 10⁻⁴/h, τ = 5000 h.

Ergebnis: F(5000 h) ≈ 0,00154, PFD(5000 h) ≈ 0,00249. Im ersten Prüfintervall beschreiben beide
dasselbe. Der Unterschied liegt an der Rechnung:

- F(t) rechnet exakt mit q = 1 − e^(−λt).
- PFD rechnet wie IEC 61508 linear mit q ≈ λ·t.

Bei λ·t = 0,5 liegt die Näherung je Komponente 27 % höher (0,5 statt 0,393). Bei drei nötigen
Ausfällen ergibt das insgesamt rund Faktor 1,6.

## Entscheidung

- **Rechnung:** Die PFD rechnet weiter nach der Norm: linear, konservativ und passend zu
  PFDavg ≈ λτ/2 aus dem Testat. Es gibt keine dritte, exakte Kurve.
- **Vergleichskurve:** „ohne Prüfung“ bleibt linear. Sie zeigt dasselbe Modell wie der Sägezahn,
  nur ohne Prüfung.
- **Warnung:** Sie steht direkt unter der PFD-Grafik, nur bei λ·τ ≥ 0,1 einer verwendeten
  Komponente, und nennt Zahlen:

  > λ · τ ≥ 0,1: PFD(t), PFDavg und die SIL-Einordnung sind linear genähert (q ≈ λ · t wie in der
  > IEC 61508, höchstens 1) und liegen über dem exakten Wert. Bei t = τ: PFD = 0,00249, exakt
  > (wie F(t)) 0,00154. Die Kurve ohne Prüfung übertreibt bei großem λ · t noch stärker.

  Sie ersetzt die bisherige allgemeine λ·τ-Warnung weiter unten. Sie steht außerhalb des
  einklappbaren Abschnitts und bleibt deshalb sichtbar, wenn der Abschnitt eingeklappt ist.
- **SIL-Linien:** Sie heißen „SIL 1“ bis „SIL 4“. Jede Linie ist die Schwelle, die PFDavg für
  diese Stufe unterschreiten muss. Linie und Beschriftung haben den Tooltip „Unter dieser Linie:
  SIL k (PFDavg < 10⁻ᵏ)“. Bei 10⁻⁵ wird keine Linie mehr gezeichnet, denn das ist nur das untere
  Ende des SIL-4-Bands.

## Prüfung

`src/fehlerbaum/pfdLinearization.test.tsx` enthält 4 Tests. Das Projekt aus dem Anlass ist im Test
nachgebaut.

- **Werte:** PFD(τ) = 0,0024938 und der exakte Wert 0,0015405 stimmen mit der Formel überein. Sie
  sind dieselben Werte wie in der PFD-Kurve bzw. in F(t) bei t = τ.
- **Warnung:** Text mit Zahlen. Sie steht direkt nach dem PFD-Abschnitt, ist auch bei
  eingeklapptem Abschnitt sichtbar und erscheint nur einmal.
- **Keine Warnung** bei λ·τ < 0,1.
- **SIL-Linien:** „SIL k“ mit Tooltip, kein „Grenze …“ mehr.

Weitere Prüfungen:

- **Gegenprobe:** Gegen master schlagen 3 der 4 fehl. Der Fall ohne Warnung galt schon vorher.
- **Chromium:** Mit dem Projekt aus dem Anlass gemessen, keine überlappenden Beschriftungen.
- **Gesamt:** 598 Tests bestanden, Build und Oxlint ohne Befund.

## Nachtrag: Codex-Review zu PR #144

1. **[P2] Warnung fehlte genau an der Schwelle:** 3,2·10⁻⁵ · 3125 ist dezimal genau 0,1, in
   Gleitkomma aber 0,09999999999999999. Der Vergleich λ·τ ≥ 0,1 hat jetzt eine relative Toleranz
   von 10⁻⁹. Damit gilt die Schwelle so, wie man sie von Hand nachrechnet.
   - Test: genau auf der Schwelle mit Warnung, knapp darunter ohne (3124 h, 0,0999999).
2. **[P3] Der Tooltip der SIL-Linie war unerreichbar:** Die Trefferfläche des Fadenkreuzes liegt über
   den Bezugslinien und fängt die Maus ab. Jetzt nennt der Fadenkreuz-Tooltip zusätzlich die Linie,
   die die Maus berührt (bis 5 Einheiten Abstand), etwa „Unter dieser Linie: SIL 3
   (PFDavg < 10⁻³)“. Das Fadenkreuz bleibt dabei erhalten.
   - Test: Mauszeiger auf der Linie mit Hinweis, 30 Einheiten daneben ohne.
   - Chromium: Mit dem Projekt aus dem Anlass gemessen. Auf der SIL-3-Linie und 3 px daneben
     erscheint der Hinweis, 25 px daneben nur noch t, PFD und „ohne Prüfung“.

Gegenprobe: Mit der alten Rechnung und dem alten Diagramm schlagen beide neuen Tests fehl.

Gesamt: 600 Tests bestanden, Build und Oxlint ohne Befund.
