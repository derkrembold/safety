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

Das Speichern geht über `patchProjectComponent()` direkt in die projektweite Registry
(`src/core/project.ts`), genau wie `saveComponent()` in `App.tsx` für den Fehlerbaum.
Änderungen sind dadurch sofort auch im Fehlerbaum-Reiter sichtbar, wenn eine Komponente
dort ebenfalls vorkommt (geteilte Identität, Konzept.md: „Raten nur in der Registry").

Anders als im Fehlerbaum setzen RBD-Blöcke nie ein eigenes `node.label`: `name()` fällt
für einen Block immer auf den Komponentennamen zurück. Eine Umbenennung über das Panel
ist daher ohne zusätzlichen Sync-Code sichtbar — die im Fehlerbaum nötige
Label-Abgleich-Logik (`saveComponent()` in `App.tsx`, Zeilen 44–51) entfällt hier.

Das Panel erscheint nur für einen ausgewählten Block, nicht für eine ausgewählte
Verbindung — dieselbe Einschränkung wie im Fehlerbaum (dort nur für `Standardeingang`).

## Verifikation am 5. Dezember 2026

289 Tests in 28 Dateien bestanden, davon 9 im Zuverlässigkeitsdiagramm-Reiter (4 neu für
#55: Anzeige/Bearbeiten von λ/μ mit sichtbarer Identität, Validierungsfehler wie in #25,
kein Panel bei ausgewählter Verbindung, sofortige Sichtbarkeit einer Ratenänderung im
Fehlerbaum-Reiter bei geteilter Identität). Per Revert-Probe bestätigt: alle drei
#55-spezifischen Tests, die auf das neue Panel zugreifen, schlagen gegen den
vorherigen Stand korrekt fehl (fehlendes λ-Feld). TypeScript-Typecheck und Oxlint
erfolgreich.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar.
