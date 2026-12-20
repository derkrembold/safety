# Auswahlrahmen im Zuverlässigkeitsdiagramm wie im Fehlerbaum (Issue #82)

Agent: Claude Code.

## Problem

Ein ausgewähltes Gatter oder ein ausgewählter Eingang im Fehlerbaum bekommt einen
deutlich sichtbaren Rahmen. Ein ausgewählter Block im Zuverlässigkeitsdiagramm war dagegen
kaum von einem nicht ausgewählten zu unterscheiden.

## Ursache

Farbe und Stärke wichen beide ab:

| | Fehlerbaum | Zuverlässigkeitsdiagramm (vorher) |
|---|---|---|
| Element/Block | `stroke: var(--accent); stroke-width: 3` | nur `border-color: var(--accent-strong)`, 1px |
| Verbindung | `stroke: var(--accent); stroke-width: 3` | nur `stroke: var(--accent-strong)`, 2px |

`--accent` ist blau (`#7aa2f7`), `--accent-strong` orange (`#eb927b`). Der Fehlerbaum
zeigt die Auswahl also als dicken blauen Rahmen, das Zuverlässigkeitsdiagramm nur als
dünnen orangen Rand.

## Lösung

- **Block:** `.rbd .rbd-block[aria-pressed=true] { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }`
  Das ergibt zusammen einen 3px breiten blauen Rahmen. `box-shadow` statt
  `border-width: 3px`, damit sich beim Auswählen weder die Beschriftung noch die
  Anschlüsse verschieben (`box-shadow` beansprucht keinen Platz im Layout). Die Regel ist
  spezifischer als die bisherige `.rbd button[aria-pressed=true]`. Die Anschlüsse
  (`.rbd-port`) sind nicht betroffen, für sie gilt weiterhin die Regel aus #66.
- **Verbindung:** ausgewählt oder fokussiert jetzt `stroke: var(--accent); stroke-width: 3`,
  wie `.ft-connection.selected`.

## Kein automatisierter Test

Aus demselben Grund wie bei #69 (siehe `docs/rbd-look.md`): jsdom wendet importierte
Stylesheets nicht an, und ein Test über den CSS-Quelltext scheitert in diesem Projekt
entweder an `tsc -b` (Node-Imports) oder an Vites CSS-Plugin (`?raw` liefert einen leeren
String). Die tatsächliche Darstellung prüft Codex im echten Chromium.

## Verifikation am 20. Dezember 2026

330 Tests in 32 Dateien bestanden (unverändert). `npm run build` (inklusive `tsc -b`) und
Oxlint erfolgreich. Die gebaute `dist/assets/*.css` enthält beide neuen Regeln:
`.rbd .rbd-block[aria-pressed=true]{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent)}`
und `.rbd-lines g[aria-pressed=true] .rbd-line,.rbd-lines g:focus .rbd-line{stroke:var(--accent);stroke-width:3px}`.

Kein manueller Browsertest, weil in dieser Session kein Browser-Werkzeug verfügbar ist.
