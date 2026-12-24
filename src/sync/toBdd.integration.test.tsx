import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import App from '../App'
import { createEmptyProject } from '../core'

/** #84 über die Oberfläche: Nach einer Änderung im Zuverlässigkeitsdiagramm zeigt der BDD-Reiter das abgeleitete BDD. */

const originalElementFromPoint = document.elementFromPoint
afterEach(() => {
  document.elementFromPoint = originalElementFromPoint
  vi.restoreAllMocks()
})

const button = (name: string) => screen.getByRole('button', { name })

function connect(fromLabel: string, toLabel: string) {
  document.elementFromPoint = () => button('Eingang ' + toLabel)
  fireEvent.pointerDown(button('Ausgang ' + fromLabel), { button: 0, clientX: 10, clientY: 10 })
  fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
}

describe('BDD aus dem Zuverlässigkeitsdiagramm über die Oberfläche (#84)', () => {
  it('Serie aus zwei Blöcken ergibt ein BDD mit beiden Komponenten, 0 und 1', () => {
    const confirm = vi.spyOn(window, 'confirm')
    render(<App />)
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    fireEvent.doubleClick(screen.getByText('Block'))
    fireEvent.doubleClick(screen.getByText('Block'))
    connect('Block 1', 'Block 2')
    fireEvent.click(button('Binary Decision Diagram'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
    expect(button('Block 1 funktioniert nach Block 2')).toBeInTheDocument()
    expect(button('Block 1 ausgefallen nach 1')).toBeInTheDocument()
    expect(button('Block 2 funktioniert nach 0')).toBeInTheDocument()
    expect(button('Block 2 ausgefallen nach 1')).toBeInTheDocument()
    // Das abgeleitete BDD ist gültig: Zurückwechseln geht ohne Sperre und ohne Rückfrage.
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('abgeleitet: lange Verbindungen senkrecht mit Bogen über dem Ziel, auch nach dem Verschieben (PR #130)', () => {
    render(<App />)
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    fireEvent.doubleClick(screen.getByText('Block'))
    fireEvent.doubleClick(screen.getByText('Block'))
    connect('Block 1', 'Block 2')
    fireEvent.click(button('Binary Decision Diagram'))
    const path = () => button('Block 1 ausgefallen nach 1').querySelector('.rbd-line')!.getAttribute('d')!
    // Block 1 → 1 überspringt die Zeile von Block 2: erst ein senkrechtes Stück (L), dann der Bogen (C).
    expect(path()).toMatch(/^M [\d.-]+ [\d.-]+ L [\d.-]+ [\d.-]+ C /)
    const [, x0, x1] = path().match(/^M ([\d.-]+) [\d.-]+ L ([\d.-]+) /)!
    expect(x0).toBe(x1)
    // Verschieben im Editor behält die Linienführung.
    fireEvent.pointerDown(button('Block 2'), { button: 0, clientX: 0, clientY: 0 })
    fireEvent.pointerMove(window, { clientX: 40, clientY: 0 })
    fireEvent.pointerUp(window, { clientX: 40, clientY: 0 })
    expect(path()).toMatch(/ L .* C /)
  })

  it('selbst gezeichnet: lange Verbindungen behalten den symmetrischen Bogen (PR #130)', async () => {
    const { container } = render(<App />)
    const project = {
      ...createEmptyProject('Selbst'),
      components: { a: { id: 'a', name: 'A', failureRate: 1e-4 }, b: { id: 'b', name: 'B', failureRate: 1e-4 } },
    }
    project.diagrams.bdd = {
      nodes: {
        a: { id: 'a', kind: 'BDD_NODE', componentRef: 'a' }, b: { id: 'b', kind: 'BDD_NODE', componentRef: 'b' },
        z: { id: 'z', kind: 'BDD_ZERO' }, o: { id: 'o', kind: 'BDD_ONE' },
      },
      edges: [['a', 'low', 'b'], ['a', 'high', 'o'], ['b', 'low', 'z'], ['b', 'high', 'o']].map(([from, fromPort, to], i) => ({ id: 'e' + i, from, to, fromPort, toPort: 'top' })),
      layout: { a: { x: 100, y: 40 }, b: { x: 40, y: 170 }, z: { x: 20, y: 300 }, o: { x: 160, y: 300 } },
      provenance: { origin: 'authored', stale: false },
    } as never
    const text = JSON.stringify(project)
    const file = new File([text], 'selbst.safety.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) })
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
    fireEvent.click(await screen.findByRole('button', { name: 'Binary Decision Diagram' }))
    const path = (await screen.findByRole('button', { name: 'A ausgefallen nach 1' })).querySelector('.rbd-line')!.getAttribute('d')!
    expect(path).toMatch(/^M [\d.-]+ [\d.-]+ C /)
    expect(path).not.toContain(' L ')
  })
})
