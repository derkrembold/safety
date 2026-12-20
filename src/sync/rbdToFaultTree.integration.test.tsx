import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../App'
import { createEmptyProject } from '../core'
import { appLogger } from '../debug/appLogger'

/**
 * Konzept.md (#58), über die echte Oberfläche: Verlassen des Reiters Zuverlässigkeits-
 * diagramm leitet nach einer inhaltlichen Änderung den Fehlerbaum ab, ein unvollständiges
 * Diagramm lässt sich nicht verlassen, und ein unpassender Fehlerbaum wird erst nach
 * Rückfrage überschrieben.
 */

const originalElementFromPoint = document.elementFromPoint
afterEach(() => {
  document.elementFromPoint = originalElementFromPoint
  vi.restoreAllMocks()
})

const button = (name: string) => screen.getByRole('button', { name })
const onRbdTab = () => screen.queryByLabelText('Diagrammfläche') !== null

function connect(fromLabel: string, toLabel: string) {
  document.elementFromPoint = () => button('Eingang ' + toLabel)
  fireEvent.pointerDown(button('Ausgang ' + fromLabel), { button: 0, clientX: 10, clientY: 10 })
  fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
}

function openRbdWithBlocks(count: number) {
  render(<App />)
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  for (let i = 0; i < count; i++) fireEvent.doubleClick(screen.getByText('Block'))
}

function importText(container: HTMLElement, text: string) {
  const file = new File([text], 'project.safety.json', { type: 'application/json' })
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) })
  fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
}

describe('Reiterwechsel aus dem Zuverlässigkeitsdiagramm (#58)', () => {
  it('zeigt nach dem Wechsel den abgeleiteten Fehlerbaum: Serie wird zu ODER', () => {
    openRbdWithBlocks(2)
    connect('Block 1', 'Block 2')
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(onRbdTab()).toBe(false)
    expect(button('Element ODER 1 auswählen')).toBeInTheDocument()
    expect(button('Element Block 1 auswählen')).toBeInTheDocument()
    expect(button('Element Block 2 auswählen')).toBeInTheDocument()
  })

  it('verhindert den Wechsel bei unvollständigem Diagramm und nennt, was fehlt', () => {
    openRbdWithBlocks(2)
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(onRbdTab()).toBe(true)
    expect(screen.getByRole('alert')).toHaveTextContent('„Block 1“ und „Block 2“ haben beide keinen Eingang')
    // Nach dem Vervollständigen klappt es, und die Meldung verschwindet.
    connect('Block 1', 'Block 2')
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(onRbdTab()).toBe(false)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('verhindert den Wechsel auch über die Befehlspalette', async () => {
    const user = userEvent.setup()
    openRbdWithBlocks(2)
    await user.click(button('Befehle'))
    await user.click(screen.getByRole('option', { name: 'Zu „Fehlerbaumanalyse“ wechseln' }))
    expect(onRbdTab()).toBe(true)
    expect(screen.getByRole('alert')).toHaveTextContent('keinen Ausgang')
  })

  it('lässt einen Fehlerbaum unangetastet, wenn das nie angelegte Zuverlässigkeitsdiagramm nur angesehen wird', () => {
    // In einem neuen Projekt gibt es das Zuverlässigkeitsdiagramm noch gar nicht
    // (`undefined`). Das galt beim Verlassen als Änderung gegenüber einem leeren Diagramm,
    // die App wollte den Fehlerbaum durch einen leeren ersetzen und fragte nach.
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<App />)
    fireEvent.doubleClick(screen.getByText('Standardeingang'))
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(confirm).not.toHaveBeenCalled()
    expect(onRbdTab()).toBe(false)
    expect(button('Element Eingang 1 auswählen')).toBeInTheDocument()
  })

  it('lässt ein leeres Diagramm ohne Weiteres verlassen', () => {
    openRbdWithBlocks(0)
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(onRbdTab()).toBe(false)
  })

  it('lässt die Anordnung des Fehlerbaums in Ruhe, wenn im Zuverlässigkeitsdiagramm nur verschoben wurde', () => {
    openRbdWithBlocks(2)
    connect('Block 1', 'Block 2')
    fireEvent.click(button('Fehlerbaumanalyse'))
    // Im Fehlerbaum ODER 1 von Hand verschieben ...
    const oder = () => button('Element ODER 1 auswählen')
    fireEvent.pointerDown(oder(), { button: 0, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(window, { clientX: 400, clientY: 300 })
    fireEvent.pointerUp(window, { clientX: 400, clientY: 300 })
    const arranged = oder().getAttribute('transform')
    // ... dann im Zuverlässigkeitsdiagramm nur einen Block verschieben und zurück.
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    fireEvent.pointerDown(button('Block 1'), { button: 0, clientX: 32, clientY: 32 })
    fireEvent.pointerMove(window, { clientX: 132, clientY: 132 })
    fireEvent.pointerUp(window, { clientX: 132, clientY: 132 })
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(oder().getAttribute('transform')).toBe(arranged)
  })

  it('protokolliert Ableitung und verhinderten Wechsel', () => {
    appLogger.setDebugEnabled(true)
    const before = appLogger.getEntries().length
    openRbdWithBlocks(2)
    fireEvent.click(button('Fehlerbaumanalyse'))
    connect('Block 1', 'Block 2')
    fireEvent.click(button('Fehlerbaumanalyse'))
    const actions = appLogger.getEntries().slice(before).map((entry) => entry.action)
    expect(actions).toEqual(expect.arrayContaining(['tab-switch-blocked', 'diagram-derived']))
    expect(actions.indexOf('tab-switch-blocked')).toBeLessThan(actions.indexOf('diagram-derived'))
    // Innerhalb von act(): Der Debug-Schalter ist ein externer Store, den die App abonniert.
    act(() => { appLogger.setDebugEnabled(false) })
  })
})

describe('Import und Rückfrage vor dem Überschreiben (#58)', () => {
  /** Ein Projekt mit unabhängig gebautem Fehlerbaum (Pumpe) und Zuverlässigkeitsdiagramm (Sensor). */
  function independentProject() {
    const project = createEmptyProject('Unabhängig')
    project.components = {
      pumpe: { id: 'pumpe' as never, name: 'Pumpe', failureRate: 1e-4 },
      sensor: { id: 'sensor' as never, name: 'Sensor', failureRate: 1e-4 },
      ventil: { id: 'ventil' as never, name: 'Ventil', failureRate: 1e-4 },
    }
    project.diagrams.fehlerbaum = {
      nodes: { f1: { id: 'f1' as never, kind: 'basicEvent', componentRef: 'pumpe' as never, label: 'Pumpe' } },
      edges: [], layout: { f1: { x: 40, y: 40 } }, provenance: { origin: 'authored', stale: false },
    }
    project.diagrams.zuverlaessigkeitsdiagramm = {
      nodes: {
        r1: { id: 'r1' as never, kind: 'BLOCK', componentRef: 'sensor' as never },
        r2: { id: 'r2' as never, kind: 'BLOCK', componentRef: 'ventil' as never },
      },
      edges: [], layout: { r1: { x: 32, y: 32 }, r2: { x: 222, y: 32 } }, provenance: { origin: 'authored', stale: false },
    }
    return project
  }

  async function importIntoRbd() {
    const { container } = render(<App />)
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    importText(container, JSON.stringify(independentProject()))
    await screen.findByRole('button', { name: 'Sensor' })
  }

  it('ändert durch Import und Wechsel ohne Bearbeitung nichts, auch bei unvollständigem Diagramm', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    await importIntoRbd()
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(onRbdTab()).toBe(false)
    expect(button('Element Pumpe auswählen')).toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('fragt vor dem Überschreiben nach und bleibt bei Ablehnung im Reiter, ohne etwas zu ändern', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await importIntoRbd()
    connect('Sensor', 'Ventil')
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('überschrieben'))
    expect(onRbdTab()).toBe(true)
    // Der Fehlerbaum ist unverändert: erst nach Zustimmung wird überschrieben.
    confirm.mockReturnValue(true)
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(onRbdTab()).toBe(false)
    expect(screen.queryByRole('button', { name: 'Element Pumpe auswählen' })).not.toBeInTheDocument()
    const canvas = screen.getByRole('region', { name: 'Fehlerbaum-Zeichenfläche' })
    expect(within(canvas).getByRole('button', { name: 'Element Sensor auswählen' })).toBeInTheDocument()
    expect(within(canvas).getByRole('button', { name: 'Element Ventil auswählen' })).toBeInTheDocument()
  })

  it('fragt nicht erneut, wenn der Fehlerbaum aus dem Zuverlässigkeitsdiagramm stammt', () => {
    const confirm = vi.spyOn(window, 'confirm')
    openRbdWithBlocks(2)
    connect('Block 1', 'Block 2')
    fireEvent.click(button('Fehlerbaumanalyse'))
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    fireEvent.doubleClick(screen.getByText('Block'))
    connect('Block 2', 'Block 3')
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(onRbdTab()).toBe(false)
    expect(confirm).not.toHaveBeenCalled()
    expect(button('Element Block 3 auswählen')).toBeInTheDocument()
  })
})
