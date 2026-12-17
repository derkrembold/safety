import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { appLogger } from '../debug/appLogger'
import type { LogEntry } from '../debug/logger'
import { asComponentId, asNodeId, createEmptyProject } from '../core'

/**
 * Fachliche Protokollierung im Zuverlässigkeitsdiagramm-Editor (#54), analog zu
 * `src/fehlerbaum/logging.integration.test.tsx` (#16/#30) -- dasselbe `appLogger`,
 * dieselbe Erwartung: nur abgeschlossene fachliche Aktionen, keine rohen Zeiger-/
 * Tastaturereignisse, mit den zur Reproduktion nötigen Details.
 */

const originalElementFromPoint = document.elementFromPoint
let baseline: number
let downloads: Blob[]

beforeEach(() => {
  appLogger.setDebugEnabled(false)
  baseline = appLogger.getEntries().length
  downloads = []
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn((blob: Blob) => { downloads.push(blob); return 'blob:log' }),
    revokeObjectURL: vi.fn(),
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  appLogger.setDebugEnabled(false)
  document.elementFromPoint = originalElementFromPoint
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function entries() { return appLogger.getEntries().slice(baseline) }

function connectRbd(fromLabel: string, toLabel: string) {
  const out = screen.getByRole('button', { name: 'Ausgang ' + fromLabel })
  const input = screen.getByRole('button', { name: 'Eingang ' + toLabel })
  document.elementFromPoint = () => input
  fireEvent.pointerDown(out, { button: 0, clientX: 10, clientY: 10 })
  fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
}

async function downloadLog() {
  fireEvent.click(screen.getByRole('button', { name: 'Debug-Log exportieren' }))
  const text = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reject
    reader.readAsText(downloads.at(-1)!)
  })
  return JSON.parse(text) as { entries: LogEntry[] }
}

function importProject(container: HTMLElement, project: ReturnType<typeof createEmptyProject>) {
  const text = JSON.stringify(project)
  const file = new File([text], 'test.safety.json', { type: 'application/json' })
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) })
  fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
}

describe('Zuverlässigkeitsdiagramm-Editor: fachliche Protokollierung (#54)', () => {
  it('logs created/connected/moved/disconnected/deleted with the details a regression test would need', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Debug-Modus' }))
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))
    connectRbd('Block 1', 'Block 2')
    const block1 = screen.getByRole('button', { name: 'Block 1' })
    fireEvent.pointerDown(block1, { button: 0, clientX: 10, clientY: 10 })
    for (let i = 1; i <= 20; i++) fireEvent.pointerMove(window, { clientX: 10 + i, clientY: 10 + i })
    expect(entries().some((entry) => entry.action === 'rbd-block-moved')).toBe(false)
    fireEvent.pointerUp(window, { clientX: 30, clientY: 30 })
    fireEvent.click(screen.getByRole('button', { name: 'Block 1 nach Block 2' }))
    fireEvent.keyDown(window, { key: 'Delete' })
    connectRbd('Block 1', 'Block 2')
    fireEvent.click(screen.getByRole('button', { name: 'Block 2' }))
    fireEvent.keyDown(window, { key: 'Delete' })

    const exported = await downloadLog()
    const logged = exported.entries.slice(baseline)
    expect(logged.map((entry) => entry.action)).toEqual([
      'rbd-block-created', 'rbd-block-created', 'rbd-connected', 'rbd-block-moved',
      'rbd-disconnected', 'rbd-connected', 'rbd-block-deleted',
    ])
    expect(logged.every((entry) => !Number.isNaN(Date.parse(entry.timestamp)))).toBe(true)
    expect(logged[0].details).toMatchObject({ kind: 'BLOCK', position: { x: 32, y: 32 } })
    expect(logged[1].details).toMatchObject({ kind: 'BLOCK', position: { x: 222, y: 32 } })
    const block1Id = logged[0].nodeIds![0]!, block2Id = logged[1].nodeIds![0]!
    expect(logged[2]).toMatchObject({ nodeIds: [block1Id, block2Id], details: { from: block1Id, to: block2Id } })
    expect(logged[3]).toMatchObject({ nodeIds: [block1Id], details: { position: { x: 52, y: 52 } } })
    expect(logged[4]).toMatchObject({ nodeIds: [block1Id, block2Id], details: { from: block1Id, to: block2Id } })
    expect(logged[5]).toMatchObject({ nodeIds: [block1Id, block2Id], details: { from: block1Id, to: block2Id } })
    // Löschen von Block 2: Identität sagt schon alles, keine details -- wie im Fehlerbaum.
    expect(logged[6]).toMatchObject({ nodeIds: [block2Id, block1Id] })
    expect(logged[6].details).toBeUndefined()
    for (const entry of logged) expect(entry.componentIds!.length).toBeGreaterThan(0)
  })

  it('does not log rejected connections, cancelled/no-op moves or raw pointer events as successes', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Debug-Modus' }))
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))
    const before = entries().length
    const out = screen.getByRole('button', { name: 'Ausgang Block 1' })
    document.elementFromPoint = () => null
    fireEvent.pointerDown(out, { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 20 }) // Kein Ziel getroffen.
    fireEvent.pointerDown(out, { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerCancel(window) // Abgebrochen.
    const block1 = screen.getByRole('button', { name: 'Block 1' })
    fireEvent.pointerDown(block1, { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(window, { clientX: 30, clientY: 30 })
    fireEvent.pointerUp(window, { clientX: 10, clientY: 10 }) // Zurück zur Startposition.
    expect(entries()).toHaveLength(before)
    connectRbd('Block 1', 'Block 2')
    const connected = entries().length
    connectRbd('Block 1', 'Block 2') // Bereits verbunden.
    connectRbd('Block 1', 'Block 1') // Gleicher Block.
    expect(entries()).toHaveLength(connected)
  })

  it('stores no ordinary RBD actions with debugging disabled', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))
    connectRbd('Block 1', 'Block 2')
    fireEvent.click(screen.getByRole('button', { name: 'Block 1 nach Block 2' }))
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(entries()).toEqual([])
  })

  it('keeps two blocks sharing one component identity distinguishable while logging the shared identity once per action', async () => {
    const project = createEmptyProject('Shared')
    const ref = asComponentId('shared-block')
    project.components = { [ref]: { id: ref, name: 'Shared', failureRate: 0.001 } }
    project.diagrams.zuverlaessigkeitsdiagramm = {
      nodes: {
        first: { id: asNodeId('first'), kind: 'BLOCK', componentRef: ref },
        second: { id: asNodeId('second'), kind: 'BLOCK', componentRef: ref },
        third: { id: asNodeId('third'), kind: 'BLOCK', componentRef: ref },
      },
      edges: [],
      layout: { first: { x: 32, y: 32 }, second: { x: 222, y: 32 }, third: { x: 412, y: 32 } },
      provenance: { origin: 'authored', stale: false },
    }
    const { container } = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
    importProject(container, project)
    await screen.findAllByRole('button', { name: 'Ausgang Shared' })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Debug-Modus' }))
    const outs = screen.getAllByRole('button', { name: 'Ausgang Shared' })
    const ins = screen.getAllByRole('button', { name: 'Eingang Shared' })
    document.elementFromPoint = () => ins[1]!
    fireEvent.pointerDown(outs[0]!, { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
    document.elementFromPoint = () => ins[2]!
    fireEvent.pointerDown(outs[1]!, { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
    expect(entries()).toEqual([
      expect.objectContaining({ action: 'rbd-connected', nodeIds: ['first', 'second'], componentIds: [ref] }),
      expect.objectContaining({ action: 'rbd-connected', nodeIds: ['second', 'third'], componentIds: [ref] }),
    ])
  })
})
