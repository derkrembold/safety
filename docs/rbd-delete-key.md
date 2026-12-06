# Entf/Rücktaste löscht die Auswahl im Zuverlässigkeitsdiagramm (Issue #67)

Agent: Claude Code.

Eine ausgewählte Verbindung oder ein ausgewählter Block im Zuverlässigkeitsdiagramm
lässt sich jetzt auch per Entf (Delete) oder Rücktaste (Backspace) löschen, genau wie im
Fehlerbaum. Bisher gab es dafür nur den Button „Auswahl löschen“ in der Seitenleiste.

## Umsetzung

Ein `window`-weiter `keydown`-Listener (analog zu `FehlerbaumEditor.tsx`s eigenem) ruft
bei Entf/Rücktaste dieselbe `erase()`-Funktion auf, die auch der bestehende Button nutzt
— keine zweite, separat gepflegte Löschlogik. Wie im Fehlerbaum wird der Tastendruck
ignoriert, solange der Fokus in einem `input`/`textarea`/`select` oder einem
`contenteditable`-Element liegt, damit normale Textbearbeitung (z. B. im Komponentenname-
oder λ-Feld) unberührt bleibt.

Der Listener liest `erase` über eine Ref, nicht direkt als Effekt-Abhängigkeit: keine der
Hilfsfunktionen in dieser Komponente (`save`, `create`, `connect`, `erase`, ...) ist
memoisiert, `erase` hätte also bei jedem Render eine neue Identität und der Effekt müsste
ab- und wieder anmelden. Die Ref wird in einem eigenen, abhängigkeitslosen Effekt nach
jedem Render aktualisiert (nicht direkt im Render-Körper, das meldet Oxlint sonst als
`react(refs)`-Verstoß), der eigentliche `keydown`-Effekt selbst läuft nur einmal.

Der Listener verschwindet beim Reiterwechsel automatisch mit dem Unmount dieses Tabs
(`App.tsx` rendert Reiterinhalte bedingt, kein `display:none`) — dieselbe Garantie wie
beim Pointer-Tracking aus #61/PR #63.

## Bewusst unverändert

Der Button „Auswahl löschen“ bleibt in diesem Ticket erhalten und funktioniert weiterhin
unverändert über dieselbe `erase()`-Funktion. Sein Wegfall ist Gegenstand von #70, das
explizit auf dieses Ticket aufsetzt.

## Verifikation am 6. Dezember 2026

286 Tests in 28 Dateien bestanden, davon 5 neu: Löschen einer Verbindung per Entf
(Blöcke bleiben erhalten), Löschen eines Blocks per Rücktaste (seine Verbindungen gehen
mit), keine Wirkung ohne Auswahl bei weiterhin funktionierendem Button, und normale
Textbearbeitung im Komponentenname-Feld bleibt von Entf unberührt. Per Revert-Probe
bestätigt: die beiden Löschen-Tests schlagen gegen den vorherigen Stand korrekt fehl.
`npm run build` (inklusive `tsc -b`), TypeScript-Typecheck und Oxlint erfolgreich (ohne
Warnungen, nach Umstellung auf das Ref-Muster).

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar.
