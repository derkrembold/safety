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

## Verifikation am 5. Dezember 2026

285 Tests in 29 Dateien bestanden, davon 3 neu in `Zuverlaessigkeitsdiagramm.css.test.ts`.
Da jsdom in diesem Projekt importierte Stylesheets nicht anwendet (`getComputedStyle`
liefert selbst für die seit langem bestehende 1px-Border nur den CSS-Initialwert, per
Probe bestätigt), prüfen die Tests den CSS-Quelltext direkt statt berechneter Stile.
Per Revert-Probe bestätigt: beide Farb-Tests schlagen gegen den vorherigen Stand korrekt
fehl. TypeScript-Typecheck und Oxlint erfolgreich.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar. Eine rein
visuelle Änderung wie diese kann nur durch tatsächliches Rendern verlässlich bestätigt
werden (vgl. #42); das verbleibt wie üblich Codex' Review im echten Chromium vorbehalten.
