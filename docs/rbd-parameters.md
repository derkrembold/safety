# Komponentenparameter (λ, μ) für Zuverlässigkeitsdiagramm-Blöcke (Issue #55)

Agent: Claude Code.

Im Zuverlässigkeitsdiagramm-Editor zeigt die Seitenleiste jetzt für den ausgewählten
Block dieselbe Eigenschaften-Komponente wie im Fehlerbaum: `ComponentParameters` aus
`src/fehlerbaum/ParameterPanels.tsx` wird unverändert wiederverwendet statt eine zweite
Eingabe-UI für dasselbe Konzept zu bauen. Damit sind Komponentenname, Ausfallrate λ
(1/h) und die optionale Reparaturrate μ (1/h) bearbeitbar, mit denselben Einheiten,
derselben Validierung (wissenschaftliche Schreibweise, Komma/Punkt, Ablehnung
mehrdeutiger Tausendertrennzeichen, leeres μ ≠ μ=0) und derselben Identitätsanzeige
(`Identität <code>{component.id}</code>`) wie dort.

Das Speichern geht über die neue, gemeinsame Funktion `saveComponentAcrossTabs()`
(`src/core/project.ts`), die sowohl von `App.tsx` (Fehlerbaum) als auch von diesem Reiter
aufgerufen wird. Sie patcht die projektweite Registry und gleicht zusätzlich die
Fehlerbaum-Standardbeschriftung ab: Ein Fehlerbaum-Knoten, dessen persistiertes
`node.label` noch dem alten Komponentennamen entspricht, bekommt den neuen Namen auch
dort; eine bewusst individuelle Beschriftung bleibt unangetastet. Ursprünglich lag diese
Abgleich-Logik nur in `App.tsx`s eigenem `saveComponent()`; eine erste Fassung dieses
Tickets rief für den RBD-Reiter direkt `patchProjectComponent()` auf und überging diesen
Schritt — Codex fand das im Review zu PR #65 (eine Komponente im RBD umbenennen, die auch
im Fehlerbaum vorkommt, ließ dort die alte Beschriftung stehen, obwohl Name und Raten
schon synchron waren). Beide Aufrufer delegieren jetzt an `saveComponentAcrossTabs()`,
sodass es nur eine einzige Stelle mit dieser Logik gibt.

RBD-Blöcke selbst setzen weiterhin nie ein eigenes `node.label`: `name()` fällt für einen
Block immer auf den Komponentennamen zurück, eine Umbenennung ist dort also ohnehin ohne
Sync sichtbar. Der Abgleich betrifft ausschließlich Knoten im Fehlerbaum-Diagramm, weil
nur dessen Editor (`FaultTree.toProject()`) überhaupt ein persistiertes Standard-Label
schreibt.

Das Panel erscheint nur für einen ausgewählten Block, nicht für eine ausgewählte
Verbindung — dieselbe Einschränkung wie im Fehlerbaum (dort nur für `Standardeingang`).

## Verifikation am 5. Dezember 2026

282 Tests in 28 Dateien bestanden, davon 11 im Zuverlässigkeitsdiagramm-Reiter (6 neu für
#55: Anzeige/Bearbeiten von λ/μ mit sichtbarer Identität, Validierungsfehler wie in #25,
kein Panel bei ausgewählter Verbindung, sofortige Sichtbarkeit einer Ratenänderung im
Fehlerbaum-Reiter bei geteilter Identität, sowie zwei Tests aus dem Codex-Review zu PR
#65: Abgleich der Fehlerbaum-Standardbeschriftung bei einer Umbenennung aus dem RBD-
Reiter, und deren Ausbleiben bei einer bewusst individuellen Fehlerbaum-Beschriftung).
Per Revert-Probe bestätigt: die neuen Tests schlagen gegen den jeweils vorherigen Stand
korrekt fehl. TypeScript-Typecheck und Oxlint erfolgreich.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar.
