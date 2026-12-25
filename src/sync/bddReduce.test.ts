import { describe, expect, it } from 'vitest'
import { BDD_NODE, BDD_ONE, BDD_ZERO, bddMonotonicity } from '../core/bdd/editor'
import type { DiagramDocument } from '../core/diagram'
import { reduceBddDiagram, reductionSummary } from './bddReduce'

/** Reduktion des gezeichneten BDD zum ROBDD (#101). */

type Branch = 'low' | 'high'
function bdd(nodes: [string, string, string?][], edges: [string, Branch, string][]): DiagramDocument {
  return {
    nodes: Object.fromEntries(nodes.map(([id, kind, ref]) => [id, { id: id as never, kind, ...(ref ? { componentRef: ref as never } : {}) }])),
    edges: edges.map(([from, fromPort, to], i) => ({ id: ('e' + i) as never, from: from as never, to: to as never, fromPort, toPort: 'top' })),
    layout: Object.fromEntries(nodes.map(([id], i) => [id, { x: 40 + 90 * i, y: 40 }])),
    annotations: { n: { id: 'n', text: 'Notiz', position: { x: 0, y: 0 } } },
    provenance: { origin: 'authored', stale: false },
  }
}
const ends: [string, string][] = [['z', BDD_ZERO], ['o', BDD_ONE]]
const names = ['A', 'B', 'C', 'D', 'E']
const registry = Object.fromEntries(names.map(id => [id, { id: id as never, name: id, failureRate: 1e-4 }]))

/** Wert der gezeichneten Funktion für eine Belegung (true = ausgefallen), von der Wurzel aus. */
function evaluate(diagram: DiagramDocument, failed: ReadonlySet<string>): 0 | 1 {
  const next = new Map(diagram.edges.map(edge => [`${edge.from}:${edge.fromPort}`, edge.to as string]))
  const hasParent = new Set(diagram.edges.map(edge => edge.to as string))
  let id = Object.values(diagram.nodes).find(node => node.kind === BDD_NODE && !hasParent.has(node.id))?.id as string | undefined
  id ??= Object.keys(diagram.nodes)[0]!
  for (;;) {
    const node: DiagramDocument['nodes'][string] = diagram.nodes[id]!
    if (node.kind === BDD_ZERO) return 0
    if (node.kind === BDD_ONE) return 1
    id = next.get(`${id}:${failed.has(node.componentRef!) ? 'high' : 'low'}`)!
  }
}
function truthTable(diagram: DiagramDocument): number[] {
  return Array.from({ length: 1 << names.length }, (_, mask) =>
    evaluate(diagram, new Set(names.filter((_, i) => mask & (1 << i)))))
}
const decisions = (diagram: DiagramDocument) => Object.values(diagram.nodes).filter(node => node.kind === BDD_NODE).length
function reduced(diagram: DiagramDocument) {
  const result = reduceBddDiagram(diagram, registry)
  if (result.kind !== 'reduced') throw new Error('erwartet reduziert, war ' + JSON.stringify(result))
  return result
}

/** A ∨ (B ∧ C), der B-C-Teil unter beiden Ausgängen eines überflüssigen Knotens D doppelt gezeichnet. */
const duplicated = () => bdd(
  [['a', BDD_NODE, 'A'], ['b1', BDD_NODE, 'B'], ['c1', BDD_NODE, 'C'], ['d', BDD_NODE, 'D'],
    ['b2', BDD_NODE, 'B'], ['c2', BDD_NODE, 'C'], ...ends],
  [['a', 'low', 'd'], ['a', 'high', 'o'],
    ['d', 'low', 'b1'], ['d', 'high', 'b2'],
    ['b1', 'low', 'z'], ['b1', 'high', 'c1'], ['c1', 'low', 'z'], ['c1', 'high', 'o'],
    ['b2', 'low', 'z'], ['b2', 'high', 'c2'], ['c2', 'low', 'z'], ['c2', 'high', 'o']])

describe('reduceBddDiagram (#101)', () => {
  it('legt gleiche Teilbäume zusammen: A ODER (B UND C) mit doppelt gezeichnetem B-C-Teil', () => {
    const drawn = duplicated()
    const result = reduced(drawn)
    // c2 = c1 und b2 = b1 zusammengelegt, danach führen beide Ausgänge von D zum selben Knoten: D entfernt.
    expect(result).toMatchObject({ merged: 2, removed: 1, before: 6, after: 3 })
    expect(result.reordered).toBeUndefined()
    expect(decisions(result.diagram)).toBe(3)
    expect(truthTable(result.diagram)).toEqual(truthTable(drawn))
    expect(reductionSummary(result, id => id)).toBe('Reduziert: 2 Knoten zusammengelegt, 1 überflüssiger Knoten entfernt. Jetzt 3 statt 6 Knoten.')
  })

  it('entfernt Knoten, deren beide Ausgänge zum selben Nachfolger führen', () => {
    const drawn = bdd([['a', BDD_NODE, 'A'], ['b', BDD_NODE, 'B'], ...ends],
      [['a', 'low', 'b'], ['a', 'high', 'b'], ['b', 'low', 'z'], ['b', 'high', 'o']])
    const result = reduced(drawn)
    expect(result).toMatchObject({ merged: 0, removed: 1, before: 2, after: 1 })
    expect(truthTable(result.diagram)).toEqual(truthTable(drawn))
  })

  it('das Ergebnis ist angeordnet: eine Zeile je Komponente, 0 und 1 unten, 0 links', () => {
    const result = reduced(duplicated())
    const { nodes, layout } = result.diagram
    const at = (kind: string, ref?: string) => layout[Object.values(nodes).find(node => node.kind === kind && node.componentRef === ref)!.id]!
    expect(at(BDD_NODE, 'A').y).toBeLessThan(at(BDD_NODE, 'B').y)
    expect(at(BDD_NODE, 'B').y).toBeLessThan(at(BDD_NODE, 'C').y)
    expect(at(BDD_NODE, 'C').y).toBeLessThan(at(BDD_ZERO).y)
    expect(at(BDD_ZERO).y).toBe(at(BDD_ONE).y)
    expect(at(BDD_ZERO).x).toBeLessThan(at(BDD_ONE).x)
    expect(result.diagram.routing).toBe('lanes')
    expect(result.diagram.annotations).toHaveProperty('n')
  })

  it('ordnet eine Zeichnung mit widersprüchlicher Reihenfolge um und nennt die neue Reihenfolge', () => {
    // A ∨ B unter beiden Ausgängen eines überflüssigen Knotens C, links mit A über B, rechts mit B über A.
    const drawn = bdd([['c', BDD_NODE, 'C'], ['a1', BDD_NODE, 'A'], ['b1', BDD_NODE, 'B'], ['b2', BDD_NODE, 'B'], ['a2', BDD_NODE, 'A'], ...ends],
      [['c', 'low', 'a1'], ['c', 'high', 'b2'],
        ['a1', 'low', 'b1'], ['a1', 'high', 'o'], ['b1', 'low', 'z'], ['b1', 'high', 'o'],
        ['b2', 'low', 'a2'], ['b2', 'high', 'o'], ['a2', 'low', 'z'], ['a2', 'high', 'o']])
    const result = reduced(drawn)
    expect(result.reordered).toEqual(['A', 'B'])
    expect(result.after).toBe(2)
    expect(truthTable(result.diagram)).toEqual(truthTable(drawn))
    expect(reductionSummary(result, id => id)).toBe('Reduziert. Jetzt 2 statt 5 Knoten. Die Komponenten stehen jetzt auf allen Pfaden in derselben Reihenfolge: A, B.')
  })

  it('meldet ein schon reduziertes BDD und lässt es unverändert', () => {
    expect(reduceBddDiagram(bdd([['a', BDD_NODE, 'A'], ['b', BDD_NODE, 'B'], ...ends],
      [['a', 'low', 'b'], ['a', 'high', 'o'], ['b', 'low', 'z'], ['b', 'high', 'o']]), registry)).toEqual({ kind: 'unchanged' })
  })

  it('eine konstante Funktion wird zu einem einzelnen Endknoten', () => {
    const result = reduced(bdd([['a', BDD_NODE, 'A'], ['b', BDD_NODE, 'B'], ...ends],
      [['a', 'low', 'b'], ['a', 'high', 'b'], ['b', 'low', 'o'], ['b', 'high', 'o']]))
    expect(Object.values(result.diagram.nodes).map(node => node.kind)).toEqual([BDD_ONE])
    expect(result.diagram.edges).toEqual([])
    expect(result).toMatchObject({ removed: 2, after: 0 })
  })

  it('verweigert unvollständige und nicht monotone BDDs mit der Meldung der Prüfung', () => {
    const open = reduceBddDiagram(bdd([['a', BDD_NODE, 'A'], ...ends], [['a', 'low', 'z']]), registry)
    expect(open).toEqual({ kind: 'error', message: 'Der Ausgang „ausgefallen“ von „A“ ist nicht verbunden.' })
    const negated = reduceBddDiagram(bdd([['a', BDD_NODE, 'A'], ...ends], [['a', 'low', 'o'], ['a', 'high', 'z']]), registry)
    expect(negated.kind).toBe('error')
  })

  it('erhält für 400 zufällige monotone BDDs die Funktion und liefert ein ROBDD', () => {
    let state = 101
    const random = (k: number) => { state = (state * 1103515245 + 12345) % 2147483648; return Math.floor(state / 2147483648 * k) }
    let checked = 0
    for (let round = 0; checked < 400 && round < 50000; round++) {
      const count = 2 + random(8)
      const vars = Array.from({ length: count }, () => names[random(names.length)]!)
      const target = (i: number) => { const t = i + 1 + random(count - i + 1); return t >= count ? (t === count ? 'z' : 'o') : 'k' + t }
      const edges: [string, Branch, string][] = []
      for (let i = 0; i < count; i++) edges.push(['k' + i, 'low', target(i)], ['k' + i, 'high', target(i)])
      // Nur von k0 aus erreichbare Knoten, damit es genau eine Wurzel gibt.
      const succ = new Map(edges.map(([f, p, t]) => [f + p, t]))
      const reachable = new Set<string>(), stack = ['k0']
      while (stack.length) {
        const id = stack.pop()!
        if (reachable.has(id) || !id.startsWith('k')) continue
        reachable.add(id)
        stack.push(succ.get(id + 'low')!, succ.get(id + 'high')!)
      }
      const drawn = bdd([...[...reachable].map((id): [string, string, string] => [id, BDD_NODE, vars[Number(id.slice(1))]!]), ...ends],
        edges.filter(([f]) => reachable.has(f)))
      if (bddMonotonicity(drawn).kind !== 'monotone') continue
      const result = reduceBddDiagram(drawn, registry)
      if (result.kind === 'unchanged') { checked++; continue }
      if (result.kind !== 'reduced') throw new Error(JSON.stringify(result))
      expect(truthTable(result.diagram)).toEqual(truthTable(drawn))
      // Ein ROBDD lässt sich nicht weiter reduzieren.
      if (result.after > 0) expect(reduceBddDiagram(result.diagram, registry)).toEqual({ kind: 'unchanged' })
      checked++
    }
    expect(checked).toBe(400)
  })
})
