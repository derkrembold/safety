# Zuverlässigkeitsdiagramm-Editor an Projektmodell und Datei-Import/Export (Issue #53)

Agent: Claude Code.

## Befund: bereits erledigt, nur ungetestet

Anders als bei den meisten Tickets dieser Phase brauchte #53 keine neue
Implementierung. `src/core/project.ts`, `src/core/serialization.ts` und
`src/project/io.ts` sind durchweg reiter-generisch:

- `serializeProject`/`parseProject` iterieren über `TAB_IDS` generisch (keine
  Fallunterscheidung nach Reiter oder `node.kind`); `fromPort`/`toPort` werden als
  optionale Felder mitgeführt, wenn vorhanden, sonst weggelassen — die
  RBD-Flussrichtungs-Kanten (`from`/`to`, Start → Ende) laufen also exakt durch dieselbe
  Serialisierung wie Fehlerbaum-Kanten, ohne jede Sonderbehandlung.
- `ZuverlaessigkeitsdiagrammTab` speichert Blöcke/Verbindungen bereits seit #3/#59 über
  `setDiagram(project, 'zuverlaessigkeitsdiagramm', ...)` und `onChange` direkt im
  gemeinsamen `Project`-Objekt; Komponentenidentität läuft bereits seit #55/#57 über
  `patchProjectComponent`/`saveComponentAcrossTabs`, reiterübergreifend geteilt.
- `project/io.ts`s `exportProjectToFile`/`importProjectFromFile` rufen direkt
  `serializeProject`/`parseProject` auf — ebenfalls ohne jede Reiter-Fallunterscheidung.

Keines dieser drei Module musste für dieses Ticket geändert werden. Was tatsächlich
fehlte: ein Test, der das end-to-end über den echten Datei-Export/-Import-Pfad
tatsächlich durchspielt — bisher gab es dafür nur Tests auf Ebene des `Project`-Objekts
selbst (`setDiagram(...)` direkt) oder über `importText()` (nur die Import-Hälfte), nie
einen echten Export-dann-Reimport-Durchlauf mit RBD-Inhalt.

## Neue Tests statt neuem Code

`src/App.integration.test.tsx`, neuer Abschnitt:

- **Blöcke/Verbindungen, Kantenrichtung, Roundtrip:** zwei Blöcke über die echte
  Oberfläche anlegen und verbinden, über den echten „Projekt exportieren"-Button
  exportieren, `edge.from`/`edge.to` explizit gegen die beiden Blöcke prüfen (Start →
  Ende, nicht umgekehrt — die Grundannahme aus #53s eigener Notiz, hier zum ersten Mal
  tatsächlich am echten Editor nachgewiesen statt nur am #57-Adapter), dann in einem
  frischen `<App />`-Render reimportieren und die Verbindung wiederfinden.
- **Geteilte Komponentenidentität reiterübergreifend durch Export/Reimport:** ein
  Projekt mit einer Komponente, die sowohl im Fehlerbaum (zweimal, `sharedSensorProject`)
  als auch im Zuverlässigkeitsdiagramm vorkommt, importieren, exportieren und
  bestätigen, dass die Registry weiterhin nur drei Identitäten enthält (keine vierte,
  unabhängige Kopie durch den RBD-Bezug) — und dass eine Ratenänderung aus dem RBD-Reiter
  nach einem echten Reimport weiterhin im Fehlerbaum-Reiter sichtbar ist.

## Verifikation am 17. Dezember 2026

317 Tests in 30 Dateien bestanden (2 neu). Per gezielter Fehlereinspritzung bestätigt,
nicht nur per Revert-Probe: mit testweise vertauschtem `from`/`to` im RBD-Editor
(`connect()` in `Zuverlaessigkeitsdiagramm.tsx`) schlägt der Kantenrichtungs-Test korrekt
fehl (`from`/`to` exakt vertauscht in der Fehlermeldung sichtbar); nach Rückgängigmachen
wieder grün. `npm run build` (inklusive `tsc -b`), TypeScript-Typecheck und Oxlint
erfolgreich — ein erster Entwurf bestand unter Vitest, scheiterte aber an `tsc -b`
(ungenutzte `container`-Destrukturierung; wieder die seit #71/#57 bekannte Lektion).

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar.
