# Anschlussmarkierung beim Verbinden im Zuverlässigkeitsdiagramm angeglichen (Issue #66)

Agent: Claude Code.

Beim Ziehen einer Verbindung im Zuverlässigkeitsdiagramm wuchsen bisher sämtliche
gegenüberliegenden Anschlusskreise anderer Blöcke von 16 auf 20 px und wechselten auf
`var(--accent-strong)`; der gerade gezogene Ausgang bekam zusätzlich eine durchgehende
`var(--accent-strong)`-Füllung. Im Fehlerbaum passiert dabei deutlich weniger: ein
Zielkandidat (`.ft-stub.candidate`/`.ft-stub:hover`) wechselt lediglich seine Füllfarbe
auf `var(--accent)` und wächst kaum merklich (Radius 5→7 px bei einem insgesamt kleinen
10-px-Punkt); der aktive (gezogene) Stub selbst bekommt gar keine Sonderbehandlung — nur
die gestrichelte Vorschaulinie zeigt, von wo aus gezogen wird.

## Geänderte Stellen

`src/tabs/Zuverlaessigkeitsdiagramm.css`:
- `.rbd .rbd-port.candidate`: Größenänderung (16→20px) und `--accent-strong` entfernt;
  bleibt bei 16px, wechselt nur die Füllung (`background`) auf `var(--accent)` — analog
  zu `.ft-stub.candidate`s Füllfarben-Wechsel, nur ohne nennenswertes Wachstum.
- Neue Regel `.rbd .rbd-port[aria-pressed=true] { border-color: var(--accent); background: var(--bg-sunken); }`
  ersetzt die bisherige `.rbd .output[aria-pressed=true] { background: var(--accent-strong); }`:
  der aktive (gezogene) Ausgang bekommt jetzt explizit wieder sein Ruhezustand-Erscheinungsbild,
  statt einer Sonderfüllung — passend dazu, dass der Fehlerbaum seinen aktiven Stub ebenfalls
  nicht sondermarkiert.
- Diese neue Regel ist bewusst spezifischer (`.rbd-port[aria-pressed=true]`, zwei Klassen +
  ein Attribut) als die generische `.rbd button[aria-pressed=true] { border-color:
  var(--accent-strong); }`, die eigentlich für die Auswahl von Blöcken/Verbindungen gedacht
  ist, aber über denselben `<button>`-Selektor unbeabsichtigt auch auf den aktiven
  Anschluss durchschlug (da Anschlüsse ebenfalls `<button>`-Elemente sind).

## Bewusst unverändert

Der Ruhezustand der Anschlüsse (`var(--accent)`-Rahmen, 16px, immer sichtbar) bleibt
unverändert — das hatte schon #69 ausdrücklich als nicht in seinem Umfang benannt, und
auch #66 beschreibt die Abweichung ausdrücklich nur für die Markierung *während* des
Verbindens, nicht für den Ruhezustand. Pointer-Mechanik, Vorschaulinie,
Duplikat-/Zyklusprüfung und die Ablehnung gleichartiger Anschlüsse (#61) wurden nicht
angefasst — diese Änderung ist rein auf CSS beschränkt, keine Logikänderung.

## Kein automatisierter Test für die Farb-/Größenwerte

Wie bereits bei #69 dokumentiert: jsdom wendet importierte Stylesheets in diesem Projekt
nicht an, und ein Test über einen `?raw`-Import des CSS-Quelltexts scheitert an Vites
eigenem CSS-Plugin (liefert in Vitest einen leeren String), während ein Test über
`node:fs` `npm run build` zum Scheitern bringt, da `tsconfig.app.json` nur
Browser-Typen zulässt (siehe `docs/rbd-look.md`). Diese Änderung bleibt deshalb ebenfalls
ohne automatisierten Farbwächter; die bestehenden Verbindungs-Tests
(`Zuverlaessigkeitsdiagramm.test.tsx`) laufen unverändert weiter, da an der
JS-Verbindungslogik nichts geändert wurde.

## Verifikation am 6. Dezember 2026

287 Tests in 28 Dateien bestanden (unverändert, da keine JS-Logik geändert wurde).
`npm run build` erfolgreich; die erzeugte `dist/assets/*.css` wurde geprüft und enthält
`.rbd-port[aria-pressed=true]{border-color:var(--accent);background:var(--bg-sunken)}`
und `.rbd-port.candidate{background:var(--accent)}` wie erwartet. TypeScript-Typecheck
und Oxlint erfolgreich.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar. Ein
vergleichender Browsertest beider Reiter (wie in der Akzeptanzkriterien-Liste gefordert)
bleibt wie bei #42/#69 Codex' Review im echten Chromium vorbehalten.
