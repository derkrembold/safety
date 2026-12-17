# Debug-Logging für den Zuverlässigkeitsdiagramm-Editor (Issue #54)

Agent: Claude Code.

Fachliche Aktionen im Zuverlässigkeitsdiagramm-Editor werden jetzt über `appLogger`
protokolliert, analog zu #16/#30 im Fehlerbaum. Die Berechnung selbst
(`rbd-calculation-requested`/`rbd-calculated`/`rbd-calculation-partial`/
`rbd-calculation-failed`) läuft dabei schon seit #57 mit, als Nebeneffekt der
`ResultsPanel`-Wiederverwendung — dieses Ticket ergänzt die eigentlichen
Editier-Aktionen, die bislang fehlten.

## Protokollierte Aktionen

| Aktion | Wann | `details` |
|---|---|---|
| `rbd-block-created` | Block aus Palette angelegt | `{ kind, position }` |
| `rbd-connected` | Verbindung hergestellt | `{ from, to }` |
| `rbd-block-moved` | Block verschoben, **beim Loslassen**, nur wenn sich die Position geändert hat | `{ position }` (Endposition) |
| `rbd-disconnected` | Verbindung gelöscht | `{ from, to }` |
| `rbd-block-deleted` | Block gelöscht | keine — Identitäten sagen bereits alles |

Jeder Eintrag enthält zusätzlich `nodeIds` (betroffene Knoten-IDs) und `componentIds`
(die zugehörigen Komponentenidentitäten aus der Registry), wie im bestehenden Format
aus #30/#37.

## Design-Entscheidungen, am Fehlerbaum gespiegelt

- **Kein Logging pro Zeigerbewegung.** `startMove()` ruft `save()` weiterhin bei jedem
  `pointermove` auf (damit der Block sichtbar folgt, #68), aber `rbd-block-moved` wird
  erst beim Abschluss des Zugs protokolliert — einmal, mit der Endposition, und nur wenn
  sie sich von der Startposition unterscheidet. Exakt das Muster, das
  `startMove`/`startMoveComment` im Fehlerbaum für dieselbe Unterscheidung
  (fachliche Aktion vs. rohes Eingabeereignis) schon nutzen.
- **Abgelehnte Aktionen werden nicht geloggt**, weil `logRbd()` erst *nach* der
  erfolgreichen Mutation aufgerufen wird: ein abgelehnter `connect()` (Duplikat, Zyklus)
  kehrt vorher zurück.
- **Löschen eines Blocks** protokolliert zusätzlich die jeweils andere Seite jeder
  mitgelöschten Verbindung (`[node.id, ...severed]`), analog zu
  `fault-tree-element-deleted`s `ids`-Berechnung — ein aus dem Log rekonstruierter
  Regressionstest (#30) muss sonst erraten, was mit gelöscht wurde.
- **Keine eigene Fehlerbehandlung.** Anders als der Fehlerbaum (`tree.connect()`/
  `tree.create()` können laut Modellinvariante werfen) haben `create()`/`connect()`/
  `erase()`/`startMove()` im Zuverlässigkeitsdiagramm keinen natürlichen Fehlerpfad —
  Ablehnungen laufen über `setMessage(...)`, nicht über eine Exception. Ein
  `try`/`catch` nur für einen Fall zu bauen, der nicht eintreten kann, widerspräche dem
  eigenen Arbeitsprinzip gegen Fehlerbehandlung für unmögliche Fälle.

## Codex-Funde: Bewegungsprotokoll und Projektstand müssen übereinstimmen (PR #80)

Die erste Fassung berechnete die protokollierte Endposition beim Loslassen frisch aus
der dortigen Zeigerposition (`positionAt(end.clientX, end.clientY)`), statt die beim
letzten `pointermove` tatsächlich gespeicherte Position zu verwenden. Codex fand dabei
zwei reale, im echten Chromium reproduzierte Abweichungen zwischen Log und Modell:

- **[P2] Falsche Koordinaten nach Scrollen ohne weitere Zeigerbewegung.** Block von
  (32,32) auf (72,32) gezogen, dann bei weiter gedrückter Taste die Zeichenfläche um
  250 px gescrollt und ohne erneute Mausbewegung losgelassen: Modell/DOM blieben bei
  (72,32) (seit dem letzten `pointermove` unverändert), das Protokoll meldete dagegen
  (322,32) — die bei `getBoundingClientRect()` inzwischen verschobene Rechteckposition,
  neu berechnet an einer Zeigerposition, die sich gar nicht mehr bewegt hatte.
- **[P2] Fehlende Protokollierung einer tatsächlich beibehaltenen Bewegung bei Abbruch.**
  Block von (72,32) auf (102,32) gezogen, dann `pointercancel` ausgelöst: Modell/DOM
  blieben bei (102,32) (`save()` hatte das während der echten Bewegung schon dauerhaft
  gespeichert), aber weder der Abbruch- noch ein sonstiger Pfad protokollierte das.
  Dasselbe gilt für einen Reiterwechsel mitten im Zug: `track()`s eigene, zurückgegebene
  Stop-Funktion ruft bei direktem Aufruf bewusst weder `onEnd` noch `onCancel` auf
  (geteilter Vertrag mit dem Fehlerbaum übers Verbinden, #61), wodurch auch der
  Unmount-Aufräumpfad die Protokollierung bisher umging.

Fix: eine lokale `lastPosition`-Variable hält die beim letzten echten `pointermove`
gespeicherte Position fest; dieselbe `finish()`-Funktion wertet sie sowohl bei
regulärem Loslassen als auch bei `pointercancel` aus. Für den externen Stopp
(Reiterwechsel, `erase()` vor dem Löschen) hält `cancelTracking.current` jetzt einen
tab-lokalen Wrapper um `track()`s Stop-Funktion, der `finish()` zusätzlich manuell
aufruft — ohne den gemeinsamen `track()`-Vertrag selbst zu ändern, der weiterhin exakt
zwischen Fehlerbaum und RBD geteilt wird.

## Verifikation am 17. Dezember 2026

323 Tests in 31 Dateien bestanden (6 neu in
`src/tabs/Zuverlaessigkeitsdiagramm.logging.test.tsx`, nach demselben Muster wie
`src/fehlerbaum/logging.integration.test.tsx`): vollständige Aktionsfolge mit allen
`details` über einen echten Debug-Log-Export, keine Protokollierung während
kontinuierlicher Zeigerbewegung, keine Protokollierung abgelehnter Aktionen oder
tatsächlicher No-op-Bewegungen (kein `pointermove` vor dem Loslassen), keine
Protokollierung bei ausgeschaltetem Debug-Modus, reiterinterne geteilte
Komponentenidentität (drei Blöcke, eine Identität) bleibt in `nodeIds` unterscheidbar
während `componentIds` korrekt dieselbe Identität zeigt, sowie die beiden oben
beschriebenen Codex-Regressionstests (Scrollen ohne weitere Bewegung, Abbruch/
Reiterwechsel mit beibehaltener Bewegung) — Letzterer prüft sowohl das sichtbare
DOM/Modell als auch das Protokoll auf Übereinstimmung. Per Revert-Probe bestätigt: alle
vier stärksten neuen Tests (volle Aktionsfolge, geteilte Identität, beide
Codex-Regressionstests) schlagen gegen den jeweils vorherigen Stand korrekt fehl, mit
exakt den von Codex gemeldeten falschen Werten (322 statt 72; gar kein Eintrag statt
der beibehaltenen Bewegung). `npm run build` (inklusive `tsc -b`), TypeScript-Typecheck
und Oxlint erfolgreich.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar.
