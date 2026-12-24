import { describe, expect, it } from 'vitest'
import { createEmptyProject, type Project } from '../core'
import { bddFailureProbability } from '../core/bdd'
import { BDD_NODE, BDD_ONE, BDD_ZERO, buildBddFromBddDiagram } from '../core/bdd/editor'
import type { DiagramDocument } from '../core/diagram'
import { calculateResults, resultsKey } from './results'

/** Ergebnisse aus dem gezeichneten BDD (#99). */

type Branch = 'low' | 'high'
function bdd(nodes: [string, string, string?][], edges: [string, Branch, string][]): DiagramDocument {
  return {
    nodes: Object.fromEntries(nodes.map(([id, kind, ref]) => [id, { id: id as never, kind, ...(ref ? { componentRef: ref as never } : {}) }])),
    edges: edges.map(([from, fromPort, to], i) => ({ id: ('e' + i) as never, from: from as never, to: to as never, fromPort, toPort: 'top' })),
    layout: {},
    provenance: { origin: 'authored', stale: false },
  }
}
const ends: [string, string][] = [['z', BDD_ZERO], ['o', BDD_ONE]]

/** Ventil ODER (Pumpe 1 UND Pumpe 2), als Fehlerbaum und als BDD. */
function project(): Project {
  const result = createEmptyProject('Kühlung')
  result.components = {
    v: { id: 'v' as never, name: 'Ventil', failureRate: 2e-5, repairRate: 0.01 },
    p1: { id: 'p1' as never, name: 'Pumpe 1', failureRate: 1e-4, repairRate: 0.05 },
    p2: { id: 'p2' as never, name: 'Pumpe 2', failureRate: 3e-4, repairRate: 0.02 },
  } as never
  result.diagrams.fehlerbaum = {
    nodes: {
      top: { id: 'top' as never, kind: 'or' },
      und: { id: 'und' as never, kind: 'and' },
      v: { id: 'v' as never, kind: 'basicEvent', componentRef: 'v' as never },
      p1: { id: 'p1' as never, kind: 'basicEvent', componentRef: 'p1' as never },
      p2: { id: 'p2' as never, kind: 'basicEvent', componentRef: 'p2' as never },
    },
    edges: [['top', 'und'], ['top', 'v'], ['und', 'p1'], ['und', 'p2']].map(([from, to], i) => ({ id: ('f' + i) as never, from: from as never, to: to as never })),
    layout: {},
    provenance: { origin: 'authored', stale: false },
  }
  result.diagrams.bdd = bdd([['a', BDD_NODE, 'v'], ['b', BDD_NODE, 'p1'], ['c', BDD_NODE, 'p2'], ...ends],
    [['a', 'low', 'b'], ['a', 'high', 'o'], ['b', 'low', 'z'], ['b', 'high', 'c'], ['c', 'low', 'z'], ['c', 'high', 'o']])
  return result
}

describe('Ergebnisse aus dem BDD (#99)', () => {
  it('stimmen mit dem Fehlerbaum derselben Funktion überein', () => {
    const fromTree = calculateResults(project(), 'fehlerbaum')
    const fromBdd = calculateResults(project(), 'bdd')
    for (const key of ['reliability', 'failure', 'availability', 'unavailability', 'pfd'] as const) {
      expect(fromBdd[key].error).toBeUndefined()
      expect(fromBdd[key].value).toBeCloseTo(fromTree[key].value!, 14)
    }
    expect(fromBdd.cutSets).toEqual(fromTree.cutSets)
    expect(fromBdd.components.map(row => row.component.id)).toEqual(fromTree.components.map(row => row.component.id))
  })

  it('melden ein unvollständiges BDD verständlich', () => {
    const value = project()
    value.diagrams.bdd = { ...value.diagrams.bdd!, edges: value.diagrams.bdd!.edges.filter(edge => !(edge.from === 'c' && edge.fromPort === 'high')) }
    expect(() => calculateResults(value, 'bdd')).toThrow('BDD unvollständig oder ungültig: Der Ausgang „ausgefallen“ von „Pumpe 2“ ist nicht verbunden.')
  })

  it('verlangen genau einen obersten Knoten', () => {
    const value = project()
    value.diagrams.bdd = { ...value.diagrams.bdd!, edges: [
      ...value.diagrams.bdd!.edges.filter(edge => !(edge.from === 'a' && edge.fromPort === 'low')),
      { id: 'x' as never, from: 'a' as never, to: 'z' as never, fromPort: 'low', toPort: 'top' },
    ] }
    expect(() => calculateResults(value, 'bdd')).toThrow('Es gibt mehrere oberste Knoten („Ventil“, „Pumpe 1“). Ein BDD braucht genau einen.')
  })

  it('lehnen ein leeres und ein nicht monotones BDD ab', () => {
    const empty = project()
    empty.diagrams.bdd = bdd([], [])
    expect(() => calculateResults(empty, 'bdd')).toThrow('Das BDD ist leer.')
    const negation = project()
    negation.diagrams.bdd = bdd([['a', BDD_NODE, 'v'], ...ends], [['a', 'low', 'o'], ['a', 'high', 'z']])
    expect(() => calculateResults(negation, 'bdd')).toThrow('Das BDD wäre nicht monoton: Bei „Ventil“')
  })

  it('werden veraltet, wenn nur die Ausgänge vertauscht werden', () => {
    const before = project()
    const after = project()
    after.diagrams.bdd = { ...after.diagrams.bdd!, edges: after.diagrams.bdd!.edges.map(edge => edge.from === 'b'
      ? { ...edge, fromPort: edge.fromPort === 'low' ? 'high' : 'low' } : edge) }
    expect(resultsKey(after, 'bdd')).not.toBe(resultsKey(before, 'bdd'))
  })

  it('Ausfallwahrscheinlichkeit entspricht der Wahrheitstafel für 1000 zufällige monotone BDDs', () => {
    let state = 5
    const random = (k: number) => { state = (state * 1103515245 + 12345) % 2147483648; return Math.floor(state / 2147483648 * k) }
    const q: Record<string, number> = { V0: 0.1, V1: 0.25, V2: 0.4, V3: 0.05 }
    const registry = Object.fromEntries(Object.keys(q).map(id => [id, { id: id as never, name: id, failureRate: 1 }]))
    let checked = 0
    for (let round = 0; checked < 1000 && round < 20000; round++) {
      const count = 1 + random(6)
      const vars = Array.from({ length: count }, () => 'V' + random(4))
      const target = (i: number) => { const t = i + 1 + random(count - i + 1); return t >= count ? (t === count ? 'z' : 'o') : 'k' + t }
      const edges: [string, Branch, string][] = []
      for (let i = 0; i < count; i++) edges.push(['k' + i, 'low', target(i)], ['k' + i, 'high', target(i)])
      const succ = new Map(edges.map(([f, p, t]) => [f + p, t]))
      const reachable = new Set<string>()
      const walk = (id: string) => { if (reachable.has(id) || !id.startsWith('k')) return; reachable.add(id); walk(succ.get(id + 'low')!); walk(succ.get(id + 'high')!) }
      walk('k0')
      const diagram = bdd([...vars.flatMap((v, i) => reachable.has('k' + i) ? [['k' + i, BDD_NODE, v] as [string, string, string]] : []), ...ends],
        edges.filter(([f]) => reachable.has(f)))
      let built
      try { built = buildBddFromBddDiagram(diagram, registry) } catch { continue } // nicht monoton
      const evaluate = (failed: Set<string>, id = 'k0'): number => id === 'z' ? 0 : id === 'o' ? 1
        : evaluate(failed, succ.get(id + (failed.has(vars[Number(id.slice(1))]!) ? 'high' : 'low'))!)
      let expected = 0
      for (let mask = 0; mask < 16; mask++) {
        const failed = new Set(Object.keys(q).filter((_, j) => mask & (1 << j)))
        const weight = Object.keys(q).reduce((w, id) => w * (failed.has(id) ? q[id]! : 1 - q[id]!), 1)
        expected += weight * evaluate(failed)
      }
      expect(bddFailureProbability(built, new Map(Object.entries(q) as never))).toBeCloseTo(expected, 12)
      checked++
    }
    expect(checked).toBe(1000)
  })
})

describe('Ungültige BDDs aus Dateien (Codex-Review PR #102)', () => {
  const registry = { a: { id: 'a' as never, name: 'A', failureRate: 1e-4 }, b: { id: 'b' as never, name: 'B', failureRate: 1e-4 }, c: { id: 'c' as never, name: 'C', failureRate: 1e-4 } }
  it('lehnt einen mehrfach belegten Ausgang ab, unabhängig von der Kantenreihenfolge', () => {
    for (const order of [['z', 'o'], ['o', 'z']]) {
      const diagram = bdd([['k', BDD_NODE, 'a'], ...ends], [['k', 'low', 'z'], ['k', 'high', order[0]!], ['k', 'high', order[1]!]])
      expect(() => buildBddFromBddDiagram(diagram, registry)).toThrow('Der Ausgang „ausgefallen“ von „A“ ist mehrfach verbunden.')
    }
  })
  it('lehnt einen getrennten Kreis ab', () => {
    const diagram = bdd([['ka', BDD_NODE, 'a'], ['kb', BDD_NODE, 'b'], ['kc', BDD_NODE, 'c'], ...ends],
      [['ka', 'low', 'z'], ['ka', 'high', 'o'], ['kb', 'low', 'z'], ['kb', 'high', 'kc'], ['kc', 'low', 'z'], ['kc', 'high', 'kb']])
    expect(() => buildBddFromBddDiagram(diagram, registry)).toThrow('Das BDD enthält einen Kreis.')
  })
  it('lehnt eine Verbindung aus einem Endknoten ab (sonst hinge kb an keiner Wurzel)', () => {
    const diagram = bdd([['ka', BDD_NODE, 'a'], ['kb', BDD_NODE, 'b'], ...ends],
      [['ka', 'low', 'z'], ['ka', 'high', 'o'], ['kb', 'low', 'z'], ['kb', 'high', 'o'], ['z', 'low', 'kb']])
    expect(() => buildBddFromBddDiagram(diagram, registry)).toThrow('Ein Endknoten hat eine ausgehende Verbindung.')
  })
  it('lehnt eine Verbindung ohne gültigen Ausgang ab', () => {
    const diagram = bdd([['ka', BDD_NODE, 'a'], ...ends], [['ka', 'low', 'z'], ['ka', 'high', 'o'], ['ka', 'side' as Branch, 'o']])
    expect(() => buildBddFromBddDiagram(diagram, registry)).toThrow('Eine Verbindung von „A“ hat keinen gültigen Ausgang.')
  })
})
