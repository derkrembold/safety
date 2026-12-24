import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import App from '../App'
import { BDD_NODE, BDD_ONE, BDD_ZERO, bddConnectError, bddMonotonicity } from '../core/bdd/editor'
import type { DiagramDocument } from '../core/diagram'

/** Komponente des Verstoßes, 'TOO_LARGE' bei Abbruch, sonst `undefined`. */
function bddMonotonicityViolation(diagram: DiagramDocument, maxNodes?: number) {
  const result = bddMonotonicity(diagram, maxNodes)
  return result.kind === 'violation' ? result.component : result.kind === 'tooLarge' ? 'TOO_LARGE' : undefined
}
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
/** Meldung auf der Fläche (`.ft-notice`), nicht der Status des Ergebnisbereichs. */
const notice = () => document.querySelector('.ft-notice') as HTMLElement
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

  it('verbindet von oben nach unten, unterscheidet die Zweige ohne Beschriftung und löscht Verbindungen', () => {
    open()
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.doubleClick(paletteItem('0 (funktioniert)'))
    fireEvent.doubleClick(paletteItem('1 (ausgefallen)'))
    connect('Ereignis 1', 'funktioniert', '0')
    connect('Ereignis 1', 'ausgefallen', '1')
    const low = button('Ereignis 1 funktioniert nach 0')
    const high = button('Ereignis 1 ausgefallen nach 1')
    // #127: keine Textbeschriftung an den Übergängen, die Linienart unterscheidet die Zweige.
    expect(low).toHaveTextContent('')
    expect(high).toHaveTextContent('')
    expect(low.querySelector('text')).toBeNull()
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
    expect(notice()).toHaveTextContent('Der Ausgang „funktioniert“ ist schon verbunden.')
  })

  it('lehnt Kreise und Ausgang-zu-Ausgang ab', () => {
    open()
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.doubleClick(paletteItem('Knoten'))
    connect('Ereignis 1', 'ausgefallen', 'Ereignis 2')
    connect('Ereignis 2', 'funktioniert', 'Ereignis 1')
    expect(notice()).toHaveTextContent('Diese Verbindung würde einen Kreis erzeugen.')
    document.elementFromPoint = () => button('Ausgang funktioniert Ereignis 2')
    fireEvent.pointerDown(button('Ausgang funktioniert Ereignis 1'), { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
    expect(notice()).toHaveTextContent('Ein Ausgang kann nur mit einem Eingang verbunden werden.')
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

describe('Monotonie und Platzierung (Codex-Review PR #98)', () => {
  it('lehnt „funktioniert“ → 1 und „ausgefallen“ → 0 ab, mit Komponentenname', () => {
    open()
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.doubleClick(paletteItem('0 (funktioniert)'))
    fireEvent.doubleClick(paletteItem('1 (ausgefallen)'))
    connect('Ereignis 1', 'funktioniert', '1')
    connect('Ereignis 1', 'ausgefallen', '0')
    expect(query('Ereignis 1 ausgefallen nach 0')).not.toBeInTheDocument()
    expect(notice()).toHaveTextContent('Das BDD wäre nicht monoton: Bei „Ereignis 1“')
    connect('Ereignis 1', 'ausgefallen', '1')
    expect(button('Ereignis 1 ausgefallen nach 1')).toBeInTheDocument()
  })

  it('erkennt die Negation auch über mehrere Knoten', () => {
    open()
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.doubleClick(paletteItem('0 (funktioniert)'))
    fireEvent.doubleClick(paletteItem('1 (ausgefallen)'))
    // Ereignis 1 funktioniert → Ereignis 2; Ereignis 2 ausgefallen → 1, funktioniert → 1;
    // dann wäre Ereignis 1 ausgefallen → 0 eine Negation.
    connect('Ereignis 1', 'funktioniert', 'Ereignis 2')
    connect('Ereignis 2', 'funktioniert', '1')
    connect('Ereignis 2', 'ausgefallen', '1')
    connect('Ereignis 1', 'ausgefallen', '0')
    expect(query('Ereignis 1 ausgefallen nach 0')).not.toBeInTheDocument()
    expect(notice()).toHaveTextContent('nicht monoton')
  })

  it('setzt einen per Doppelklick eingefügten Knoten auf einen freien Platz', () => {
    open()
    for (let i = 0; i < 3; i++) fireEvent.doubleClick(paletteItem('Knoten'))
    fireEvent.click(button('Ereignis 2'))
    fireEvent.keyDown(window, { key: 'Delete' })
    fireEvent.doubleClick(paletteItem('Knoten'))
    const spots = [...document.querySelectorAll<HTMLElement>('.bdd-node')].map(node => node.style.left + ',' + node.style.top)
    expect(spots).toHaveLength(3)
    expect(new Set(spots).size).toBe(3)
  })
})

describe('bddMonotonicityViolation (Codex-Review PR #98)', () => {
  const n = (id: string) => asNodeId(id)
  const c = (id: string) => id as never
  function bdd(nodes: [string, string, string?][], edges: [string, 'low' | 'high', string][]) {
    let diagram = emptyDiagram()
    for (const [id, kind, ref] of nodes) diagram = addNode(diagram, { id: n(id), kind, ...(ref ? { componentRef: c(ref) } : {}) }, { x: 0, y: 0 })
    edges.forEach(([from, port, to], i) => { diagram = addEdge(diagram, { id: asEdgeId('e' + i), from: n(from), to: n(to), fromPort: port }) })
    return diagram
  }
  const ends: [string, string][] = [['z', BDD_ZERO], ['o', BDD_ONE]]
  it('monoton: UND und ODER', () => {
    expect(bddMonotonicityViolation(bdd([['a', BDD_NODE, 'A'], ['b', BDD_NODE, 'B'], ...ends],
      [['a', 'low', 'z'], ['a', 'high', 'b'], ['b', 'low', 'z'], ['b', 'high', 'o']]))).toBeUndefined()
    expect(bddMonotonicityViolation(bdd([['a', BDD_NODE, 'A'], ['b', BDD_NODE, 'B'], ...ends],
      [['a', 'low', 'b'], ['a', 'high', 'o'], ['b', 'low', 'z'], ['b', 'high', 'o']]))).toBeUndefined()
  })
  it('nicht monoton: XOR, gefunden an einer Komponente', () => {
    const xor = bdd([['a', BDD_NODE, 'A'], ['b', BDD_NODE, 'B'], ['b2', BDD_NODE, 'B'], ...ends],
      [['a', 'low', 'b'], ['a', 'high', 'b2'], ['b', 'low', 'z'], ['b', 'high', 'o'], ['b2', 'low', 'o'], ['b2', 'high', 'z']])
    expect(bddMonotonicityViolation(xor)).toBeDefined()
  })
  it('prüft die Funktion, nicht jeden Knoten einzeln: unerreichbarer Zweig einer wiederholten Variable', () => {
    // a2 trägt dieselbe Komponente wie a und liegt unter „ausgefallen“. Für sich wäre
    // „funktioniert“ → 1, „ausgefallen“ → 0 eine Negation, der Zweig ist aber unerreichbar: f = 0.
    expect(bddMonotonicityViolation(bdd([['a', BDD_NODE, 'A'], ['a2', BDD_NODE, 'A'], ...ends],
      [['a', 'low', 'z'], ['a', 'high', 'a2'], ['a2', 'low', 'o'], ['a2', 'high', 'z']]))).toBeUndefined()
  })
  /** Codex-Fall: ¬X ∨ ∧ᵢ(Lᵢ ∨ Rᵢ), geordnet gezeichnet, 39 Knoten. */
  function codexCase(pairs: number, id: (side: 'L' | 'R', i: number) => string) {
    const nodes: [string, string, string?][] = [['x', BDD_NODE, 'X'], ...ends]
    const edges: [string, 'low' | 'high', string][] = [['x', 'low', 'o'], ['x', 'high', 'L0']]
    for (let i = 0; i < pairs; i++) {
      const next = i + 1 < pairs ? 'L' + (i + 1) : 'o'
      nodes.push(['L' + i, BDD_NODE, id('L', i)], ['R' + i, BDD_NODE, id('R', i)])
      edges.push(['L' + i, 'low', 'R' + i], ['L' + i, 'high', next], ['R' + i, 'low', 'z'], ['R' + i, 'high', next])
    }
    return bdd(nodes, edges)
  }
  const pad = (i: number) => String(i).padStart(2, '0')

  it('findet die Negation an X unabhängig davon, wie die Komponenten-IDs sortieren (Codex-Nachprüfung)', () => {
    expect(bddMonotonicityViolation(codexCase(18, (side, i) => (side === 'L' ? 'a' : 'b') + pad(i)))).toBe('X')
    expect(bddMonotonicityViolation(codexCase(18, (side, i) => 'p' + pad(i) + side))).toBe('X')
  })

  it('bleibt für ein geordnet gezeichnetes BDD so klein wie die Zeichnung', () => {
    // 37 Entscheidungen; dazu kommt je Komponente ein Hilfsknoten für die Variable selbst.
    // Mit der Reihenfolge nach Identität waren es über 100 000.
    expect(bddMonotonicityViolation(codexCase(18, (side, i) => (side === 'L' ? 'a' : 'b') + pad(i)), 2 * 37 + 2)).toBe('X')
  })

  it('bewahrt eine gezeichnete Ordnung, auch wenn ein Pfad Komponenten überspringt (Codex-Nachprüfung)', () => {
    // X: funktioniert → A = ∧ Lᵢ (überspringt alle Rᵢ), ausgefallen → B = ∧ (Lᵢ ∨ Rᵢ). A ⇒ B, also monoton.
    const nodes: [string, string, string?][] = [['x', BDD_NODE, 'X'], ...ends]
    const edges: [string, 'low' | 'high', string][] = [['x', 'low', 'A0'], ['x', 'high', 'L0']]
    for (let i = 0; i < 18; i++) {
      const nextA = i + 1 < 18 ? 'A' + (i + 1) : 'o', nextB = i + 1 < 18 ? 'L' + (i + 1) : 'o'
      nodes.push(['A' + i, BDD_NODE, 'a' + pad(i)], ['L' + i, BDD_NODE, 'a' + pad(i)], ['R' + i, BDD_NODE, 'b' + pad(i)])
      edges.push(['A' + i, 'low', 'z'], ['A' + i, 'high', nextA],
        ['L' + i, 'low', 'R' + i], ['L' + i, 'high', nextB], ['R' + i, 'low', 'z'], ['R' + i, 'high', nextB])
    }
    const diagram = bdd(nodes, edges)
    expect(Object.keys(diagram.nodes)).toHaveLength(57)
    expect(bddMonotonicity(diagram)).toEqual({ kind: 'monotone' })
    // Höchstens so groß wie die Zeichnung plus ein Hilfsknoten je Komponente.
    expect(bddMonotonicity(diagram, 2 + 55 + 37)).toEqual({ kind: 'monotone' })
    // Ein getrennter, unvollständiger Entwurf mit denselben Komponenten in umgekehrter
    // Reihenfolge darf die Prüfung nicht beeinflussen (zweite Codex-Nachprüfung).
    let withDraft = diagram
    const chain = [...Array.from({ length: 18 }, (_, i) => 'b' + pad(17 - i)), 'a00']
    chain.forEach((component, i) => {
      withDraft = addNode(withDraft, { id: n('d' + i), kind: BDD_NODE, componentRef: c(component) }, { x: 0, y: 0 })
    })
    for (let i = 0; i + 1 < chain.length; i++) {
      withDraft = addEdge(withDraft, { id: asEdgeId('d' + i), from: n('d' + i), to: n('d' + (i + 1)), fromPort: 'low' })
    }
    expect(bddMonotonicity(withDraft, 2 + 55 + 37)).toEqual({ kind: 'monotone' })
  })

  it('meldet einen Abbruch am Limit als eigenes Ergebnis, nicht als bestanden', () => {
    expect(bddMonotonicity(codexCase(18, (side, i) => (side === 'L' ? 'a' : 'b') + pad(i)), 10)).toEqual({ kind: 'tooLarge' })
  })

  it('überspringt eine Wurzel mit unbekanntem Knotentyp, ohne Fehler (Codex-Nachprüfung)', () => {
    const legacy = bdd([['a', BDD_NODE, 'A'], ['x', 'LEGACY_TERMINAL'], ...ends], [['a', 'low', 'z'], ['a', 'high', 'x']])
    expect(bddMonotonicity(legacy)).toEqual({ kind: 'monotone' })
  })

  it('unvollständige Teile werden nicht geprüft', () => {
    expect(bddMonotonicityViolation(bdd([['a', BDD_NODE, 'A'], ...ends], [['a', 'low', 'o']]))).toBeUndefined()
  })
  it('entspricht der Wahrheitstafel für 2000 zufällige BDDs mit bis zu 4 Variablen', () => {
    let state = 11
    const outcomes = { monotone: 0, not: 0 }
    const random = (k: number) => { state = (state * 1103515245 + 12345) % 2147483648; return Math.floor(state / 2147483648 * k) }
    for (let round = 0; round < 2000; round++) {
      const count = 1 + random(5)
      const vars = Array.from({ length: count }, () => 'V' + random(4))
      // Knoten i zeigt nur auf spätere Knoten oder Endknoten: kreisfrei, vollständig.
      const target = (i: number) => { const t = i + 1 + random(count - i + 1); return t >= count ? (t === count ? 'z' : 'o') : 'k' + t }
      const edges: [string, 'low' | 'high', string][] = []
      for (let i = 0; i < count; i++) edges.push(['k' + i, 'low', target(i)], ['k' + i, 'high', target(i)])
      const succ = new Map(edges.map(([f, p, t]) => [f + p, t]))
      const evaluate = (assignment: Record<string, boolean>, id = 'k0'): number => {
        if (id === 'z') return 0
        if (id === 'o') return 1
        const i = Number(id.slice(1))
        return evaluate(assignment, succ.get(id + (assignment[vars[i]!] ? 'high' : 'low'))!)
      }
      let monotone = true
      for (let mask = 0; mask < 16; mask++) for (let bit = 0; bit < 4; bit++) {
        if (mask & (1 << bit)) continue
        const at = (m: number) => Object.fromEntries([0, 1, 2, 3].map(j => ['V' + j, Boolean(m & (1 << j))]))
        if (evaluate(at(mask)) > evaluate(at(mask | (1 << bit)))) monotone = false
      }
      // Nur Wurzel k0 zählt; weitere Wurzeln (unerreichte Knoten) nicht mitprüfen.
      const reachable = new Set<string>()
      const walk = (id: string) => { if (reachable.has(id) || !id.startsWith('k')) return; reachable.add(id); walk(succ.get(id + 'low')!); walk(succ.get(id + 'high')!) }
      walk('k0')
      const only = bdd([...vars.flatMap((v, i) => reachable.has('k' + i) ? [['k' + i, BDD_NODE, v] as [string, string, string]] : []), ...ends],
        edges.filter(([f]) => reachable.has(f)))
      expect(bddMonotonicityViolation(only) === undefined).toBe(monotone)
      outcomes[monotone ? 'monotone' : 'not']++
    }
    // Beide Fälle kommen oft genug vor, damit der Vergleich etwas aussagt.
    expect(Math.min(outcomes.monotone, outcomes.not)).toBeGreaterThan(200)
  })
})
