import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { createEmptyProject, type Project } from './project/types'
import { asEdgeId, asNodeId, buildBddFromDiagram, systemAvailability, systemReliability } from './core'
import { SENSOR, sharedSensorProject } from './core/fixtures'
import { appLogger } from './debug/appLogger'

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reject
    reader.readAsText(blob)
  })
}

const originalElementFromPoint = document.elementFromPoint
let downloads: Blob[]

beforeEach(() => {
  downloads = []
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn((blob: Blob) => { downloads.push(blob); return 'blob:test' }),
    revokeObjectURL: vi.fn(),
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})
afterEach(() => {
  document.elementFromPoint = originalElementFromPoint
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function exportProject(): Promise<Project> {
  fireEvent.click(screen.getByRole('button', { name: 'Projekt exportieren' }))
  return JSON.parse(await readBlob(downloads.at(-1)!))
}

function importText(container: HTMLElement, text: string) {
  const file = new File([text], 'project.safety.json', { type: 'application/json' })
  // jsdom's File does not implement text(); the real file input and importer are used.
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) })
  fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
}

function connect(container: HTMLElement) {
  const out = container.querySelector('[data-stub=out]')!
  const input = container.querySelector('[data-stub=in]')!
  document.elementFromPoint = () => input
  fireEvent.pointerDown(out, { button: 0, clientX: 10, clientY: 10 })
  fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
}

describe('project/editor integration', () => {
  it('keeps parameter editing and results connected after integrating #25 and #23', async () => {
    const { container } = render(<App />)
    importText(container, JSON.stringify(sharedSensorProject()))
    const sensors = await screen.findAllByRole('button', { name: 'Element Sensor auswählen' })
    fireEvent.click(screen.getByRole('button', { name: 'Berechnen' }))
    fireEvent.click(screen.getByText('Eingangsereignisse (3 Identitäten)'))
    fireEvent.keyDown(sensors[0], { key: 'Enter' })
    const componentForm = within(screen.getByRole('form', { name: 'Komponenteneigenschaften' }))
    fireEvent.change(componentForm.getByLabelText(/Ausfallrate/), { target: { value: '2,5e-5' } })
    fireEvent.click(componentForm.getByRole('button', { name: 'Übernehmen' }))
    expect(screen.getByText('Veraltet – Modell oder Parameter geändert.')).toBeInTheDocument()
    expect(within(screen.getByRole('table')).getByText('1,00000e-5')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Neu berechnen' }))
    expect(within(screen.getByRole('table')).getByText('2,50000e-5')).toBeInTheDocument()
    expect(screen.getByText('Berechnet für den angezeigten Modellstand.')).toBeInTheDocument()
    const parameters = within(screen.getByRole('form', { name: 'Projektparameter' }))
    fireEvent.change(parameters.getByLabelText(/Missionsdauer/), { target: { value: '1200' } })
    fireEvent.change(parameters.getByLabelText(/Prüfintervall/), { target: { value: '1000' } })
    fireEvent.click(parameters.getByRole('button', { name: 'Übernehmen' }))
    expect(screen.getByText('Veraltet – Modell oder Parameter geändert.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Neu berechnen' }))
    expect(screen.getByText(/Berechnet:/)).toHaveTextContent('Missionsdauer t = 1200 h · Prüfintervall τ = 1000 h')
    const saved = await exportProject()
    expect(saved.components[SENSOR].failureRate).toBe(2.5e-5)
    expect(saved.parameters).toEqual({ missionTimeHours: 1200, testIntervalHours: 1000 })
    expect(screen.getAllByRole('button', { name: 'Element Sensor auswählen' })).toHaveLength(2)
  })
  it('clears previous results on import even when a file has the same timestamps', async () => {
    const { container } = render(<App />)
    const p = sharedSensorProject()
    importText(container, JSON.stringify(p))
    await screen.findAllByText('Sensor')
    await userEvent.click(screen.getByRole('button', {name:'Berechnen'}))
    expect(screen.getByText('Berechnet für den angezeigten Modellstand.')).toBeInTheDocument()
    importText(container, JSON.stringify(p))
    await screen.findByText('Noch keine Berechnung.')
    expect(screen.queryByRole('heading',{name:'Systemwerte zur Missionsdauer'})).not.toBeInTheDocument()
  })
  it('roundtrips UI edits through the file buttons, a fresh App and the debug export', async () => {
    const user = userEvent.setup()
    const first = render(<App />)
    await user.dblClick(screen.getByText('Standardeingang'))
    await user.dblClick(screen.getByText('ODER-Verknüpfung'))
    await user.dblClick(screen.getByText('UND-Verknüpfung'))
    // Delete a node and ensure it cannot leak into either export.
    fireEvent.pointerDown(screen.getByText('UND 1').closest('g')!, { button: 0 })
    await user.keyboard('{Delete}')
    connect(first.container)
    expect(first.container.querySelectorAll('path.ft-connection')).toHaveLength(1)
    // Disconnect and reconnect using the actual editor controls.
    fireEvent.pointerDown(first.container.querySelector('.ft-connection-hit')!, { button: 0 })
    await user.keyboard('{Delete}')
    expect((await exportProject()).diagrams.fehlerbaum?.edges).toHaveLength(0)
    connect(first.container)
    await user.dblClick(screen.getByText('Eingang 1').closest('g')!)
    const label = screen.getByRole('textbox', { name: 'Elementbeschriftung bearbeiten' })
    await user.clear(label)
    await user.type(label, 'Sensor A{Enter}')
    fireEvent.pointerDown(screen.getByText('Sensor A').closest('g')!, {
      button: 0, clientX: 10, clientY: 10,
    })
    fireEvent.pointerMove(window, { clientX: 100, clientY: 140 })
    fireEvent.pointerMove(window, { clientX: 150, clientY: 180 })
    fireEvent.pointerUp(window)
    const saved = await exportProject()
    const diagram = saved.diagrams.fehlerbaum!
    expect(Object.values(diagram.nodes)).toHaveLength(2)
    expect(diagram.edges).toHaveLength(1)
    const sensor = Object.values(diagram.nodes).find((node) => node.label === 'Sensor A')!
    expect(diagram.layout[sensor.id]).toEqual({ x: 180, y: 210 })
    expect(saved.components[sensor.componentRef!]).toMatchObject({ failureRate: 0 })
    expect(sensor).not.toHaveProperty('failureRate')
    first.unmount()

    const second = render(<App />)
    // A successful import must replace an existing visible tree and its selection.
    await user.dblClick(screen.getByText('UND-Verknüpfung'))
    importText(second.container, JSON.stringify(saved))
    await screen.findByText('Sensor A')
    expect(screen.queryByText('UND 1')).not.toBeInTheDocument()
    expect(second.container.querySelectorAll('path.ft-connection')).toHaveLength(1)
    expect((await exportProject()).diagrams).toEqual(saved.diagrams)
    expect((await exportProject()).components).toEqual(saved.components)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Debug-Modus' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Projektstand einschließen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Debug-Log exportieren' }))
    const debug = JSON.parse(await readBlob(downloads.at(-1)!))
    expect(debug.projectState).toEqual(saved)

    // Editing after import must allocate distinct occurrence and component identities.
    await user.dblClick(screen.getByText('Standardeingang'))
    const extended = await exportProject()
    expect(Object.values(extended.diagrams.fehlerbaum!.nodes)).toHaveLength(3)
    expect(Object.keys(extended.components)).toHaveLength(2)
    expect(extended.diagrams.fehlerbaum!.nodes[sensor.id]).toEqual(sensor)
  })

  it('edits the shared registry and project times, then roundtrips them through the file controls', async () => {
    const original = sharedSensorProject()
    const diagram = original.diagrams.fehlerbaum!
    original.diagrams.fehlerbaum = {
      ...diagram,
      nodes: Object.fromEntries(Object.entries(diagram.nodes).map(([id, node]) => [
        id, node.componentRef === SENSOR ? { ...node, label: 'Sensor' } : node,
      ])),
    }
    const initial = render(<App />)
    importText(initial.container, JSON.stringify(original))
    const sensors = await screen.findAllByRole('button', { name: 'Element Sensor auswählen' })
    fireEvent.keyDown(sensors[0], { key: 'Enter' })
    const properties = within(screen.getByRole('form', { name: 'Komponenteneigenschaften' }))
    const failure = properties.getByLabelText(/Ausfallrate/)
    const repair = properties.getByLabelText(/Reparaturrate/)
    for (const invalid of ['-1', '0', 'NaN', 'Infinity', '1e309', '1,2.3', '1e-']) {
      fireEvent.change(failure, { target: { value: invalid } })
      fireEvent.click(properties.getByRole('button', { name: 'Übernehmen' }))
      expect(failure).toHaveAttribute('aria-invalid', 'true')
    }
    fireEvent.change(failure, { target: { value: '1e-5' } })
    fireEvent.change(repair, { target: { value: '0' } })
    fireEvent.click(properties.getByRole('button', { name: 'Übernehmen' }))
    expect(repair).toHaveAttribute('aria-invalid', 'true')
    expect((await exportProject()).components[SENSOR]).toEqual(original.components[SENSOR])
    fireEvent.change(failure, { target: { value: '8e-3' } })
    fireEvent.keyDown(failure, { key: 'Delete' })
    fireEvent.keyDown(failure, { key: 'Backspace' })
    expect(screen.getAllByRole('button', { name: 'Element Sensor auswählen' })).toHaveLength(2)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Element Valve A auswählen' }), { key: 'Enter' })
    expect(screen.getByLabelText('Komponentenname')).toHaveValue('Valve A')
    expect(screen.getByLabelText(/Ausfallrate/)).toHaveValue('0.00002')
    // A different occurrence of the same component must get its own fresh draft.
    fireEvent.keyDown(sensors[1], { key: ' ' })
    expect(screen.getByLabelText(/Ausfallrate/)).toHaveValue('0.00001')
    const selected = within(screen.getByRole('form', { name: 'Komponenteneigenschaften' }))
    fireEvent.change(selected.getByLabelText(/Ausfallrate/), { target: { value: '2,5e-5' } })
    fireEvent.change(selected.getByLabelText(/Reparaturrate/), { target: { value: '' } })
    fireEvent.change(selected.getByLabelText('Komponentenname'), { target: { value: 'Sensor neu' } })
    const log = vi.spyOn(appLogger, 'logAction')
    fireEvent.click(selected.getByRole('button', { name: 'Übernehmen' }))
    expect(log).toHaveBeenCalledWith('component-parameters-updated', {
      componentIds: [SENSOR], details: { name: 'Sensor neu', failureRate: 2.5e-5, repairRate: null },
    })
    const times = within(screen.getByRole('form', { name: 'Projektparameter' }))
    for (const value of ['0', '8.760', '8,760', '8 760']) {
      fireEvent.change(times.getByLabelText(/Missionsdauer/), { target: { value } })
      fireEvent.click(times.getByRole('button', { name: 'Übernehmen' }))
      expect(times.getByLabelText(/Missionsdauer/)).toHaveAttribute('aria-invalid', 'true')
    }
    expect((await exportProject()).parameters).toEqual(original.parameters)
    fireEvent.click(times.getByRole('button', { name: 'Abbrechen' }))
    expect(times.getByLabelText(/Missionsdauer/)).toHaveValue('8760')
    fireEvent.change(times.getByLabelText(/Missionsdauer/), { target: { value: '120,5' } })
    fireEvent.change(times.getByLabelText(/Prüfintervall/), { target: { value: '8,761e0' } })
    fireEvent.click(times.getByRole('button', { name: 'Übernehmen' }))
    expect(log).toHaveBeenCalledWith('project-parameters-updated', {
      details: { missionTimeHours: 120.5, testIntervalHours: 8.761 },
    })

    const saved = await exportProject()
    expect(saved.components[SENSOR]).toEqual({ id: SENSOR, name: 'Sensor neu', failureRate: 2.5e-5 })
    expect(saved.diagrams.fehlerbaum!.nodes['n-sensor-1']).toMatchObject({ label: 'Sensor neu', componentRef: SENSOR })
    expect(saved.diagrams.fehlerbaum!.nodes['n-sensor-2']).toMatchObject({ label: 'Sensor neu', componentRef: SENSOR })
    expect(saved.diagrams.fehlerbaum!.edges).toEqual(diagram.edges)
    expect(saved.diagrams.fehlerbaum!.layout).toEqual(diagram.layout)
    const bdd = buildBddFromDiagram(saved.diagrams.fehlerbaum!, saved.components)
    expect(systemReliability(bdd, saved.components, saved.parameters.missionTimeHours))
      .not.toBe(systemReliability(bdd, original.components, original.parameters.missionTimeHours))
    expect(() => systemAvailability(bdd, saved.components)).toThrow()

    initial.unmount()
    const reloaded = render(<App />)
    importText(reloaded.container, JSON.stringify(saved))
    const shared = await screen.findAllByRole('button', { name: 'Element Sensor neu auswählen' })
    fireEvent.keyDown(shared[0], { key: 'Enter' })
    expect(screen.getByLabelText(/Ausfallrate/)).toHaveValue('0.000025')
    expect(screen.getByLabelText(/Reparaturrate/)).toHaveValue('')
    expect(screen.getByLabelText(/Missionsdauer/)).toHaveValue('120.5')
    expect(screen.getByLabelText(/Prüfintervall/)).toHaveValue('8.761e+0')
    expect(await exportProject()).toEqual(saved)
  })

  it('renames a newly created node via its component name and explains a custom label', async () => {
    render(<App />)
    await userEvent.dblClick(screen.getByText('Standardeingang'))
    fireEvent.change(screen.getByLabelText('Komponentenname'), { target: { value: 'Sensor' } })
    fireEvent.change(screen.getByLabelText(/Ausfallrate/), { target: { value: '1e-6' } })
    const form = within(screen.getByRole('form', { name: 'Komponenteneigenschaften' }))
    fireEvent.click(form.getByRole('button', { name: 'Übernehmen' }))
    const node = screen.getByRole('button', { name: 'Element Sensor auswählen' })
    await userEvent.dblClick(node)
    const label = screen.getByRole('textbox', { name: 'Elementbeschriftung bearbeiten' })
    await userEvent.clear(label)
    await userEvent.type(label, 'Sensor links{Enter}')
    expect(form.getByText(/eigene Beschriftung „Sensor links“/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Komponentenname'), { target: { value: 'Sensor neu' } })
    fireEvent.click(form.getByRole('button', { name: 'Übernehmen' }))
    expect(screen.getByRole('button', { name: 'Element Sensor links auswählen' })).toBeInTheDocument()
    expect(form.getByLabelText('Komponentenname')).toHaveValue('Sensor neu')
  })

  it('saves incomplete trees and preserves the current tree on failed imports', async () => {
    const { container } = render(<App />)
    await userEvent.dblClick(screen.getByText('ODER-Verknüpfung'))
    const saved = await exportProject()
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    importText(container, '{')
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1))
    expect(await exportProject()).toEqual(saved)
    const invalid = structuredClone(saved)
    invalid.diagrams.fehlerbaum = {
      ...invalid.diagrams.fehlerbaum!,
      edges: [{ id: asEdgeId('bad'), from: asNodeId('missing'), to: asNodeId('missing') }],
    }
    importText(container, JSON.stringify(invalid))
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(2))
    expect(await exportProject()).toEqual(saved)
    importText(container, JSON.stringify(createEmptyProject('Leer')))
    await waitFor(() => expect(screen.queryByText('ODER 1')).not.toBeInTheDocument())
    expect((await exportProject()).name).toBe('Leer')
  })
})

/**
 * #53: the Zuverlässigkeitsdiagramm editor (#3) already saves into and restores from the
 * shared project model via the same generic `DiagramDocument`/`setDiagram`/
 * `serializeProject`/`parseProject` machinery the Fehlerbaum uses (nothing in that
 * pipeline special-cases a tab or a node kind) -- but, unlike the Fehlerbaum, that was
 * never actually exercised through the real file export/import path end to end. These
 * tests close that gap rather than changing production code.
 */
describe('Zuverlässigkeitsdiagramm project/export integration (#53)', () => {
  function connectRbd(fromLabel: string, toLabel: string) {
    const out = screen.getByRole('button', { name: 'Ausgang ' + fromLabel })
    const input = screen.getByRole('button', { name: 'Eingang ' + toLabel })
    document.elementFromPoint = () => input
    fireEvent.pointerDown(out, { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
  }

  it('saves blocks and connections into the project model with flow-direction edges, and restores them from a real exported file', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))
    connectRbd('Block 1', 'Block 2')

    const saved = await exportProject()
    const diagram = saved.diagrams.zuverlaessigkeitsdiagramm!
    expect(Object.keys(diagram.nodes)).toHaveLength(2)
    expect(diagram.edges).toHaveLength(1)
    const idOf = (label: string) => {
      const componentId = Object.values(saved.components).find((c) => c.name === label)!.id
      return Object.values(diagram.nodes).find((n) => n.componentRef === componentId)!.id
    }
    // Edge direction follows signal flow, start -> end (left -> right as drawn), the
    // opposite convention from the fault tree's gate -> input edges -- "Block 1" is the
    // connection's source (`from`), not its target, confirming #53's own note was
    // actually honoured by the real editor, not just by the adapter in #57.
    expect(diagram.edges[0]).toMatchObject({ from: idOf('Block 1'), to: idOf('Block 2') })

    const { container: reloaded } = render(<App />)
    importText(reloaded, JSON.stringify(saved))
    fireEvent.click(within(reloaded).getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
    await within(reloaded).findByRole('button', { name: 'Block 1' })
    expect(within(reloaded).getByRole('button', { name: 'Block 1 nach Block 2' })).toBeInTheDocument()
  })

  it('keeps a component identity shared between the Zuverlässigkeitsdiagramm and the Fehlerbaum as one registry entry through export and reimport', async () => {
    const shared = sharedSensorProject()
    shared.diagrams.zuverlaessigkeitsdiagramm = {
      nodes: { 'n-rbd-sensor': { id: asNodeId('n-rbd-sensor'), kind: 'BLOCK', componentRef: SENSOR } },
      edges: [],
      layout: { 'n-rbd-sensor': { x: 32, y: 32 } },
      provenance: { origin: 'authored', stale: false },
    }
    const { container } = render(<App />)
    importText(container, JSON.stringify(shared))
    await screen.findAllByRole('button', { name: 'Element Sensor auswählen' })

    const saved = await exportProject()
    // Still the three original identities (sensor, valve A, valve B) -- not a fourth,
    // independent copy of the sensor just because it is now also referenced from the
    // RBD diagram.
    expect(Object.keys(saved.components)).toHaveLength(3)
    const rbdNode = saved.diagrams.zuverlaessigkeitsdiagramm!.nodes['n-rbd-sensor']
    expect(rbdNode.componentRef).toBe(SENSOR)
    expect(Object.values(saved.diagrams.fehlerbaum!.nodes).filter((n) => n.componentRef === SENSOR)).toHaveLength(2)

    const { container: reloaded } = render(<App />)
    importText(reloaded, JSON.stringify(saved))
    fireEvent.click(within(reloaded).getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
    await within(reloaded).findByRole('button', { name: 'Sensor' })
    fireEvent.click(within(reloaded).getByRole('button', { name: 'Sensor' }))
    fireEvent.change(within(reloaded).getByLabelText('Ausfallrate λ (1/h)'), { target: { value: '0.00002' } })
    fireEvent.click(within(within(reloaded).getByRole('form', { name: 'Komponenteneigenschaften' })).getByRole('button', { name: 'Übernehmen' }))
    fireEvent.click(within(reloaded).getByRole('button', { name: 'Fehlerbaumanalyse' }))
    // Still the same identity after a real export/reimport roundtrip: a rate change made
    // from the RBD tab is visible in the Fehlerbaum tab, not stuck on a disconnected copy.
    await within(reloaded).findAllByRole('button', { name: 'Element Sensor auswählen' })
    fireEvent.pointerDown(within(reloaded).getAllByRole('button', { name: 'Element Sensor auswählen' })[0]!, { button: 0 })
    expect(within(reloaded).getByLabelText('Ausfallrate λ (1/h)')).toHaveValue('0.00002')
  })
})
