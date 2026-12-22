import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import App from '../App'
import { BDD_NODE, BDD_ONE, BDD_ZERO, bddConnectError } from '../core/bdd/editor'
import { addEdge, addNode, emptyDiagram } from '../core/diagram'
import { asEdgeId, asNodeId } from '../core/ids'

/** BDD-Editor (#4), über die echte Oberfläche. */

const originalElementFromPoint = document.elementFromPoint
afterEach(() => {
  document.elementFromPoint = originalElementFromPoint
  vi.restoreAllMocks()
})

const button = (name: string) => screen.getByRole('button', { name })
const query = (name: string) => screen.queryByRole('button', { name })
const palette = () => within(screen.getByRole('complementary', { name: 'BDD-Palette' }))
const paletteItem = (label: string) => palette().getByText(label).closest('.ft-sidebar-item') as HTMLElement

function open() {
  render(<App />)
  fireEvent.click(button('Binary Decision Diagram'))
}

function connect(from: string, branch: 'funktioniert' | 'ausgefallen', to: string) {
  document.elementFromPoint = () => button('Eingang ' + to)
  fireEvent.pointerDown(button(`Ausgang ${branch} ${from}`), { button: 0, clientX: 10, clientY: 10 })
  fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
}

describe('BDD-Editor (#4)', () => {
  it('hat eine Palette wie der Fehlerbaum: Knoten, 0 und 1', () => {
    open()
    const entries = [...screen.getByRole('complementary', { name: 'BDD-Palette' }).querySelectorAll('.ft-sidebar-item')]
      .map(entry => entry.querySelector('span')?.textContent)
    expect(entries).toEqual(['Knoten', '0 (funktioniert)', '1 (ausgefallen)'])
    expect(paletteItem('Knoten')).toHaveAttribute('title', 'In das Feld ziehen oder doppelklicken')
    expect(screen.getByText('Knoten und Endknoten aus der Seitenleiste in dieses Feld ziehen.')).toBeInTheDocument()
  })

  it('fügt per Doppelklick ein; ein einfacher Klick fügt nichts ein', () => {
    open()
    fireEvent.click(paletteItem('Knoten'))
    expect(query('Ereignis 1')).not.toBeInTheDocument()
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.doubleClick(paletteItem('Knoten'))
    expect(button('Ereignis 1')).toBeInTheDocument()
    expect(button('Ereignis 2')).toBeInTheDocument()
  })

  it('Knoten haben einen Eingang und die Ausgänge funktioniert/ausgefallen, Endknoten nur einen Eingang', () => {
    open()
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.doubleClick(paletteItem('0 (funktioniert)'))
    expect(button('Eingang Ereignis 1')).toBeInTheDocument()
    expect(button('Ausgang funktioniert Ereignis 1')).toBeInTheDocument()
    expect(button('Ausgang ausgefallen Ereignis 1')).toBeInTheDocument()
    expect(button('Eingang 0')).toBeInTheDocument()
    expect(query('Ausgang funktioniert 0')).not.toBeInTheDocument()
    expect(query('Ausgang ausgefallen 0')).not.toBeInTheDocument()
  })

  it('gibt 0 und 1 je höchstens einmal; nach dem Löschen wieder verfügbar', () => {
    open()
    fireEvent.doubleClick(paletteItem('1 (ausgefallen)'))
    fireEvent.doubleClick(paletteItem('1 (ausgefallen)'))
    expect(screen.getAllByRole('button', { name: '1' })).toHaveLength(1)
    expect(paletteItem('1 (ausgefallen)')).toHaveAttribute('aria-disabled', 'true')
    expect(paletteItem('0 (funktioniert)')).not.toHaveAttribute('aria-disabled')
    fireEvent.click(button('1'))
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(query('1')).not.toBeInTheDocument()
    expect(paletteItem('1 (ausgefallen)')).not.toHaveAttribute('aria-disabled')
  })

  it('verbindet von oben nach unten, beschriftet und löscht Verbindungen', () => {
    open()
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.doubleClick(paletteItem('0 (funktioniert)'))
    fireEvent.doubleClick(paletteItem('1 (ausgefallen)'))
    connect('Ereignis 1', 'funktioniert', '0')
    connect('Ereignis 1', 'ausgefallen', '1')
    const low = button('Ereignis 1 funktioniert nach 0')
    const high = button('Ereignis 1 ausgefallen nach 1')
    expect(low).toHaveTextContent('funktioniert')
    expect(low.querySelector('.rbd-line')).toHaveClass('bdd-low')
    expect(high.querySelector('.rbd-line')).toHaveClass('bdd-high')
    fireEvent.click(low)
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(query('Ereignis 1 funktioniert nach 0')).not.toBeInTheDocument()
    expect(button('Ereignis 1 ausgefallen nach 1')).toBeInTheDocument()
  })

  it('verbindet auch vom Eingang aus zu einem Ausgang', () => {
    open()
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.doubleClick(paletteItem('1 (ausgefallen)'))
    document.elementFromPoint = () => button('Ausgang ausgefallen Ereignis 1')
    fireEvent.pointerDown(button('Eingang 1'), { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
    expect(button('Ereignis 1 ausgefallen nach 1')).toBeInTheDocument()
  })

  it('jeder Ausgang hat höchstens einen Nachfolger, mit Hinweis', () => {
    open()
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.doubleClick(paletteItem('0 (funktioniert)'))
    fireEvent.doubleClick(paletteItem('1 (ausgefallen)'))
    connect('Ereignis 1', 'funktioniert', '0')
    connect('Ereignis 1', 'funktioniert', '1')
    expect(query('Ereignis 1 funktioniert nach 1')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Der Ausgang „funktioniert“ ist schon verbunden.')
  })

  it('lehnt Kreise und Ausgang-zu-Ausgang ab', () => {
    open()
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.doubleClick(paletteItem('Knoten'))
    connect('Ereignis 1', 'ausgefallen', 'Ereignis 2')
    connect('Ereignis 2', 'funktioniert', 'Ereignis 1')
    expect(screen.getByRole('status')).toHaveTextContent('Diese Verbindung würde einen Kreis erzeugen.')
    document.elementFromPoint = () => button('Ausgang funktioniert Ereignis 2')
    fireEvent.pointerDown(button('Ausgang funktioniert Ereignis 1'), { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
    expect(screen.getByRole('status')).toHaveTextContent('Ein Ausgang kann nur mit einem Eingang verbunden werden.')
  })

  it('zeigt Komponente und Parameter; dieselbe Komponente kann an mehreren Knoten stehen', () => {
    open()
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.change(screen.getByLabelText('Komponentenname'), { target: { value: 'Pumpe' } })
    fireEvent.change(screen.getByLabelText('Ausfallrate λ (1/h)'), { target: { value: '0,001' } })
    fireEvent.submit(screen.getByRole('form', { name: 'Komponenteneigenschaften' }))
    expect(button('Pumpe')).toBeInTheDocument()
    fireEvent.click(button('Ereignis 1'))
    const select = within(screen.getByRole('region', { name: 'Knoten' })).getByRole('combobox')
    const pumpe = within(select).getByRole('option', { name: 'Pumpe' }) as HTMLOptionElement
    fireEvent.change(select, { target: { value: pumpe.value } })
    expect(screen.getAllByRole('button', { name: 'Pumpe' })).toHaveLength(2)
    expect(screen.getByLabelText('Komponentenname')).toHaveValue('Pumpe')
    expect(screen.getByLabelText('Ausfallrate λ (1/h)')).not.toHaveValue('')
  })

  it('Endknoten haben kein Komponenten-Panel', () => {
    open()
    fireEvent.doubleClick(paletteItem('0 (funktioniert)'))
    fireEvent.click(button('0'))
    expect(screen.queryByRole('heading', { name: 'Komponente' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Knoten' })).not.toBeInTheDocument()
  })

  it('lässt sich aus der Palette auf die Fläche ziehen', () => {
    open()
    const payload = new Map<string, string>()
    const dataTransfer = {
      setData: (key: string, value: string) => payload.set(key, value),
      getData: (key: string) => payload.get(key) ?? '',
    }
    fireEvent.dragStart(paletteItem('Knoten'), { dataTransfer })
    const drop = new MouseEvent('drop', { bubbles: true, clientX: 250, clientY: 130 })
    Object.defineProperty(drop, 'dataTransfer', { value: dataTransfer })
    fireEvent(screen.getByLabelText('Diagrammfläche'), drop)
    expect(button('Ereignis 1')).toBeInTheDocument()
  })

  it('bleibt beim Reiterwechsel erhalten', () => {
    open()
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.click(button('Fehlerbaumanalyse'))
    fireEvent.click(button('Binary Decision Diagram'))
    expect(button('Ereignis 1')).toBeInTheDocument()
  })
})

describe('bddConnectError (#4)', () => {
  const n = (id: string) => asNodeId(id)
  let diagram = emptyDiagram()
  diagram = addNode(diagram, { id: n('a'), kind: BDD_NODE }, { x: 0, y: 0 })
  diagram = addNode(diagram, { id: n('z'), kind: BDD_ZERO }, { x: 0, y: 100 })
  diagram = addNode(diagram, { id: n('o'), kind: BDD_ONE }, { x: 100, y: 100 })
  it('erlaubt beide Ausgänge zum selben Nachfolger (unreduziertes BDD)', () => {
    const one = addEdge(diagram, { id: asEdgeId('e1'), from: n('a'), to: n('o'), fromPort: 'high' })
    expect(bddConnectError(one, n('a'), 'low', n('o'))).toBeUndefined()
    expect(bddConnectError(one, n('a'), 'high', n('z'))).toMatch(/schon verbunden/)
  })
  it('Endknoten haben keinen Ausgang, Selbstverbindung ist verboten', () => {
    expect(bddConnectError(diagram, n('z'), 'low', n('o'))).toBe('Endknoten haben keinen Ausgang.')
    expect(bddConnectError(diagram, n('a'), 'low', n('a'))).toMatch(/sich selbst/)
  })
})
