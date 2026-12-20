# Anfang- und Ende-Element im Zuverlässigkeitsdiagramm (Issue #88)

Agent: Claude Code.

## Warum

Das Zuverlässigkeitsdiagramm kannte nur Blöcke mit Komponente. Eine Parallelschaltung
brauchte deshalb immer einen echten Block davor und dahinter. „A parallel B“ allein ließ
sich nicht zeichnen. Auch die Ableitung aus dem Fehlerbaum (#85) braucht das, sonst ließe
sich etwa `UND(A, B)` nicht darstellen. Gestaltung mit Derk am 20.12.2026 abgestimmt.

## Verhalten

- **Palette:** „Anfang“ steht über „Block“, „Ende“ darunter. Einfügen per Klick (Anfang
  links von allen Elementen, Ende rechts davon) oder per Ziehen auf die Fläche.
- **Darstellung:** wie ein Block, Aufschrift „Anfang“ bzw. „Ende“.
- **Keine Komponente:** Anfang und Ende haben keine Parameter, erscheinen nicht in der
  Registry und zeigen bei Auswahl kein Komponenten-Panel. Sie können nicht ausfallen.
- **Anschlüsse:** Anfang hat nur einen Ausgang, Ende nur einen Eingang. Eine direkte
  Verbindung Anfang → Ende wird abgelehnt.
- **Höchstens einer von jedem:** Der Palette-Eintrag ist ausgegraut, solange das Element
  auf der Fläche liegt. Nach dem Löschen ist er wieder verfügbar.
- **Optional:** Ohne Anfang/Ende gilt die bisherige Regel (genau ein Block ohne Eingang,
  genau einer ohne Ausgang). Alte Projekte bleiben unverändert gültig.

Die Regel „liegt ein Anfang auf der Fläche, ist er das einzige Element ohne Eingang“
folgt aus der bestehenden Prüfung „genau ein Element ohne Eingang“, solange der Anfang
selbst keinen Eingang hat. Das garantiert der Editor, eine importierte Datei aber nicht.
Deshalb gibt es zusätzlich `rbdTerminalProblems()` (siehe Codex-Fund unten).

## Berechnung

`rbdFailureExpression()` in `src/core/bdd/rbd.ts`: Anfang und Ende haben keinen eigenen
Ausfall. Intern steht `null` für „kann nicht ausfallen“. Ein Teil, der direkt ins Ende
führt, kann dadurch auch nicht ausfallen. Für „Anfang → {A, B} → Ende“ ergibt sich
`UND(A, B)`, also genau die Parallelschaltung. Ein Diagramm ohne Block und eine direkte
Verbindung Anfang → Ende werden mit Meldung abgelehnt; das System könnte dann nie
ausfallen, und das lässt sich auch nicht als Fehlerbaum darstellen.

Die Ableitung zum Fehlerbaum (#58) funktioniert unverändert. Anfang und Ende tauchen im
Fehlerbaum nicht auf.

## Meldungen beim verhinderten Reiterwechsel

`rbdBlockingMessage()` kennt jetzt zusätzlich:

- „Der Anfang ist noch mit keinem Block verbunden.“ bzw. „Das Ende ist noch mit keinem
  Block verbunden.“
- „„B“ hat keinen Eingang. Jeder Block muss vom Anfang aus erreichbar sein.“ bzw.
  „… keinen Ausgang. Jeder Block muss zum Ende führen.“
- „Es gibt noch keinen Block.“ und „Anfang und Ende sind direkt verbunden, ohne Block
  dazwischen.“
- Ohne Anfang/Ende und mit mehreren Start- bzw. Endblöcken der Hinweis, für eine
  Parallelschaltung am Anfang bzw. Schluss das passende Element aus der Palette zu setzen.

## Protokollierung

Anlegen und Löschen laufen über dieselben Aktionen wie bei Blöcken (`rbd-block-created`,
`rbd-block-deleted`), mit `details.kind` `START` bzw. `END` und leeren `componentIds`.

## Codex-Fund: Regeln auch für importierte Modelle (PR #89)

**[P2]** Die Palette verhindert doppelte oder falsch angeschlossene Anfang-/Ende-Elemente,
eine importierte Datei aber nicht. Codex hat ein Projekt mit `Anfang1 → Anfang2 → A → Ende`
importiert: Es wurde berechnet und nach einer Änderung ohne Meldung in einen Fehlerbaum
umgewandelt. Die generische Graphprüfung garantiert nur *einen* Anfangs- und Endpunkt des
Graphen, nicht, dass die typisierten Elemente dort sitzen. Die Annahme oben, die Regel
ergebe sich von selbst, galt deshalb nur für Modelle aus dem Editor.

Fix: `rbdTerminalProblems()` in `src/core/bdd/rbd.ts` prüft höchstens einen Anfang und ein
Ende, keinen Eingang am Anfang, keinen Ausgang am Ende und keine Komponente an beiden. Die
Berechnung (`rbdFailureExpression()`) und die Prüfung beim Reiterwechsel
(`rbdBlockingMessage()`) verwenden dieselbe Funktion. Neue Tests decken alle fünf Fälle ab,
dazu Codex' Import über die echte Oberfläche. Gegen den Stand vor dem Fix schlagen alle 5
neuen Tests fehl.

## Verifikation am 20. Dezember 2026

390 Tests in 37 Dateien bestanden (nach dem Codex-Fix). Neu sind:

- `src/sync/terminals.test.ts` (11): Parallelschaltung zwischen Anfang und Ende, Serie
  unverändert, Parallelschaltung nur am Schluss, direkte Verbindung und Diagramm ohne
  Block, Ableitung zum Fehlerbaum (`UND(a, b)`, `ODER(a, UND(b, c))`), alle neuen
  Meldungen.
- `src/tabs/Zuverlaessigkeitsdiagramm.terminals.test.tsx` (8) über die echte Oberfläche:
  Reihenfolge in der Palette, Aufschrift und Anschlüsse, kein Komponenten-Panel,
  ausgegrauter Palette-Eintrag, Ziehen aus der Palette, abgelehnte direkte Verbindung,
  reine Parallelschaltung bis in den Fehlerbaum, verhinderter Wechsel mit unverbundenem
  Anfang, Protokollierung.

Revert-Probe: Gegen den vorherigen Stand von Editor, `rbd.ts` und `rbdToFaultTree.ts`
schlagen alle 19 neuen Tests fehl. Die bestehenden Tests bleiben unverändert grün.

`npm run build` (inklusive `tsc -b`) und Oxlint erfolgreich. Kein manueller Browsertest,
weil in dieser Session kein Browser-Werkzeug verfügbar ist.
