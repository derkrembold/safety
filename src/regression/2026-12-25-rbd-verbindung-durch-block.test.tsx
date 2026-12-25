/**
 * Herkunft: Issue #94 („Abgeleitetes Zuverlässigkeitsdiagramm: Verbindungen laufen durch fremde
 * Blöcke“), behoben in PR #97 (master 576048d). Beispiel-Fehlerbericht für den Skill
 * `log-regression-test` (#30). Der Debug-Export wurde am Fehlerstand mit der echten App-Komponente
 * erzeugt, skriptgesteuert in jsdom (daher `browserVersion` jsdom), nicht in einem Browser.
 *
 * Log: fixtures/2026-12-25-rbd-verbindung-durch-block/safety-debug-2026-12-25T07-12-42-985Z.json,
 * formatVersion 1, 4 Einträge. Verwendet: entries[0] `project-imported`, entries[1]
 * `fault-tree-element-deleted` (nodeIds[0] ist das gelöschte Element, nodeIds[1] sein bisheriger
 * Elternknoten) und entries[3] `tab-selected:zuverlaessigkeitsdiagramm`. entries[2]
 * `diagram-derived` beschreibt das beobachtete, fehlerhafte Ergebnis und wird bewusst NICHT als
 * Erwartung verwendet.
 *
 * Betroffene Version: commitId 09511ad307c434aebe2055ba4692658b354163c6 (master vor PR #97).
 *
 * Ausgangslage: BESTÄTIGT. ausgangslage.safety.json ist der Projektexport von vor den Aktionen;
 * der Log beginnt mit dem Import genau dieser Datei, der Debug-Modus war vorher eingeschaltet.
 * Fehlerbaum UND(Eingang 3, ODER(Eingang 1, Eingang 2), ODER(Eingang 4, Block 1), Eingang 5).
 *
 * Ebene: Oberfläche, nicht Core. Der Fehler ist sichtbar in der gezeichneten Linie. Seit PR #97
 * werden Linien um Blöcke herumgeführt, die gerade Strecke zwischen den Anschlüssen sagt deshalb
 * nichts über das Gezeichnete aus. Geprüft wird der tatsächlich gerenderte Pfad (`path d`) gegen
 * die gerenderten Blockrechtecke (`.rbd-node`), an beiden Ständen im selben Koordinatensystem.
 * Die Aktionen werden mit denselben Bedienschritten nachgestellt (Element auswählen, Entf,
 * Reiter wechseln), adressiert über die Beschriftung aus der Ausgangslage, nicht über Pixel.
 *
 * Annahmen: keine über die Ausgangslage hinaus. Die zufälligen IDs aus `diagram-derived` werden
 * nicht verwendet.
 *
 * Sollbeschreibung (Derk, #94): Im abgeleiteten Zuverlässigkeitsdiagramm läuft keine Verbindung
 * durch einen anderen Block.
 *
 * Verifikation: Am Fehlerstand 09511ad schlägt der Test fehl, weil „Eingang 3 → Ende“ durch
 * „Eingang 2“ läuft (fachlicher Grund, kein Import- oder Infrastrukturfehler). Am Korrekturstand
 * 576048d und auf master besteht er.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from '../App'
import { fromJSON } from '../core'
import type { NodeId } from '../core/ids'
import startText from './fixtures/2026-12-25-rbd-verbindung-durch-block/ausgangslage.safety.json?raw'
import logText from './fixtures/2026-12-25-rbd-verbindung-durch-block/safety-debug-2026-12-25T07-12-42-985Z.json?raw'

interface Entry { readonly action: string; readonly nodeIds?: readonly string[] }
interface Point { readonly x: number; readonly y: number }

/** Punkte entlang eines SVG-Pfads aus M, L und C (so zeichnen beide Stände ihre Verbindungen). */
function samplePath(d: string, steps = 200): Point[] {
  const tokens = d.replace(/,/g, ' ').trim().split(/\s+/)
  const points: Point[] = []
  let current: Point = { x: 0, y: 0 }
  const read = (i: number): Point => ({ x: Number(tokens[i]), y: Number(tokens[i + 1]) })
  for (let i = 0; i < tokens.length;) {
    const command = tokens[i]
    if (command === 'M') { current = read(i + 1); points.push(current); i += 3 } else if (command === 'L') {
      const to = read(i + 1)
      for (let s = 1; s <= steps; s++) points.push({ x: current.x + (to.x - current.x) * s / steps, y: current.y + (to.y - current.y) * s / steps })
      current = to
      i += 3
    } else if (command === 'C') {
      const [p0, p1, p2, p3] = [current, read(i + 1), read(i + 3), read(i + 5)]
      for (let s = 1; s <= steps; s++) {
        const t = s / steps, u = 1 - t
        points.push({
          x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
          y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
        })
      }
      current = p3
      i += 7
    } else throw new Error(`Unbekannter Pfadbefehl „${command}“ in ${d}`)
  }
  return points
}

/** Gezeichnete Verbindungen, die durch das Innere eines fremden Blocks laufen. */
function drawnCrossings(): string[] {
  const blocks = [...document.querySelectorAll<HTMLElement>('.rbd-node')].map(node => ({
    name: node.querySelector('.rbd-block')!.textContent!.trim(),
    x: parseFloat(node.style.left), y: parseFloat(node.style.top),
    w: parseFloat(node.style.width), h: parseFloat(node.style.height),
  }))
  const found: string[] = []
  for (const edge of document.querySelectorAll('.rbd-lines g[role=button]')) {
    const [from, to] = edge.getAttribute('aria-label')!.split(' nach ')
    const points = samplePath(edge.querySelector('.rbd-line')!.getAttribute('d')!)
    for (const block of blocks) {
      if (block.name === from || block.name === to) continue
      if (points.some(p => p.x > block.x && p.x < block.x + block.w && p.y > block.y && p.y < block.y + block.h)) {
        found.push(`${from} → ${to} durch ${block.name}`)
      }
    }
  }
  return found
}

describe('Regression #94: abgeleitetes Zuverlässigkeitsdiagramm (Beispiel für #30)', () => {
  it('nach dem Löschen von Eingang 5 läuft keine gezeichnete Verbindung durch einen fremden Block', async () => {
    // Ausgangslage
    const log = JSON.parse(logText) as { formatVersion: number; entries: readonly Entry[] }
    expect(log.formatVersion).toBe(1)
    expect(log.entries.map(entry => entry.action)).toEqual([
      'project-imported', 'fault-tree-element-deleted', 'diagram-derived', 'tab-selected:zuverlaessigkeitsdiagramm',
    ])
    const deletedLabel = fromJSON(startText).diagrams.fehlerbaum!.nodes[log.entries[1]!.nodeIds![0]! as NodeId]!.label!
    expect(deletedLabel).toBe('Eingang 5')
    const { container } = render(<App />)
    const file = new File([startText], 'Neues Projekt.safety.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: () => Promise.resolve(startText) })
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
    const element = await screen.findByRole('button', { name: `Element ${deletedLabel} auswählen` })

    // Aktionen (aus dem Log, in Reihenfolge)
    fireEvent.pointerDown(element, { button: 0, clientX: 0, clientY: 0 })
    fireEvent.pointerUp(window, { clientX: 0, clientY: 0 })
    fireEvent.keyDown(window, { key: 'Delete' })
    fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
    expect(screen.queryByRole('button', { name: deletedLabel })).toBeNull()
    expect(screen.getByRole('button', { name: 'Eingang 3 nach Ende' })).toBeTruthy()

    // Erwartetes Ergebnis: von Derk beschrieben (#94), NICHT aus dem Log übernommen
    expect(drawnCrossings()).toEqual([])
  })
})
