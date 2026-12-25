import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import App from '../App'
import { createEmptyProject } from '../core'

/** #101 über die Oberfläche: Knopf „Reduzieren“, Meldung, Rückgängig, danach normale Ableitung. */

afterEach(() => vi.restoreAllMocks())

const button = (name: string) => screen.getByRole('button', { name })
const count = (name: string) => screen.queryAllByRole('button', { name }).length

/** A ∨ (B ∧ C), der B-C-Teil unter beiden Ausgängen eines überflüssigen Knotens D doppelt gezeichnet. */
function openDuplicated() {
  return openBdd([['a', 'BDD_NODE', 'A'], ['d', 'BDD_NODE', 'D'], ['b1', 'BDD_NODE', 'B'], ['c1', 'BDD_NODE', 'C'],
    ['b2', 'BDD_NODE', 'B'], ['c2', 'BDD_NODE', 'C'], ['z', 'BDD_ZERO'], ['o', 'BDD_ONE']],
  [['a', 'low', 'd'], ['a', 'high', 'o'], ['d', 'low', 'b1'], ['d', 'high', 'b2'],
    ['b1', 'low', 'z'], ['b1', 'high', 'c1'], ['c1', 'low', 'z'], ['c1', 'high', 'o'],
    ['b2', 'low', 'z'], ['b2', 'high', 'c2'], ['c2', 'low', 'z'], ['c2', 'high', 'o']])
}

async function openBdd(nodes: [string, string, string?][], edges: string[][]) {
  const { container } = render(<App />)
  const project = {
    ...createEmptyProject('Reduktion'),
    components: Object.fromEntries(['A', 'B', 'C', 'D'].map(id => [id, { id, name: id, failureRate: 1e-4 }])),
  }
  project.diagrams.bdd = {
    nodes: Object.fromEntries(nodes.map(([id, kind, ref]) => [id, { id, kind, ...(ref ? { componentRef: ref } : {}) }])),
    edges: edges.map(([from, fromPort, to], i) => ({ id: 'e' + i, from, to, fromPort, toPort: 'top' })),
    layout: Object.fromEntries(nodes.map(([id], i) => [id, { x: 40 + 90 * i, y: 40 + 60 * i }])),
    provenance: { origin: 'authored', stale: false },
  } as never
  const text = JSON.stringify(project)
  const file = new File([text], 'reduktion.safety.json', { type: 'application/json' })
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) })
  fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
  fireEvent.click(await screen.findByRole('button', { name: 'Binary Decision Diagram' }))
  await screen.findByRole('button', { name: 'Reduzieren' })
}

describe('BDD reduzieren über die Oberfläche (#101)', () => {
  it('reduziert, meldet die Schritte und macht es auf Wunsch rückgängig', async () => {
    await openDuplicated()
    expect([count('B'), count('C'), count('D')]).toEqual([2, 2, 1])
    fireEvent.click(button('Reduzieren'))
    expect(screen.getByText('6 → 3 Knoten: 2 zusammengelegt, 1 entfernt.')).toBeTruthy()
    expect([count('A'), count('B'), count('C'), count('D')]).toEqual([1, 1, 1, 0])
    fireEvent.click(button('Rückgängig'))
    expect([count('B'), count('C'), count('D')]).toEqual([2, 2, 1])
    expect(count('Rückgängig')).toBe(0)
  })

  it('meldet ein schon reduziertes BDD', async () => {
    await openDuplicated()
    fireEvent.click(button('Reduzieren'))
    fireEvent.click(button('Reduzieren'))
    expect(screen.getByText('Das BDD ist bereits reduziert.')).toBeTruthy()
  })

  it('nach einer weiteren Bearbeitung gibt es kein Rückgängig mehr', async () => {
    await openDuplicated()
    fireEvent.click(button('Reduzieren'))
    fireEvent.click(button('C'))
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(count('C')).toBe(0)
    expect(count('Rückgängig')).toBe(0)
  })

  it('danach werden Fehlerbaum und Zuverlässigkeitsdiagramm ohne Rückfrage abgeleitet', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    await openDuplicated()
    fireEvent.click(button('Reduzieren'))
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(confirm).not.toHaveBeenCalled()
    const canvas = screen.getByRole('region', { name: 'Fehlerbaum-Zeichenfläche' })
    // A ODER (B UND C), ohne den entfernten Knoten D.
    expect(canvas.textContent).toBe('≥1ODER 1A&UND 1BC')
  })

  it('weist eine konstante Funktion ab und lässt die Zeichnung stehen (Codex-Review PR #132)', async () => {
    await openBdd([['a', 'BDD_NODE', 'A'], ['o', 'BDD_ONE']], [['a', 'low', 'o'], ['a', 'high', 'o']])
    fireEvent.click(button('Reduzieren'))
    expect(screen.getByText('Reduzieren nicht möglich: Das BDD hängt von keiner Komponente ab: Das System fällt immer aus. ' +
      'Reduziert bliebe nur der Endknoten 1, deshalb bleibt die Zeichnung unverändert.')).toBeTruthy()
    expect(count('A')).toBe(1)
    expect(count('Rückgängig')).toBe(0)
  })

  it('Seitenleiste wie RBD und Fehlerbaum, Erklärungen nur als Tooltip (#134)', async () => {
    await openDuplicated()
    fireEvent.click(button('A'))
    const sections = [...document.querySelectorAll('.ft-side-column > *')].map(element => element.getAttribute('aria-label') ?? element.querySelector('h3')?.textContent)
    expect(sections).toEqual(['BDD-Palette', 'Knoten', 'Komponenteneigenschaften', 'Projektparameter', 'Reduktion'])
    expect(button('Reduzieren').title).toContain('Gleiche Teilbäume zusammenlegen')
    expect(screen.getByRole('combobox', { name: 'Komponente' }).title).toBe('Dieselbe Komponente kann an mehreren Knoten stehen.')
    expect(screen.queryByText(/Gleiche Teilbäume zusammenlegen/)).toBeNull()
    expect(screen.queryByText('Dieselbe Komponente kann an mehreren Knoten stehen.')).toBeNull()
  })
})
