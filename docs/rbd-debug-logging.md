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
  erst im `onEnd`-Callback von `track()` protokolliert — einmal, mit der Endposition,
  und nur wenn sie sich von der Startposition unterscheidet. Exakt das Muster, das
  `startMove`/`startMoveComment` im Fehlerbaum für dieselbe Unterscheidung
  (fachliche Aktion vs. rohes Eingabeereignis) schon nutzen.
- **Abgelehnte/abgebrochene Aktionen werden nicht geloggt**, weil `logRbd()` erst
  *nach* der erfolgreichen Mutation aufgerufen wird: ein abgelehnter `connect()`
  (Duplikat, Zyklus) kehrt vorher zurück, ein abgebrochener Zug (`pointercancel`) ruft
  nur die Aufräum-Callbacks auf, nie die Erfolgs-Logik.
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

## Verifikation am 17. Dezember 2026

321 Tests in 31 Dateien bestanden (4 neu in
`src/tabs/Zuverlaessigkeitsdiagramm.logging.test.tsx`, nach demselben Muster wie
`src/fehlerbaum/logging.integration.test.tsx`): vollständige Aktionsfolge mit allen
`details` über einen echten Debug-Log-Export, keine Protokollierung während
kontinuierlicher Zeigerbewegung, keine Protokollierung abgelehnter/abgebrochener/
No-op-Aktionen, keine Protokollierung bei ausgeschaltetem Debug-Modus, sowie
reiterinterne geteilte Komponentenidentität (drei Blöcke, eine Identität) bleibt in
`nodeIds` unterscheidbar, während `componentIds` korrekt dieselbe Identität zeigt. Per
Revert-Probe bestätigt: die beiden stärksten neuen Tests (volle Aktionsfolge,
geteilte Identität) schlagen gegen den vorherigen Stand korrekt fehl (keine Einträge).
`npm run build` (inklusive `tsc -b`), TypeScript-Typecheck und Oxlint erfolgreich.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar.
