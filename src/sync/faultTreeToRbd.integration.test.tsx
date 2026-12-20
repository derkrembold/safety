import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../App'
import { createEmptyProject, type Project } from '../core'
import { appLogger } from '../debug/appLogger'

/**
 * Konzept.md (#85), über die echte Oberfläche: Verlassen des Fehlerbaum-Reiters leitet
 * nach einer inhaltlichen Änderung das Zuverlässigkeitsdiagramm ab (mit Anfang und Ende),
 * ein unvollständiger Fehlerbaum lässt sich nicht verlassen, und ein unpassendes
 * Zuverlässigkeitsdiagramm wird erst nach Rückfrage überschrieben.
 */

const originalElementFromPoint = document.elementFromPoint
afterEach(() => {
  document.elementFromPoint = originalElementFromPoint
  vi.restoreAllMocks()
})

const button = (name: string) => screen.getByRole('button', { name })
const query = (name: string) => screen.queryByRole('button', { name })
const onFaultTreeTab = () => screen.queryByRole('region', { name: 'Fehlerbaum-Zeichenfläche' }) !== null

/** Fehlerbaum ODER(Sensor, Ventil, Pumpe), optional mit einem unabhängigen Zuverlässigkeitsdiagramm. */
function project(withIndependentRbd = false): Project {
  const result = createEmptyProject('Anlage')
  const names = ['Sensor', 'Ventil', 'Pumpe', 'Motor']
  result.components = Object.fromEntries(names.map((name) =>
    [name.toLowerCase(), { id: name.toLowerCase() as never, name, failureRate: 1e-4 }]))
  result.diagrams.fehlerbaum = {
    nodes: {
      top: { id: 'top' as never, kind: 'or', label: 'ODER 1' },
      ...Object.fromEntries(['Sensor', 'Ventil', 'Pumpe'].map((name) => [name, {
        id: name as never, kind: 'basicEvent', componentRef: name.toLowerCase() as never, label: name,
      }])),
    },
    edges: ['Sensor', 'Ventil', 'Pumpe'].map((name) => ({ id: `e-${name}` as never, from: 'top' as never, to: name as never })),
    layout: { top: { x: 200, y: 40 }, Sensor: { x: 40, y: 200 }, Ventil: { x: 200, y: 200 }, Pumpe: { x: 360, y: 200 } },
    provenance: { origin: 'authored', stale: false },
  }
  if (withIndependentRbd) {
    result.diagrams.zuverlaessigkeitsdiagramm = {
      nodes: { m: { id: 'm' as never, kind: 'BLOCK', componentRef: 'motor' as never } },
      edges: [], layout: { m: { x: 32, y: 32 } }, provenance: { origin: 'authored', stale: false },
    }
  }
  return result
}

async function importProject(value: Project) {
  const { container } = render(<App />)
  const text = JSON.stringify(value)
  const file = new File([text], 'anlage.safety.json', { type: 'application/json' })
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) })
  fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
  await screen.findByRole('button', { name: 'Element Sensor auswählen' })
}

function deleteElement(label: string) {
  fireEvent.pointerDown(button(`Element ${label} auswählen`), { button: 0, clientX: 0, clientY: 0 })
  fireEvent.pointerUp(window, { clientX: 0, clientY: 0 })
  fireEvent.keyDown(window, { key: 'Delete' })
}

describe('Reiterwechsel aus dem Fehlerbaum (#85)', () => {
  it('zeigt nach dem Wechsel das abgeleitete Zuverlässigkeitsdiagramm: ODER wird zur Serie mit Anfang und Ende', async () => {
    await importProject(project())
    deleteElement('Pumpe')
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    expect(onFaultTreeTab()).toBe(false)
    for (const connection of ['Anfang nach Sensor', 'Sensor nach Ventil', 'Ventil nach Ende']) {
      expect(button(connection)).toBeInTheDocument()
    }
    expect(query('Pumpe')).not.toBeInTheDocument()
  })

  it('verhindert den Wechsel bei unvollständigem Fehlerbaum und nennt, was fehlt', async () => {
    render(<App />)
    await userEvent.dblClick(screen.getByText('ODER-Verknüpfung'))
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    expect(onFaultTreeTab()).toBe(true)
    expect(screen.getByRole('alert')).toHaveTextContent('„ODER 1“ hat noch keinen Eingang.')
  })

  it('verhindert den Wechsel auch über die Befehlspalette', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.dblClick(screen.getByText('Standardeingang'))
    await user.dblClick(screen.getByText('Standardeingang'))
    await user.click(button('Befehle'))
    await user.click(screen.getByRole('option', { name: 'Zu „Zuverlässigkeitsdiagramm“ wechseln' }))
    expect(onFaultTreeTab()).toBe(true)
    expect(screen.getByRole('alert')).toHaveTextContent('„Eingang 1“ und „Eingang 2“ haben beide keinen Ausgang nach oben.')
  })

  it('lässt ein selbst gebautes Zuverlässigkeitsdiagramm samt Anordnung in Ruhe, wenn im Fehlerbaum nichts geändert wurde', () => {
    render(<App />)
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    fireEvent.doubleClick(screen.getByText('Block'))
    fireEvent.doubleClick(screen.getByText('Block'))
    document.elementFromPoint = () => button('Eingang Block 2')
    fireEvent.pointerDown(button('Ausgang Block 1'), { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
    const placed = button('Block 2').parentElement!.getAttribute('style')
    fireEvent.click(button('Fehlerbaumanalyse'))
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    expect(button('Block 2').parentElement!.getAttribute('style')).toBe(placed)
    expect(query('Anfang')).not.toBeInTheDocument()
  })

  it('protokolliert die Ableitung', async () => {
    await importProject(project())
    fireEvent.click(screen.getByRole('checkbox', { name: 'Debug-Modus' }))
    const before = appLogger.getEntries().length
    deleteElement('Pumpe')
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    expect(appLogger.getEntries().slice(before)).toContainEqual(expect.objectContaining({
      action: 'diagram-derived', details: expect.objectContaining({ from: 'fehlerbaum', to: 'zuverlaessigkeitsdiagramm' }),
    }))
    act(() => { appLogger.setDebugEnabled(false) })
  })
})

describe('Rückfrage vor dem Überschreiben des Zuverlässigkeitsdiagramms (#85)', () => {
  it('fragt nach und bleibt bei Ablehnung im Reiter; nach Zustimmung wird überschrieben', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await importProject(project(true))
    deleteElement('Pumpe')
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Das Zuverlässigkeitsdiagramm passt nicht zum Fehlerbaum'))
    expect(onFaultTreeTab()).toBe(true)
    confirm.mockReturnValue(true)
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    expect(onFaultTreeTab()).toBe(false)
    expect(query('Motor')).not.toBeInTheDocument()
    expect(button('Sensor nach Ventil')).toBeInTheDocument()
  })

  it('fragt nicht, wenn Import und Wechsel nichts ändern', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    await importProject(project(true))
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    expect(onFaultTreeTab()).toBe(false)
    expect(button('Motor')).toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('fragt nicht erneut, wenn das Zuverlässigkeitsdiagramm aus dem Fehlerbaum stammt', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    await importProject(project())
    deleteElement('Pumpe')
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    fireEvent.click(button('Fehlerbaumanalyse'))
    deleteElement('Ventil')
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    expect(onFaultTreeTab()).toBe(false)
    expect(confirm).not.toHaveBeenCalled()
    expect(button('Anfang nach Sensor')).toBeInTheDocument()
    expect(query('Ventil')).not.toBeInTheDocument()
  })

  it('lässt ein passendes Zuverlässigkeitsdiagramm in Ruhe, wenn ein Fehlerbaum mit älteren Elementtypen nur verschoben wird', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    const value = project()
    const legacyName: Record<string, string> = { basicEvent: 'standardeingang', or: 'oder' }
    const tree = value.diagrams.fehlerbaum!
    value.diagrams.fehlerbaum = {
      ...tree, nodes: Object.fromEntries(Object.values(tree.nodes).map(node => [node.id, { ...node, kind: legacyName[node.kind]! }])),
    }
    value.diagrams.zuverlaessigkeitsdiagramm = {
      nodes: Object.fromEntries(['sensor', 'ventil', 'pumpe'].map(id => [id, { id: id as never, kind: 'BLOCK', componentRef: id as never }])),
      edges: [{ id: 'e1' as never, from: 'sensor' as never, to: 'ventil' as never }, { id: 'e2' as never, from: 'ventil' as never, to: 'pumpe' as never }],
      layout: { sensor: { x: 32, y: 300 }, ventil: { x: 232, y: 300 }, pumpe: { x: 432, y: 300 } },
      provenance: { origin: 'authored', stale: false },
    }
    await importProject(value)
    fireEvent.pointerDown(button('Element Sensor auswählen'), { button: 0, clientX: 0, clientY: 0 })
    fireEvent.pointerMove(window, { clientX: 25, clientY: 15 })
    fireEvent.pointerUp(window, { clientX: 25, clientY: 15 })
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    expect(onFaultTreeTab()).toBe(false)
    expect(query('Anfang')).not.toBeInTheDocument()
    expect(button('Sensor nach Ventil')).toBeInTheDocument()
    expect(button('Pumpe').parentElement!.getAttribute('style')).toContain('left: 456px; top: 324px')
    expect(confirm).not.toHaveBeenCalled()
  })
})
