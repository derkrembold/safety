---
name: log-regression-test
description: Turn a debug-export log from this app (shape defined in src/debug/logger.ts, exported as safety-debug-*.json) plus Derk's description of the correct behavior into a committable Vitest regression test, for any of the three editors (Fehlerbaum, Zuverlässigkeitsdiagramm, BDD) and the derivations between them. Use whenever Derk reports a bug together with an exported debug log, asks to turn a bug report or log into a test, or wants a regression test for something that was just fixed. Always ask for the expected-behavior description and for the project export from before the actions if they weren't given, and say so explicitly when the log itself lacks a value the reproduction needs — never infer either one from the log's own, possibly buggy, outcome.
---

# Vom Debug-Log zum Regressionstest

Dieser Skill setzt Issue #30 um. Derk meldet einen Fehler zusammen mit einem Debug-Export.
Daraus soll ein nachvollziehbarer, deterministischer Vitest-Test entstehen, der den Fehler
reproduziert und nach der Korrektur besteht, ohne dass Soll-Werte aus dem (möglicherweise
selbst fehlerhaften) Log erfunden werden.

Anleitung für Derk (welche Angaben er liefern muss, wie er den Vorschlag prüft):
`docs/regressionstest-aus-debug-log.md`. Vollständiges Beispiel mit echtem Debug-Export:
`src/regression/2026-12-25-rbd-verbindung-durch-block.test.tsx` und
`src/regression/fixtures/2026-12-25-rbd-verbindung-durch-block/`.

## Warum die Reihenfolge unten wichtig ist

Ein Log zeigt nur, was passiert ist, nie, was passieren sollte. Ein beobachteter, falscher Wert
aus dem Log als erwarteter Wert im Test würde den Fehler einfrieren statt ihn zu fangen. Deshalb
kommt die Sollbeschreibung immer von Derk, nie aus den Log-Daten.

## Was du brauchst, bevor du einen Test schreibst

1. **Der Debug-Export** (JSON, Format in `src/debug/logger.ts`): `formatVersion`, `appVersion`,
   `commitId`, `browserVersion`, `entries[]`, optional `projectState`.
2. **Die Ausgangslage.** Am besten ein Projektexport („Projekt exportieren“) von *vor* den
   relevanten Aktionen. Beginnt der Log mit `project-imported`, ist es genau die importierte
   Datei: Der Log enthält ihren Inhalt nicht, frag nach ihr.
   - Ein leeres Projekt gilt nur als Ausgangslage, wenn Derk ausdrücklich bestätigt, dass er
     leer begonnen und alle relevanten Aktionen mit eingeschaltetem Debug-Modus ausgeführt hat.
     Geschlossene ID-Referenzen beweisen keinen leeren Start (Codex-Review PR #38): Unberührte
     alte Elemente fehlen im Log, bestimmen aber z. B. Zeichenfläche und Ableitungen mit.
   - Fehlendes `truncated: true` beweist keine Vollständigkeit. Der Ringpuffer verdrängt alte
     Einträge ohne Kennzeichen; `truncated` markiert nur einen einzelnen gekürzten Eintrag.
   - `projectState` im Export („Projektstand einschließen“) ist der Stand *nach* dem Fehler. Er
     zeigt das fehlerhafte Ergebnis und ist keine Ausgangslage. Brauchbar ist er nur zum Abgleich.
   - Ist der Start nicht belegt: nachfragen oder den Test ausdrücklich als repräsentativen
     Minimalfall mit unbestätigter Ausgangslage kennzeichnen.
3. **Derks Beschreibung des erwarteten Verhaltens**, oder ein Issue, das es eindeutig festlegt.
   Frag nach, wenn sie fehlt oder mehrdeutig ist.

Fehlt 1 oder 2 ganz, oder lässt sich 3 nicht eindeutig in eine Prüfung übersetzen: sag das
konkret und frag nach. Rate nicht weiter.

## Ablauf

### 1. Log validieren

- `formatVersion` bekannt? Aktuell 1. Bei einer höheren Version nachfragen, was sich geändert hat.
- Ein Eintrag mit `truncated: true`? Melden, nicht ignorieren.
- Jede `action` bekannt (Tabelle unten)? Eine unbekannte Aktion melden statt zu interpretieren.
  Die aktuelle Liste liefert `grep -rnE "logAction\(|editorAction\(|logBdd\(|logRbd\(|runAction\(|logError\(" src`.
- Fehlen Werte, die die Reproduktion wirklich braucht (z. B. eine Zielposition in einem alten
  Export ohne `details`)? Sag ausdrücklich, dass der Log dafür nicht reicht. Schlag einen frischen
  Export oder einen repräsentativen Minimalfall vor, statt Werte zu erfinden.
- Abgelehnte Bedienschritte werden **nicht** protokolliert (siehe „Bekannte Lücken“). Wenn Derk
  einen Schritt beschreibt, der im Log fehlt, ist das ein Hinweis darauf, nicht auf einen Fehler.

### 2. Ausgangslage und Aktionen nachbilden

Prüfe die Eigenschaft auf der Ebene, auf der Derk sie beobachtet hat.

- **Core-Ebene** (Modell- und Sync-Funktionen), wenn der Fehler in Logik oder Ableitung liegt
  und das Ergebnis im Modell steht: schneller und deterministisch.
- **Oberfläche** (`render(<App />)`, `fireEvent`), wenn der Fehler im Gezeichneten, im
  Event-Handling, in Closures oder im Render-Timing liegt. Beispiel #94: Die Blockpositionen im
  Modell sahen nach einem Schnitt aus, gezeichnet wird aber eine um Blöcke herumgeführte Kurve.
  Eine Prüfung am Modell (gerade Strecke zwischen den Anschlüssen) schlug deshalb auch auf dem
  korrigierten Stand fehl. Richtig war die Prüfung des gerenderten Pfads (`path d`) gegen die
  gerenderten Blöcke.
- Bedienschritte über Beschriftungen und Rollen adressieren (`Element Eingang 5 auswählen`),
  nicht über Pixel. Die Beschriftung zu einer Log-ID steht in der Ausgangslage.
- Kein generisches Aufzeichnen oder Abspielen roher Mausbewegungen: pro Fall ein paar gezielte
  Aufrufe.

**Aktionen und ihre Nachbildung.** `nodeIds` und `componentIds` stehen im Eintrag, weitere Werte in
`details`. Positionen sind Diagrammkoordinaten, keine Bildschirmkoordinaten.

| `action` | Bedeutung | Core | Oberfläche |
|---|---|---|---|
| `project-imported` | Datei geladen, neue Ausgangslage | `fromJSON(text)` | Datei über `input[type=file]` |
| `tab-selected:<tab>` | Reiter gewechselt (davor ggf. Ableitung) | `leaveFaultTree`/`leaveRbd`/`leaveBdd` | Reiter-Knopf klicken |
| `tab-switch-blocked` | Wechsel gesperrt, `details.message` | wie oben, Ergebnis `blocked` | wie oben |
| `diagram-derived` | Ableitung `details.from` → `details.to` | Ergebnis von `leave*` | Folge des Wechsels |
| `diagram-derivation-declined` / `-failed` | Rückfrage verneint / Fehler | `leave*` | `window.confirm` mocken |
| `fault-tree-element-created` | `details.kind`, `details.position` | `tree.create(kind, position)` | Palette |
| `fault-tree-element-moved` | `details.position` | `tree.layout.set(id, position)` | Zeiger |
| `fault-tree-element-renamed` | `details.label` | `element.label = label` | Doppelklick |
| `fault-tree-connected` / `-disconnected` | `details.childId`, `details.parentId` | `tree.connect(child, parent)` / `tree.disconnect` | Anschlüsse |
| `fault-tree-element-deleted` | `nodeIds[0]` gelöscht, danach getrennte Nachbarn | `tree.remove(id)` / `removeNode` | auswählen, Entf |
| `fault-tree-comment-*` | `details.commentId`, `text`, `position` | `tree.createComment` usw. | Kommentar |
| `rbd-block-created` | `details.kind` (BLOCK/START/END), `position` | `addNode` + `putProjectComponent` | Palette |
| `rbd-block-moved` | `details.position` | `setNodePosition` | Zeiger |
| `rbd-connected` / `rbd-disconnected` | `details.from`, `details.to` | `addEdge` / `removeEdge` | Anschlüsse |
| `rbd-block-deleted` | `nodeIds[0]`, danach getrennte Nachbarn | `removeNode` | auswählen, Entf |
| `bdd-element-created` | `details.kind` (BDD_NODE/BDD_ZERO/BDD_ONE), `position` | `addNode` | Palette |
| `bdd-element-moved` | `details.position` | `setNodePosition` | Zeiger |
| `bdd-connected` / `bdd-disconnected` | `details.from`, `to`, `branch` (low/high) | `addEdge` mit `fromPort` | Anschlüsse |
| `bdd-element-deleted` | `nodeIds[0]`, danach getrennte Nachbarn | `removeNode` | auswählen, Entf |
| `bdd-component-assigned` | `nodeIds[0]` bekommt `componentIds[0]` | Knoten ändern | Auswahlliste |
| `bdd-reduced` | Zählung in `details` (merged, removed, before, after, reordered), Ergebnis nicht | `reduceBddDiagram`; die Zeichnung davor aufheben | Knopf „Reduzieren“ |
| `bdd-reduction-undone` | keine `details`; stellt die Zeichnung vor der letzten Reduktion wieder her | die aufgehobene Zeichnung wieder einsetzen, nicht erneut reduzieren | Knopf „Rückgängig“ |
| `component-parameters-updated` | `details.name`, `failureRate`, `repairRate` | `saveComponentAcrossTabs` | Parameterfeld |
| `project-parameters-updated` | `details.missionTimeHours`, `testIntervalHours` | `setParameters` | Parameterfeld |
| `<prefix>-calculation-requested` / `-calculated` / `-partial` / `-failed` | Berechnung, `details.parameters` | `calculateResults(project, tab)` | „Berechnen“ |
| `project-exported`, `debug-export-failed`, `uncaught-exception`, `unhandled-rejection`, `react-*` | Rahmen, Fehler | – | – |

IDs aus dem Log nur übernehmen, wenn sie aus der Ausgangslage stammen. Neu erzeugte IDs sind
zufällig: in der Nachbildung über Reihenfolge oder Beschriftung zuordnen, nie hart codieren.

### 3. Testvorschlag schreiben

Ablage: `src/regression/<datum>-<kurzbeschreibung>.test.ts(x)`, Fixtures in
`src/regression/fixtures/<datum>-<kurzbeschreibung>/`. Nur benötigte Daten übernehmen: die
Ausgangslage und den Debug-Export (bei langen Logs nur die relevanten Einträge samt Kopf).
Fixtures mit `?raw` laden (`import text from './fixtures/…/x.json?raw'`), das braucht keine
weitere Konfiguration.

```ts
/**
 * Herkunft: <Issue/PR oder Fehlerbericht>
 * Log: <Datei>, formatVersion <n>, verwendete entries[]-Indizes und ihre Bedeutung.
 *   Einträge, die das beobachtete (fehlerhafte) Ergebnis zeigen, ausdrücklich ausnehmen.
 * Betroffene Version: commitId <…>
 * Ausgangslage: BESTÄTIGT (<Quelle>) oder REPRÄSENTATIVER MINIMALFALL, unbestätigt (<warum>)
 * Ebene: Core oder Oberfläche, mit Begründung
 * Annahmen: <was ergänzt oder fest vorgegeben wurde>
 * Sollbeschreibung (Derk): <wörtlich oder aus dem Issue>
 * Verifikation: <Ergebnis am Fehlerstand und am korrigierten Stand>
 */
it('<beschreibt das erwartete Verhalten, nicht den Fehler>', () => {
  // Ausgangslage
  // Aktionen (aus dem Log, in Reihenfolge)
  // Erwartetes Ergebnis: von Derk beschrieben, NICHT aus dem Log übernommen
})
```

Der Test prüft am Anfang, dass der Fixture-Log die erwarteten Aktionen in der erwarteten
Reihenfolge enthält. So fällt auf, wenn jemand die Fixture ändert.

### 4. Gegen den gemeldeten und den korrigierten Stand prüfen

- Fehlerstand ist die `commitId` aus dem Log. Prüfe dort mit einem temporären Worktree im
  Scratchpad, der die Arbeitskopie nicht berührt:
  `git worktree add --detach <scratch>/wt <commitId>`, `node_modules` verlinken, Test und
  Fixtures hineinkopieren, `npx vitest run <test>`. Danach `git worktree remove`.
- Der Test muss dort **aus dem beschriebenen fachlichen Grund** scheitern. Ein fehlender Import,
  eine am alten Stand fehlende Funktion oder ein Tippfehler ist keine Reproduktion. Nutzt der
  Test Schnittstellen, die es am Fehlerstand noch nicht gab, ist die Oberfläche oft die stabilere
  Ebene, oder fest vorgegebene Konstanten (als Annahme dokumentiert).
- Am korrigierten Stand (und auf master) muss er bestehen.
- Ist ein Stand nicht erreichbar, das ausdrücklich als Verifikationslücke nennen, statt
  „reproduziert“ zu behaupten.
- Prüfe die Prüfung: Schlägt der Test auch am korrigierten Stand fehl, ist meist das Orakel
  falsch (Beispiel #94 oben), nicht die Korrektur.

### 5. Übergeben

Zeig Derk den Testvorschlag und kurz die Herleitung: welche Log-Einträge, welche Annahmen,
welches Ergebnis an Fehler- und Korrekturstand. Füg ihn nur mit ausdrücklichem Auftrag zum Repo
hinzu (Branch, Commit, PR), wie jede andere Änderung an diesem Projekt.

## Bekannte Lücken im Logging (Stand #30, formatVersion 1)

- Abgelehnte Bedienschritte werden nicht protokolliert: verweigerte Verbindungen (Kreis, doppelt,
  Anfang direkt an Ende, ungültige BDD-Verbindung), Doppelklick auf einen ausgegrauten Endknoten,
  abgelehnte Eingaben in Parameterfeldern. Nur ihre Meldung erscheint in der Oberfläche.
- `project-imported` enthält den Dateiinhalt nicht. Die Datei muss mitgeliefert werden.
- `tab-selected:<tab>` nennt den verlassenen Reiter nicht; er ergibt sich aus dem vorherigen
  Eintrag.
- Löschen (`*-deleted`) hat keine `details`; das gelöschte Element ist `nodeIds[0]`.
- `diagram-derived` und `bdd-reduced` enthalten das Ergebnis nur als Zählung. Das ist gewollt,
  denn das Ergebnis ist das Beobachtete und keine Erwartung.
- Gezeichnete Linienführung und Scrollpositionen stehen nicht im Log; sie folgen aus dem Zustand.
- `bdd-reduction-undone` enthält die wiederhergestellte Zeichnung nicht. Sie ergibt sich nur aus dem
  Stand vor dem zugehörigen `bdd-reduced`. Liegt dieser Stand nicht vor (z. B. weil die Reduktion
  vor dem Einschalten des Debug-Modus lag), lässt sich das Rückgängigmachen nicht nachbilden:
  als Lücke melden.

## Grenzen (aus den Akzeptanzkriterien von #30)

- Nie Sollverhalten aus dem Log selbst ableiten.
- Nie einen beobachteten, möglicherweise falschen Wert als erwarteten Wert festschreiben.
- Kein Test darf von zufälligen IDs oder der aktuellen Uhrzeit abhängen.
- Keine Änderung an Produktivcode, kein Issue und kein PR ohne Auftrag.
