import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import App from '../App'
import { createEmptyProject } from '../core'
import { appLogger } from '../debug/appLogger'

/** Anfang- und Ende-Element im Zuverlässigkeitsdiagramm, über die echte Oberfläche (#88). */

const originalElementFromPoint = document.elementFromPoint
afterEach(() => {
  document.elementFromPoint = originalElementFromPoint
  vi.restoreAllMocks()
})

const button = (name: string) => screen.getByRole('button', { name })
const query = (name: string) => screen.queryByRole('button', { name })
const palette = () => within(screen.getByRole('complementary', { name: 'Blockpalette' }))
/** Palette-Karte wie im Fehlerbaum (#90): Einfügen per Doppelklick oder Ziehen. */
const paletteItem = (label: string) => palette().getByText(label).closest('.ft-sidebar-item') as HTMLElement

function open() {
  render(<App />)
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
}

function connect(fromLabel: string, toLabel: string) {
  document.elementFromPoint = () => button('Eingang ' + toLabel)
  fireEvent.pointerDown(button('Ausgang ' + fromLabel), { button: 0, clientX: 10, clientY: 10 })
  fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
}

describe('Anfang und Ende im Zuverlässigkeitsdiagramm (#88)', () => {
  it('stehen in der Palette über bzw. unter dem Block', () => {
    open()
    const entries = [...screen.getByRole('complementary', { name: 'Blockpalette' }).querySelectorAll('.ft-sidebar-item')].map((entry) => entry.textContent)
    expect(entries.slice(0, 3)).toEqual(['Anfang', 'Block', 'Ende'])
  })

  it('zeigen ihre Aufschrift, haben nur den passenden Anschluss und kein Komponenten-Panel', () => {
    open()
    fireEvent.doubleClick(paletteItem('Anfang'))
    fireEvent.doubleClick(paletteItem('Ende'))
    expect(button('Anfang')).toHaveTextContent('Anfang')
    expect(button('Ausgang Anfang')).toBeInTheDocument()
    expect(query('Eingang Anfang')).not.toBeInTheDocument()
    expect(button('Eingang Ende')).toBeInTheDocument()
    expect(query('Ausgang Ende')).not.toBeInTheDocument()
    fireEvent.click(button('Anfang'))
    expect(button('Anfang')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('heading', { name: 'Komponente' })).not.toBeInTheDocument()
  })

  it('gibt es höchstens einmal: der Palette-Eintrag ist ausgegraut, bis man sie wieder löscht', () => {
    open()
    fireEvent.doubleClick(paletteItem('Anfang'))
    expect(paletteItem('Anfang')).toHaveAttribute('aria-disabled', 'true')
    expect(paletteItem('Ende')).not.toHaveAttribute('aria-disabled')
    fireEvent.doubleClick(paletteItem('Anfang'))
    expect(screen.getAllByRole('button', { name: 'Anfang' })).toHaveLength(1)
    fireEvent.click(button('Anfang'))
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(query('Anfang')).not.toBeInTheDocument()
    expect(paletteItem('Anfang')).not.toHaveAttribute('aria-disabled')
  })

  it('lassen sich aus der Palette auf die Fläche ziehen', () => {
    open()
    const payload = new Map<string, string>()
    const dataTransfer = {
      setData: (key: string, value: string) => payload.set(key, value),
      getData: (key: string) => payload.get(key) ?? '',
    }
    fireEvent.dragStart(paletteItem('Ende'), { dataTransfer })
    const drop = new MouseEvent('drop', { bubbles: true, clientX: 250, clientY: 130 })
    Object.defineProperty(drop, 'dataTransfer', { value: dataTransfer })
    fireEvent(screen.getByLabelText('Diagrammfläche'), drop)
    expect(button('Ende')).toBeInTheDocument()
    expect(paletteItem('Ende')).toHaveAttribute('aria-disabled', 'true')
  })

  it('verbietet die direkte Verbindung von Anfang und Ende', () => {
    open()
    fireEvent.doubleClick(paletteItem('Anfang'))
    fireEvent.doubleClick(paletteItem('Ende'))
    connect('Anfang', 'Ende')
    expect(screen.getByText(/Anfang und Ende können nicht direkt verbunden werden/)).toBeInTheDocument()
    expect(query('Anfang nach Ende')).not.toBeInTheDocument()
  })

  it('machen eine reine Parallelschaltung möglich, die als UND im Fehlerbaum ankommt', () => {
    open()
    fireEvent.doubleClick(screen.getByText('Block'))
    fireEvent.doubleClick(screen.getByText('Block'))
    fireEvent.doubleClick(paletteItem('Anfang'))
    fireEvent.doubleClick(paletteItem('Ende'))
    for (const block of ['Block 1', 'Block 2']) {
      connect('Anfang', block)
      connect(block, 'Ende')
    }
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(screen.queryByLabelText('Diagrammfläche')).not.toBeInTheDocument()
    expect(button('Element UND 1 auswählen')).toBeInTheDocument()
    expect(query('Element ODER 1 auswählen')).not.toBeInTheDocument()
    expect(query('Element Anfang auswählen')).not.toBeInTheDocument()
  })

  it('verhindert den Wechsel mit unverbundenem Anfang und nennt den Grund', () => {
    open()
    fireEvent.doubleClick(screen.getByText('Block'))
    fireEvent.doubleClick(paletteItem('Anfang'))
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(screen.getByLabelText('Diagrammfläche')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Der Anfang ist noch mit keinem Block verbunden.')
  })

  it('protokolliert das Anlegen ohne Komponentenidentität', () => {
    appLogger.setDebugEnabled(false)
    open()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Debug-Modus' }))
    const before = appLogger.getEntries().length
    fireEvent.doubleClick(paletteItem('Anfang'))
    expect(appLogger.getEntries().slice(before)).toEqual([
      expect.objectContaining({ action: 'rbd-block-created', componentIds: [], details: expect.objectContaining({ kind: 'START' }) }),
    ])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Debug-Modus' }))
  })

  it('verhindert den Wechsel bei einer importierten Datei mit zwei Anfängen (Codex-Review PR #89)', async () => {
    const project = createEmptyProject('Doppelt')
    project.components = { a: { id: 'a' as never, name: 'A', failureRate: 1e-4 } }
    project.diagrams.zuverlaessigkeitsdiagramm = {
      nodes: {
        s1: { id: 's1' as never, kind: 'START' },
        s2: { id: 's2' as never, kind: 'START' },
        a: { id: 'a' as never, kind: 'BLOCK', componentRef: 'a' as never },
        e: { id: 'e' as never, kind: 'END' },
      },
      edges: [
        { id: 'e1' as never, from: 's1' as never, to: 's2' as never },
        { id: 'e2' as never, from: 's2' as never, to: 'a' as never },
        { id: 'e3' as never, from: 'a' as never, to: 'e' as never },
      ],
      layout: { s1: { x: 32, y: 32 }, s2: { x: 222, y: 32 }, a: { x: 412, y: 32 }, e: { x: 602, y: 32 } },
      provenance: { origin: 'authored', stale: false },
    }
    const { container } = render(<App />)
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    const text = JSON.stringify(project)
    const file = new File([text], 'project.safety.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) })
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
    await screen.findByRole('button', { name: 'A' })
    // Wie in Codex' Reproduktion: einen weiteren Block als Zweig A -> Block -> Ende anschließen.
    fireEvent.doubleClick(screen.getByText('Block'))
    connect('A', 'Block 1')
    connect('Block 1', 'Ende')
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(screen.getByLabelText('Diagrammfläche')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Es gibt 2 Anfänge, erlaubt ist höchstens einer.')
  })
})

