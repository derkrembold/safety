import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import App from '../App'
import { createEmptyProject, type Project } from '../core'

/** Reiterwechsel aus dem BDD über die echte Oberfläche (#100). */

const originalElementFromPoint = document.elementFromPoint
afterEach(() => {
  document.elementFromPoint = originalElementFromPoint
  vi.restoreAllMocks()
})

/** Pumpe 1 UND Pumpe 2, ohne die letzte Verbindung (Pumpe 2 ausgefallen → 1). */
function project(): Project {
  const result = createEmptyProject('BDD')
  result.components = {
    p1: { id: 'p1' as never, name: 'Pumpe 1', failureRate: 1e-4 },
    p2: { id: 'p2' as never, name: 'Pumpe 2', failureRate: 3e-4 },
  } as never
  const edges: [string, string, string][] = [['a', 'low', 'z'], ['a', 'high', 'b'], ['b', 'low', 'z']]
  result.diagrams.bdd = {
    nodes: {
      a: { id: 'a' as never, kind: 'BDD_NODE', componentRef: 'p1' as never },
      b: { id: 'b' as never, kind: 'BDD_NODE', componentRef: 'p2' as never },
      z: { id: 'z' as never, kind: 'BDD_ZERO' },
      o: { id: 'o' as never, kind: 'BDD_ONE' },
    },
    edges: edges.map(([from, fromPort, to], i) => ({ id: ('e' + i) as never, from: from as never, to: to as never, fromPort, toPort: 'top' })),
    layout: { a: { x: 100, y: 0 }, b: { x: 200, y: 130 }, z: { x: 0, y: 260 }, o: { x: 250, y: 260 } },
    provenance: { origin: 'authored', stale: false },
  }
  return result
}

async function open() {
  const { container } = render(<App />)
  const value = project()
  const text = JSON.stringify(value)
  const file = new File([text], 'bdd.safety.json', { type: 'application/json' })
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) })
  fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
  fireEvent.click(await screen.findByRole('button', { name: 'Binary Decision Diagram' }))
  await screen.findByRole('button', { name: 'Pumpe 1' })
}

function connectLast() {
  document.elementFromPoint = () => screen.getByRole('button', { name: 'Eingang 1' })
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Ausgang ausgefallen Pumpe 2' }), { button: 0, clientX: 1, clientY: 1 })
  fireEvent.pointerUp(window, { clientX: 2, clientY: 2 })
}

describe('Reiterwechsel aus dem BDD (#100)', () => {
  it('ein unverändertes, unvollständiges BDD lässt sich nach dem Import verlassen', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Fehlerbaumanalyse' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('eine Änderung, die das BDD unvollständig lässt, sperrt den Wechsel', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Pumpe 1 funktioniert nach 0' }))
    fireEvent.keyDown(window, { key: 'Delete' })
    fireEvent.click(screen.getByRole('button', { name: 'Fehlerbaumanalyse' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Reiterwechsel nicht möglich. Das BDD ist noch nicht vollständig.')
  })

  it('nach dem Vervollständigen entstehen Fehlerbaum und Zuverlässigkeitsdiagramm', async () => {
    await open()
    connectLast()
    fireEvent.click(screen.getByRole('button', { name: 'Fehlerbaumanalyse' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Element Pumpe 1 auswählen' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Element Pumpe 2 auswählen' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Element UND 1 auswählen' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
    expect(screen.getByRole('button', { name: 'Pumpe 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pumpe 2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Anfang' })).toBeInTheDocument()
  })
})
