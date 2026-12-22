import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import App from '../App'
import { createEmptyProject, type Project } from '../core'

/** Ein importiertes, nicht monotones BDD sperrt den Reiterwechsel (Codex-Review PR #98). */

function project(high: 'z' | 'o'): Project {
  const result = createEmptyProject('BDD')
  result.components = { pumpe: { id: 'pumpe' as never, name: 'Pumpe', failureRate: 1e-4 } }
  result.diagrams.bdd = {
    nodes: {
      k: { id: 'k' as never, kind: 'BDD_NODE', componentRef: 'pumpe' as never },
      z: { id: 'z' as never, kind: 'BDD_ZERO' },
      o: { id: 'o' as never, kind: 'BDD_ONE' },
    },
    edges: [
      { id: 'e1' as never, from: 'k' as never, to: (high === 'z' ? 'o' : 'z') as never, fromPort: 'low', toPort: 'top' },
      { id: 'e2' as never, from: 'k' as never, to: high as never, fromPort: 'high', toPort: 'top' },
    ],
    layout: { k: { x: 100, y: 0 }, z: { x: 0, y: 150 }, o: { x: 200, y: 150 } },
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
  await screen.findByRole('button', { name: 'Pumpe' })
}

describe('Verlassen des BDD-Reiters', () => {
  it('funktioniert auch mit einem unbekannten Knotentyp aus einer importierten Datei', async () => {
    const value = project('o')
    const bdd = value.diagrams.bdd!
    value.diagrams.bdd = { ...bdd, nodes: { ...bdd.nodes, o: { id: 'o' as never, kind: 'LEGACY_TERMINAL' } } }
    await open(value)
    fireEvent.click(screen.getByRole('button', { name: 'Fehlerbaumanalyse' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pumpe' })).not.toBeInTheDocument()
  })

  it('ist gesperrt, solange das BDD eine Negation enthält', async () => {
    await open(project('z'))
    fireEvent.click(screen.getByRole('button', { name: 'Fehlerbaumanalyse' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Reiterwechsel nicht möglich. Das BDD wäre nicht monoton: Bei „Pumpe“')
    expect(screen.getByRole('button', { name: 'Pumpe' })).toBeInTheDocument()
  })

  it('ist möglich, wenn das BDD monoton ist', async () => {
    await open(project('o'))
    fireEvent.click(screen.getByRole('button', { name: 'Fehlerbaumanalyse' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pumpe' })).not.toBeInTheDocument()
  })
})
