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

**Methode (nach Codex' Review zu PR #78 überarbeitet):** für jeden Block `n` wird
`failed(n)` berechnet — „das System ist ausgefallen, gerechnet nur von `n` bis zum
Ende":

```
failed(Ende)  =  n selbst ausgefallen
failed(n)     =  n selbst ausgefallen  ODER  ( UND über n's Nachfolger s von failed(s) )
```

Ein einzelner Nachfolger ORt also seinen eigenen Ausfall in die Kette (Serie: einer
reicht), mehrere Nachfolger ANDen ihre Ausfälle zusammen (Parallel: jede Alternative muss
ausfallen). Das Gesamtergebnis ist `failed(Start)`. Für den Diamanten
`a -> {b, c} -> d` händisch nachgerechnet ergibt das exakt `failed(a) = a ODER d ODER
(b UND c)` — dieselbe dualisierte Konvention aus Konzept.md/`src/core/logic/expr.ts`
(Serienstruktur → ODER, Parallelstruktur → UND der Ausfälle), die auch eine erste,
inzwischen verworfene Fassung (Pfadmengen-Aufzählung, s. u.) für diese eine Topologie
schon richtig berechnet hatte.

Jeder Knoten wird höchstens einmal berechnet und das Ergebnis gemerkt: ein Zusammenlauf
(mehrere Vorgänger teilen sich einen Nachfolger, wie auf der rechten Seite eines
Diamanten) **verwendet** den bereits berechneten Ausdruck dieses Nachfolgers erneut,
statt ihn pro Pfad neu aufzubauen.

### Verworfen: vollständige Pfadaufzählung (Codex-Fund PR #78, [P2])

Die erste Fassung zählte stattdessen jeden einfachen Start-Ende-Pfad explizit auf und
verband sie mit einem großen UND-der-ODER. Codex maß im echten Browser: bei *k*
hintereinandergeschalteten Diamanten (nur `3k+1` Blöcke) entstehen `2^k` Pfade — 12
Diamanten/37 Blöcke/4096 Pfade ca. 49 ms, 16/49/65536 ca. 658 ms, mit Vervierfachung je
zwei weiterer Diamanten. Das BDD-eigene Knotenlimit (`options.maxNodes`) half nicht, da
die Explosion schon *vor* `buildBdd()` beim Aufbau des Ausdrucks selbst passierte. Die
neue, oben beschriebene Pro-Knoten-Methode ist dagegen linear in der Diagrammgröße (ein
Regressionstest mit 25 verketteten Diamanten/76 Blöcken/`2^25` hypothetischen Pfaden
läuft in Millisekunden, siehe `rbd.test.ts`).

### Verworfen: mehrere Endblöcke als „je eigene Teillieferung" (Codex-Fund PR #78, [P1])

Dieselbe erste Fassung behauptete außerdem, mehrere nie wieder zusammenlaufende
Endblöcke würden automatisch als „jeder einzeln notwendig" (UND) behandelt. Codex wies
nach, dass das nicht einmal stimmte: Für `a -> b` und `a -> c` ohne Zusammenführung
berechnete der Code tatsächlich `a ODER (b UND c)` — „irgendein Ende erreichbar", nicht
„beide Enden erreichbar" (mit q(a)=0,1, q(b)=0,2, q(c)=0,3 lieferte der Adapter F=0,154
statt der für „beide notwendig" erwarteten 0,496). Da weder Konzept.md noch
`requirements/Zuverlaessigkeitsdiagramm.md` eine Mehr-Endpunkt-Semantik festlegen, war
das eine erfundene, zudem falsch umgesetzte Annahme für ein eigentlich unvollständiges
Modell. Richtig: ein solches Diagramm **ablehnen**, genau wie der bereits bestehende
generische „genau eine Wurzel"-Check es für den Start tut, nur spiegelbildlich für das
Ende (`ends.length !== 1` → `BddError`).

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

315 Tests in 30 Dateien bestanden:
- `src/core/bdd/rbd.test.ts` (8 Tests, 2 davon aus dem Codex-Review zu PR #78): Serie,
  Diamant (Serie→Parallel→Serie) mit Kreuzvalidierung gegen eine händisch abgeleitete
  Mengen-Identität, geteilte Identität auf beiden Parallelzweigen (reduziert korrekt auf
  reine Serie statt unabhängigem 1oo2), ein unverbundener Einzelblock, Ablehnung von
  leerem/mehrfach-verwurzeltem/zyklischem/unbekanntem Diagramm, **Ablehnung mehrerer
  Endblöcke**, und **25 verkettete Diamanten (76 Blöcke) bleiben schnell und korrekt**
  (gegen den vorherigen Stand mit nur 18 Diamanten auf ca. 4 s reduziert probiert — bei
  25 wäre das in der Größenordnung von Minuten gelegen).
- `src/fehlerbaum/results.test.ts`, neuer Abschnitt (6 Tests, 1 davon aus dem
  Codex-Review): dieselbe Diamant-/Identitäts-Kreuzvalidierung einmal durch die volle
  `calculateResults`-Pipeline, eigene Leer-/Ungültig-Meldungen, **Ablehnung eines offenen
  Zweigs (zwei Enden) über die volle Pipeline**, reiterunabhängige `resultsKey`.
- `src/tabs/Zuverlaessigkeitsdiagramm.results.test.tsx` (4 Tests): echte Verdrahtung im
  Reiter — leeres Diagramm, Berechnung einer über die UI aufgebauten Serie,
  Veraltet-Markierung, RBD-spezifische Textbausteine.

Per Revert-Probe bestätigt: alle fünf ursprünglichen #57-Tests in `results.test.ts`
schlagen gegen den Stand vor dieser Datei korrekt fehl (der Code griff mangels
`tab`-Parameter weiterhin auf den — meist leeren — Fehlerbaum zu); die beiden neuen
Codex-Regressionstests schlagen jeweils gegen den Stand vor dem jeweiligen Fix korrekt
fehl (mehrere Enden wurden akzeptiert; 18 verkettete Diamanten brauchten ca. 4 Sekunden
statt Millisekunden). `npm run build` (inklusive `tsc -b`), TypeScript-Typecheck und
Oxlint erfolgreich. Ein erster Testentwurf bestand zwar unter Vitest, scheiterte aber an
`tsc -b` (`Value['value']` ist `number | undefined`, zwei Stellen fehlte ein `!`) —
wieder die seit #71 bekannte Lektion, nach jeder Implementierung tatsächlich `npm run
build` laufen zu lassen, nicht nur die Testsuite.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar.
