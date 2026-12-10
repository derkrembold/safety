# Ergebnisbereich für Zuverlässigkeitsdiagramm: R(t), Verfügbarkeit, PFDavg/SIL (Issue #57)

Agent: Claude Code.

Das Zuverlässigkeitsdiagramm zeigt jetzt, genau wie der Fehlerbaum (#23), unter dem
Elementfeld einen Ergebnisbereich mit Zuverlässigkeit R(t)/Ausfallwahrscheinlichkeit
F(t), stationärer Verfügbarkeit A/Nichtverfügbarkeit U, System-PFDavg mit SIL-Einordnung
und Minimal Cut Sets — Teilaufgaben a–c aus `requirements/Zuverlaessigkeitsdiagramm.md`.

## Die offene technische Klärung: RBD-Kantenrichtung auf die BDD-Engine abbilden

Issue #57 flaggte vorab, dass `buildBddFromDiagram` (Fehlerbaum) nicht wiederverwendbar
ist: Fehlerbaum-Kanten laufen Gatter → Eingang, RBD-Kanten folgen dem Signalfluss
Start → Ende (#53). Neuer Adapter dafür: `src/core/bdd/rbd.ts`,
`buildBddFromRbdDiagram()`.

**Methode:** klassische Zweipol-Netzwerkanalyse über Pfadmengen statt rekursiver
Serie/Parallel-Baumreduktion. Von Issue #57 selbst benannt, Konzept.md und
`src/core/logic/expr.ts`s Vorzeichenkonvention bestätigt:

- Jeder einfache Pfad vom (laut genereller Validierung eindeutigen) Startblock zu einem
  Endblock ohne Ausgang wird aufgezählt.
- Das System *funktioniert*, wenn mindestens ein Pfad vollständig intakt ist. Per
  De-Morgan-Gesetz *fällt* das System aus, wenn für **jeden** Pfad mindestens ein Block
  darauf ausfällt: `ausgefallen = UND über Pfade ( ODER über Blöcke auf dem Pfad )`.
- Das entspricht exakt der dualisierten Konvention aus Konzept.md: Serienstruktur →
  ODER der Ausfälle (ein einzelner Blockausfall legt den Pfad lahm), Parallelstruktur →
  UND der Ausfälle (alle redundanten Pfade müssen ausfallen).
- Arbeitet direkt auf aufgezählten Pfaden statt auf einer rekursiven
  Serie/Parallel-Baumreduktion — deckt dadurch auch Nicht-Baum-DAGs wie
  Bridge-Netzwerke ab, nicht nur einfache verschachtelte Serien/Parallel-Strukturen.
- Mehrere, nie wieder zusammenlaufende Endblöcke werden jeweils als eigene, notwendige
  Teillieferung behandelt (das Ergebnis der Tiefensuche vom Start aus endet ohnehin an
  jedem Block ohne Nachfolger) — in `requirements/Zuverlaessigkeitsdiagramm.md` oder
  Konzept.md nicht weiter spezifiziert, reduziert sich aber auf den gewöhnlichen
  Einzel-Endblock-Fall, sobald das Diagramm tatsächlich zu einem Ende zusammenläuft.

**Warum kein Unreachable-Node-Check nötig ist:** Die bereits bestehende, generische
`validateGraphStructure()` verlangt für jedes nichtleere, zyklenfreie Diagramm genau
einen Wurzelknoten (keine eingehende Kante) — dokumentiert als „the fault tree's TOP,
respectively the block diagram's start". Daraus folgt beweisbar, dass in einem
endlichen, zyklenfreien Graphen mit genau einer Wurzel **jeder** Knoten von dort aus
erreichbar ist (eine Rückwärtssuche über Vorgänger kann nicht zyklisch sein und nicht
unendlich weiterlaufen, muss also an der einen Wurzel enden — umgekehrt gelesen ist das
ein Vorwärtspfad von der Wurzel zum Knoten). Ein erster Entwurf hatte dafür noch eine
separate `unreachableRbdNodes()`-Prüfung; die wurde wieder entfernt, nachdem klar war,
dass sie nach bestandener Validierung nie etwas finden kann (totes Code, siehe
„Keine Fehlerbehandlung für unmögliche Fälle" im eigenen Arbeitsprinzip).

## Wiederverwendung statt Neubau

`src/fehlerbaum/results.ts` (`calculateResults`/`resultsKey`) und
`src/fehlerbaum/ResultsPanel.tsx` wurden um einen optionalen `tab`-Parameter
(`'fehlerbaum' | 'zuverlaessigkeitsdiagramm'`) erweitert, statt eine zweite,
RBD-eigene Ergebnis-Pipeline zu bauen:

- `systemReliability`/`systemAvailability`/`systemPfdAvg`/`bddFailureProbability`/
  `minimalCutSets` sind alle repräsentationsunabhängig (arbeiten nur auf dem fertigen
  `Bdd`) und damit unverändert für RBD nutzbar — nur der Bdd-Bauschritt unterscheidet
  sich (`diagramAdapter(tab)`).
- Die Sonden-Schleife (#45, Zwischenwert-Sonde) bleibt unverändert im selben Code: RBD-
  Knoten haben nie den `kind` `probe`/`sonde`, daher liefert sie für den RBD-Reiter
  automatisch ein leeres `probes`-Objekt, ohne eigene Fallunterscheidung.
- `App.tsx`/`Fehlerbaumanalyse.tsx` bleiben unverändert (Default-Parameter `tab =
  'fehlerbaum'` erhält die bestehende Fehlerbaum-Nutzung exakt).
- `ZuverlaessigkeitsdiagrammTab` rendert `<ResultsPanel project={project}
  tab={tab} />` direkt (kein eigener Wrapper wie bei `Fehlerbaumanalyse.tsx`, da es im
  RBD keine Sonden-Momentaufnahme zu teilen gibt).
- Layout: neue `.rbd-canvas-column` (flex-column, analog zu `.ft-canvas-column`) hält
  Zeichenfläche und Ergebnisbereich übereinander, sodass der Ergebnisbereich unter dem
  Elementfeld steht statt daneben — exakt wie Derk es für den Fehlerbaum kennt.
- Textbausteine, die im Code „Fehlerbaum" sagen (Leermeldung, Button-Titel, „TOP tritt
  ohne Komponentenausfall ein.", „Eingangsereignisse"), sind jetzt tab-abhängig
  („Zuverlässigkeitsdiagramm ist leer.", „Das System fällt ohne Komponentenausfall
  aus.", „Komponenten"). Die Debug-Log-Actionnamen wechseln von `fault-tree-*` auf
  `rbd-*` — das ist keine Vorwegnahme von #54 (Debug-Logging für den RBD-Editor selbst),
  sondern nur, dass der ohnehin schon vorhandene, jetzt gemeinsame Berechnen-Button
  sinnvoll benannte Logs schreibt, statt stillschweigend mit Fehlerbaum-Namen zu loggen.

## Verifikation am 10. Dezember 2026

312 Tests in 30 Dateien bestanden:
- `src/core/bdd/rbd.test.ts` (6 neue Tests): Serie, Diamant (Serie→Parallel→Serie) mit
  Kreuzvalidierung gegen eine händisch abgeleitete Mengen-Identität, geteilte Identität
  auf beiden Parallelzweigen (reduziert korrekt auf reine Serie statt unabhängigem
  1oo2), ein unverbundener Einzelblock, sowie Ablehnung von leerem/mehrfach-verwurzeltem/
  zyklischem/unbekanntem Diagramm.
- `src/fehlerbaum/results.test.ts`, neuer Abschnitt (5 neue Tests): dieselbe
  Diamant-/Identitäts-Kreuzvalidierung einmal durch die volle `calculateResults`-Pipeline
  (nicht nur den Bdd-Baustein), eigene Leer-/Ungültig-Meldungen, reiterunabhängige
  `resultsKey`.
- `src/tabs/Zuverlaessigkeitsdiagramm.results.test.tsx` (neu, 4 Tests): echte
  Verdrahtung im Reiter — leeres Diagramm, Berechnung einer über die UI aufgebauten
  Serie, Veraltet-Markierung, RBD-spezifische Textbausteine.

Per Revert-Probe bestätigt: alle fünf #57-spezifischen Tests in `results.test.ts`
schlagen gegen den vorherigen Stand korrekt fehl (der Code griff mangels `tab`-Parameter
weiterhin auf den — meist leeren — Fehlerbaum zu). `npm run build` (inklusive `tsc -b`),
TypeScript-Typecheck und Oxlint erfolgreich. Ein erster Testentwurf bestand zwar unter
Vitest, scheiterte aber an `tsc -b` (`Value['value']` ist `number | undefined`, zwei
Stellen fehlte ein `!`) — wieder die seit #71 bekannte Lektion, nach jeder
Implementierung tatsächlich `npm run build` laufen zu lassen, nicht nur die Testsuite.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar.
