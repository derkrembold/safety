# BDD-Seitenleiste: Reihenfolge und Texte (#134)

Folge von #101. Von Derk am 25.12.2026 bemerkt.

![BDD-Seitenleiste nach dem Reduzieren](bdd-seitenleiste-134.png)

## Reihenfolge

Wie im Zuverlässigkeitsdiagramm und im Fehlerbaum:

1. Elemente
2. Knoten und Komponenteneigenschaften, nur wenn ein Knoten ausgewählt ist
3. Projektparameter
4. Reduktion, BDD-eigen und deshalb zuletzt

Vorher stand die Reduktion zwischen Elementen und Projektparametern.

## Texte

Nach der Regel aus #51 sind dauerhaft sichtbare Erklärtexte jetzt native `title`-Tooltips:

- Die Erklärung der Reduktion („Gleiche Teilbäume zusammenlegen …“) steht am Knopf „Reduzieren“.
- „Dieselbe Komponente kann an mehreren Knoten stehen.“ steht an der Auswahlliste „Komponente“.

Die Ergebnismeldung nach dem Reduzieren ist kürzer:

| Fall | Vorher | Jetzt |
|---|---|---|
| Zusammenlegen und Entfernen | Reduziert: 2 Knoten zusammengelegt, 1 überflüssiger Knoten entfernt. Jetzt 3 statt 6 Knoten. | 6 → 3 Knoten: 2 zusammengelegt, 1 entfernt. |
| Umordnen | Reduziert. Jetzt 2 statt 5 Knoten. Die Komponenten stehen jetzt auf allen Pfaden in derselben Reihenfolge: A, B. | 5 → 2 Knoten. Neu geordnet: A, B. |

Rückgängig und das übrige Verhalten sind unverändert.

## Tests

- `src/sync/bddReduce.integration.test.tsx`: neuer Test für die Reihenfolge der Abschnitte und für
  die Tooltips. Prüft außerdem, dass beide Erklärtexte nicht mehr sichtbar sind.
- Die Meldungstexte sind in `bddReduce.test.ts` und im Oberflächentest angepasst.

Gegen den alten Stand schlagen 4 Tests fehl. 557 Tests in 55 Dateien bestanden, Build und Oxlint
ohne Fehler.
