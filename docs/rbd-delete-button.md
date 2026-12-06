# Löschen-Button im Zuverlässigkeitsdiagramm entfernt (Issue #70)

Agent: Claude Code.

Der Sonder-Button „Auswahl löschen“ in der RBD-Seitenleiste entfällt. Seit #67 löscht
Entf/Rücktaste die Auswahl bereits genauso wie im Fehlerbaum, der von Anfang an keinen
solchen Button hatte — der Button war die einzige verbleibende Bedienabweichung.

## Geänderte Stellen

- `src/tabs/Zuverlaessigkeitsdiagramm.tsx`: Button entfernt; der Palette-Hinweistext
  ergänzt um „Mit Entf löschen.“, damit die Aktion weiterhin auffindbar ist.
- `src/shell/ShortcutsOverview.tsx`: neuer Abschnitt „Zuverlässigkeitsdiagramm-Editor“ in
  der Tastenkürzel-Übersicht (Ziehen → Block verschieben, Anschluss ziehen → Verbinden,
  Entf → Löschen), analog zum bestehenden Fehlerbaum-Abschnitt. Das war auch ohne den
  Button schon fällig, da #67 selbst keinen Übersichts-Eintrag ergänzt hatte.
- `erase()` bleibt unverändert die einzige Löschlogik, jetzt nur noch über den
  `keydown`-Listener aus #67 erreichbar.

## Verifikation am 6. Dezember 2026

287 Tests in 28 Dateien bestanden (3 neu: Button fehlt in der Seitenleiste; die
Tastenkürzel-Übersicht zeigt den neuen RBD-Abschnitt; drei bestehende Tests, die bisher
auf den Button klickten, nutzen jetzt `fireEvent.keyDown(window, { key: 'Delete' })` wie
der Rest der Suite seit #67). Per Revert-Probe bestätigt: der Button-Test und der
Tastenkürzel-Test schlagen gegen den jeweils vorherigen Stand korrekt fehl. `npm run
build`, TypeScript-Typecheck und Oxlint erfolgreich.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar.
