# Projektparameter (t, τ) auch im Zuverlässigkeitsdiagramm (Issue #72)

Agent: Claude Code.

Die Seitenleiste im Zuverlässigkeitsdiagramm-Reiter zeigt jetzt auch das
`ProjectParameterPanel` (Missionsdauer t, Prüfintervall τ) — wiederverwendet aus
`src/fehlerbaum/ParameterPanels.tsx`, wie schon `ComponentParameters` in #55, statt eine
zweite, separat gepflegte Eingabe-UI für dasselbe Konzept zu bauen. Reihenfolge in der
Seitenleiste entspricht dem Fehlerbaum: Palette → Komponentenparameter (falls ein Block
ausgewählt ist) → Projektparameter (immer sichtbar, projektweit).

## Umsetzung

- `ZuverlaessigkeitsdiagrammTab` nimmt jetzt ein optionales `onParametersSave`-Prop,
  analog zu `onComponentSave`/`onParametersSave` bei `FehlerbaumanalyseTab`.
- `App.tsx` übergibt dafür dieselbe, bereits bestehende `saveParameters()`-Funktion, die
  auch der Fehlerbaum-Reiter nutzt — ein gemeinsamer Wert (`project.parameters`), keine
  zweite Kopie. Eine Änderung in einem Reiter ist dadurch sofort auch im anderen
  sichtbar, ohne zusätzlichen Code: beide Reiter lesen `project.parameters` direkt aus
  demselben `Project`-Objekt.

## Testanpassung

Da jetzt sowohl `ComponentParameters` als auch `ProjectParameterPanel` gleichzeitig in
der RBD-Seitenleiste stehen können (sobald ein Block ausgewählt ist), gibt es zwei
"Übernehmen"-Buttons gleichzeitig. Fünf bestehende Tests, die bisher
`screen.getByRole('button', { name: 'Übernehmen' })` ungescoped nutzten, wurden auf
`within(screen.getByRole('form', { name: 'Komponenteneigenschaften' }))` umgestellt —
derselbe Ansatz, den `App.integration.test.tsx` für den Fehlerbaum bereits nutzt.

## Verifikation am 10. Dezember 2026

297 Tests in 28 Dateien bestanden (3 neu für #72: Anzeige/Bearbeiten von t/τ im
RBD-Reiter, Validierungsfehler wie in #25, sofortige reiterübergreifende Sichtbarkeit in
beide Richtungen). Per Revert-Probe bestätigt: alle drei neuen Tests schlagen gegen den
vorherigen Stand korrekt fehl. `npm run build`, TypeScript-Typecheck und Oxlint
erfolgreich.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar.
