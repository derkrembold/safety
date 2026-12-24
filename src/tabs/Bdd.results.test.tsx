import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import App from '../App'
import { createEmptyProject, type Project } from '../core'
import { calculateResults, formatValue } from '../fehlerbaum/results'

/** Ergebnisbereich im BDD-Reiter (#99), über die echte Oberfläche. */

function project(complete: boolean): Project {
  const result = createEmptyProject('BDD')
  result.components = {
    p1: { id: 'p1' as never, name: 'Pumpe 1', failureRate: 1e-4, repairRate: 0.05 },
    p2: { id: 'p2' as never, name: 'Pumpe 2', failureRate: 3e-4, repairRate: 0.02 },
  } as never
  const edges: [string, string, string][] = [['a', 'low', 'z'], ['a', 'high', 'b'], ['b', 'low', 'z']]
  if (complete) edges.push(['b', 'high', 'o'])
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

async function open(value: Project) {
  const { container } = render(<App />)
  const text = JSON.stringify(value)
  const file = new File([text], 'bdd.safety.json', { type: 'application/json' })
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) })
  fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
  fireEvent.click(await screen.findByRole('button', { name: 'Binary Decision Diagram' }))
  await screen.findByRole('button', { name: 'Pumpe 1' })
  return within(screen.getByRole('region', { name: 'Ergebnisbereich' }))
}

describe('Ergebnisbereich im BDD-Reiter (#99)', () => {
  it('berechnet Zuverlässigkeit, Verfügbarkeit, PFDavg, SIL und minimale Schnittmengen', async () => {
    const value = project(true)
    const results = await open(value)
    fireEvent.click(results.getByRole('button', { name: 'Berechnen' }))
    const expected = calculateResults(value, 'bdd')
    expect(results.getByText('Zuverlässigkeit R(t)').nextElementSibling).toHaveTextContent(formatValue(expected.reliability.value!))
    expect(results.getByText('Verfügbarkeit A').nextElementSibling).toHaveTextContent(formatValue(expected.availability.value!))
    expect(results.getByText('System-PFDavg zum Prüfintervall τ').nextElementSibling).toHaveTextContent(formatValue(expected.pfd.value!))
    expect(results.getByText('Low-Demand-PFDavg-Band').nextElementSibling).toHaveTextContent(/SIL|Unterhalb/)
    expect(results.getByRole('list', { name: 'Minimale Ausfallkombinationen' })).toHaveTextContent('Pumpe 1 (p1) + Pumpe 2 (p2)')
  })

  it('zeigt bei einem unvollständigen BDD eine Meldung statt Werten', async () => {
    const results = await open(project(false))
    fireEvent.click(results.getByRole('button', { name: 'Berechnen' }))
    expect(results.getByRole('alert')).toHaveTextContent('BDD unvollständig oder ungültig: Der Ausgang „ausgefallen“ von „Pumpe 2“ ist nicht verbunden.')
    expect(results.queryByText('Zuverlässigkeit R(t)')).not.toBeInTheDocument()
  })

  it('markiert die Ergebnisse als veraltet, sobald sich das BDD ändert', async () => {
    const results = await open(project(true))
    fireEvent.click(results.getByRole('button', { name: 'Berechnen' }))
    expect(results.getByText('Berechnet für den angezeigten Modellstand.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pumpe 2 ausgefallen nach 1' }))
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(results.getByText('Veraltet – Modell oder Parameter geändert.')).toBeInTheDocument()
  })
})
