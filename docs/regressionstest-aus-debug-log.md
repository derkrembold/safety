# Regressionstest aus Debug-Log (#30)

Aus einem Fehlerbericht mit Debug-Export entsteht ein Vitest-Test, der den Fehler reproduziert
und nach der Korrektur besteht. Das übernimmt der Skill `log-regression-test`
(`.claude/skills/log-regression-test/SKILL.md`).

## Was du lieferst

1. **Ausgangslage:** Vor dem Nachstellen „Projekt exportieren“. Diese Datei ist der Startzustand.
   Alternativ ein neues, leeres Projekt. Dann bitte ausdrücklich dazuschreiben, dass du leer
   begonnen hast.
2. **Debug-Modus einschalten**, *bevor* du die Schritte ausführst (Kästchen „Debug-Modus“ unter
   den Reitern). Hast du das Projekt nach dem Einschalten importiert, steht das im Log, und die
   importierte Datei ist die Ausgangslage.
3. **Fehler nachstellen**, möglichst mit wenigen Schritten.
4. **„Debug-Log exportieren“.** „Projektstand einschließen“ ist optional: Das ist der Stand
   *nach* dem Fehler und ersetzt die Ausgangslage aus Schritt 1 nicht.
5. **Erwartetes Verhalten** in einem Satz, z. B. „Keine Verbindung darf durch einen fremden Block
   laufen.“ Das ist das Testorakel. Aus dem Log allein lässt es sich nicht ableiten, denn der Log
   zeigt nur, was passiert ist.

Dann zum Beispiel: „Mach bitte aus diesem Debug-Log einen Regressionstest“, mit den beiden Dateien
und dem Satz zum erwarteten Verhalten.

## Was zurückkommt

- Ein Test unter `src/regression/<datum>-<kurzbeschreibung>.test.ts(x)`, Fixtures daneben unter
  `src/regression/fixtures/<datum>-<kurzbeschreibung>/`.
- Ein Kommentarblock: Herkunft, verwendete Log-Einträge, betroffene Version (`commitId` aus dem
  Log), ob die Ausgangslage bestätigt ist, Annahmen, deine Sollbeschreibung, Verifikation.
- Das Ergebnis am gemeldeten Stand (muss aus dem fachlichen Grund fehlschlagen) und, falls schon
  vorhanden, am korrigierten Stand (muss bestehen).
- Fehlt etwas (Ausgangslage, Sollbeschreibung, ein Wert im Log), kommt zuerst eine Rückfrage
  statt eines geratenen Tests.

## Wie du den Vorschlag prüfst

- Steht im Abschnitt „Erwartetes Ergebnis“ dein Satz, und nicht ein Wert aus dem Log?
- Nennt die Verifikation, dass der Test am Fehlerstand aus dem richtigen Grund fehlschlägt
  (z. B. „Eingang 3 → Ende durch Eingang 2“) und nicht wegen eines Import- oder Tippfehlers?
- Übernommen wird der Test erst auf deinen Auftrag, wie jede andere Änderung (Branch, PR).

## Beispiel

`src/regression/2026-12-25-rbd-verbindung-durch-block.test.tsx` zu #94:

- **Ausgangslage:** Projekt mit dem Fehlerbaum UND(Eingang 3, ODER(Eingang 1, Eingang 2),
  ODER(Eingang 4, Block 1), Eingang 5).
- **Log:** Debug-Modus ein, Projekt importiert, „Eingang 5“ gelöscht, Wechsel zum
  Zuverlässigkeitsdiagramm. Der Export wurde am Fehlerstand `09511ad` mit der echten App-Komponente erzeugt, skriptgesteuert in jsdom statt in einem Browser.
- **Erwartet** (#94): Keine gezeichnete Verbindung läuft durch einen fremden Block.
- **Ergebnis:** Am Fehlerstand `09511ad` schlägt der Test fehl („Eingang 3 → Ende durch
  Eingang 2“). Am Korrekturstand `576048d` (PR #97) und auf master besteht er.

Lehre aus dem Beispiel: Ein erster Entwurf prüfte die gerade Strecke zwischen den Anschlüssen.
Er schlug auch auf master fehl, weil die Linien seit PR #97 um Blöcke herumgeführt werden. Geprüft
werden muss das, was du siehst: der gezeichnete Pfad. Der Skill verlangt deshalb, die Prüfung
auch am korrigierten Stand laufen zu lassen.

Das ältere Beispiel `src/regression/2026-11-03-mehrseitiges-wachstum.test.tsx` (PR #38) ist ein
allgemeiner Integrationstest mit unbestätigter Ausgangslage. Es bestand auch am damaligen
Fehlerstand und ist deshalb kein Reproduktionsbeispiel.

## Bekannte Lücken im Logging

Stand formatVersion 1:

- **Abgelehnte Bedienschritte** werden nicht protokolliert. Beispiele sind eine verweigerte
  Verbindung, ein ausgegrauter Endknoten oder eine abgelehnte Eingabe. Geht es um so einen
  Schritt, bitte im Bericht beschreiben.
- **`project-imported`** enthält den Dateiinhalt nicht. Die Datei muss mitgeschickt werden.
- **Reiterwechsel** nennen nur den Zielreiter.
- **Linienführung und Scrollpositionen** stehen nicht im Log. Sie folgen aus dem Zustand.
- **„Rückgängig“ nach einer BDD-Reduktion** enthält die wiederhergestellte Zeichnung nicht. Sie ist nur bekannt, wenn der Stand vor der Reduktion vorliegt.

Keine dieser Lücken verhindert die Reproduktion, solange die Ausgangslage und deine
Beschreibung vorliegen.

## Umsetzung von #30

| Schritt | Inhalt |
|---|---|
| PR #37 | Logeinträge mit fachlichen `details` |
| PR #38 | erster Skill und erstes Beispiel |
| dieser PR | Skill für alle drei Editoren und die Ableitungen, echtes Reproduktionsbeispiel mit Fixtures, Prüfung im temporären Worktree, Anleitung, Lückenliste |

Produktivcode ändert sich in diesem PR nicht.

## Nachtrag: Codex-Review PR #133

P3: `bdd-reduced` und `bdd-reduction-undone` standen in der Aktionstabelle des Skills in einer
gemeinsamen Zeile, mit der Nachbildung „`reduceBddDiagram`“. Für das Rückgängigmachen ist das
falsch. Erneutes Reduzieren liefert beim schon reduzierten BDD `unchanged`, und der Stand vor der
Reduktion geht verloren. Jetzt hat jede Aktion ihre eigene Zeile:

- **Reduzieren:** die Zeichnung vor der Reduktion aufheben.
- **Rückgängig:** diese Zeichnung wieder einsetzen.

Fehlt der Stand vor der Reduktion, nennt der Skill das als Lücke. Die Liste der bekannten Lücken ist
entsprechend ergänzt.

