# Blockrand und Verbindungslinien im Zuverlässigkeitsdiagramm an den Fehlerbaum angepasst (Issue #69)

Agent: Claude Code.

Block und Verbindungslinien im Zuverlässigkeitsdiagramm-Editor hatten eine andere
Grundfarbe als ihre Entsprechungen im Fehlerbaum: der Blockrahmen nutzte `var(--border)`
(ein dunkles Blaugrau), die Verbindungslinien `var(--accent)` (blau), während der
Fehlerbaum für sein Element-Glyph (`.glyph`) und seine Verbindung (`.ft-connection`)
jeweils `var(--text-h)` nutzt — ein helles, fast weißes Grau-Blau, das Derk als
„weißer Rand“ bzw. „weiße Verbindung“ wahrnimmt.

## Geänderte Stellen

- `.rbd-line` (`src/tabs/Zuverlaessigkeitsdiagramm.css`): `stroke` von `var(--accent)`
  auf `var(--text-h)` umgestellt, analog zu `.ft-connection`.
- `.rbd .rbd-block`: neue `border-color: var(--text-h)`, die die generische
  `.rbd button`-Regel (`border: 1px solid var(--border)`) für den Block gezielt
  überschreibt, analog zu `.glyph { stroke: var(--text-h) }`.

## Bewusst unverändert

Die Umsetzung in Issue #69 schlug vor, die Rahmenfarbe pauschal für `.rbd button` (also
auch Palette- und Löschen-Schaltfläche) umzustellen. Das hätte aber tatsächlich eine neue
Inkonsistenz eingeführt: Die Fehlerbaum-Seitenleiste (`.ft-sidebar-item`) nutzt für ihre
eigenen Schaltflächen weiterhin `var(--border)`, exakt wie die RBD-Palette es schon tut.
Nur das Element selbst (Glyph im Fehlerbaum, Block im RBD) und die Verbindung nutzen dort
`var(--text-h)`. Die Änderung ist deshalb auf `.rbd-block` und `.rbd-line` begrenzt, um
wirklich dasselbe Bild wie im Fehlerbaum zu ergeben, statt nur dessen Ticket-Formulierung
wörtlich zu übernehmen.

Anschlüsse (`.rbd-port`) und die Akzent-Hervorhebung für Auswahl/Kandidaten
(`var(--accent-strong)`) bleiben unverändert — das war nicht Gegenstand dieses Tickets.

## Kein automatisierter Test für die Farbwerte

Ein erster Versuch prüfte den CSS-Quelltext direkt per `node:fs`/`node:path`/`node:url`
(da jsdom importierte Stylesheets ohnehin nicht anwendet — `getComputedStyle` liefert
selbst für die seit langem bestehende 1px-Border nur den CSS-Initialwert, per Probe
bestätigt). Codex fand im Review zu PR #71 zu Recht, dass `src/tabs/*.test.ts` von
`tsconfig.app.json` erfasst wird, das nur `vite/client`-Typen zulässt — die Node-Imports
ließen `npm run build` (`tsc -b`) fehlschlagen und hätten das GitHub-Pages-Deployment
blockiert, obwohl Vitest selbst (reiner esbuild-Transform, kein Typecheck) das nicht
bemerkte.

Der naheliegende Ausweg, den CSS-Quelltext stattdessen per `?raw`-Import zu laden, scheitert
in diesem Projekt an einer anderen Stelle: Vites eigenes CSS-Plugin fängt `.css`-Importe
noch vor dem generischen Raw-Asset-Plugin ab und liefert in der Vitest/SSR-Umgebung einen
leeren String zurück, verifiziert per Probe (`import css from './Zuverlaessigkeitsdiagramm.css?raw'`
ergab `typeof === 'string'`, aber Länge 0; ein `?raw`-Import einer `.txt`-Datei im selben
Verzeichnis funktionierte dagegen einwandfrei). Eine Lösung dafür hätte entweder
`tsconfig.app.json` um Node-Typen erweitert (betrifft das ganze Browser-Projekt, nicht nur
diesen Test) oder `vite.config.ts`s Test-Setup verändert (`test.css: true`, wirkt sich auf
alle Tests aus) — beides eine größere, über dieses Ticket hinausgehende Änderung.

Der Test wurde deshalb wieder entfernt, statt eine der beiden invasiveren Optionen ungefragt
umzusetzen. Wie schon bei #42 (ebenfalls eine reine Layout-/Darstellungsfrage) bleibt die
Verifikation der tatsächlichen Farbwerte Codex' Review im echten Chromium vorbehalten.

## Verifikation am 5. Dezember 2026

282 Tests in 28 Dateien bestanden (unverändert gegenüber vor diesem Ticket). `npm run
build` (inklusive `tsc -b`) läuft erfolgreich durch; die resultierende `dist/assets/*.css`
wurde geprüft und enthält `.rbd-line{stroke:var(--text-h);...}` und
`.rbd-block{...border-color:var(--text-h);...}` wie erwartet. TypeScript-Typecheck und
Oxlint erfolgreich.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar. Codex hatte
im Erstreview bereits im echten Chromium bestätigt, dass nicht ausgewählter Block und
Verbindung `rgb(192,202,245)` zeigen (wie das Fehlerbaum-Glyph im Grundzustand) und die
Auswahl weiterhin `rgb(235,146,123)` — das betraf denselben Code, nur noch mit dem jetzt
entfernten, defekten Test daneben.
