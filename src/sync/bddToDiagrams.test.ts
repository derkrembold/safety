import { describe, expect, it } from 'vitest'
import { createEmptyProject, type Project } from '../core'
import { bddFailureProbability, buildBddFromDiagram, buildBddFromRbdDiagram } from '../core/bdd'
import { BDD_NODE, BDD_ONE, BDD_ZERO, buildBddFromBddDiagram } from '../core/bdd/editor'
import type { DiagramDocument } from '../core/diagram'
import { bddSignature, deriveFromBdd, leaveBdd } from './bddToDiagrams'

/** Fehlerbaum und Zuverlässigkeitsdiagramm aus dem BDD ableiten (#100). */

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
/** Ventil ODER (Pumpe 1 UND Pumpe 2). */
const cooling = () => bdd([['a', BDD_NODE, 'v'], ['b', BDD_NODE, 'p1'], ['c', BDD_NODE, 'p2'], ...ends],
  [['a', 'low', 'b'], ['a', 'high', 'o'], ['b', 'low', 'z'], ['b', 'high', 'c'], ['c', 'low', 'z'], ['c', 'high', 'o']])

function project(diagram: DiagramDocument = cooling()): Project {
  const result = createEmptyProject('BDD')
  result.components = {
    v: { id: 'v' as never, name: 'Ventil', failureRate: 2e-5 },
    p1: { id: 'p1' as never, name: 'Pumpe 1', failureRate: 1e-4 },
    p2: { id: 'p2' as never, name: 'Pumpe 2', failureRate: 3e-4 },
  } as never
  result.diagrams.bdd = diagram
  return result
}

describe('deriveFromBdd (#100)', () => {
  it('leitet Ventil ODER (Pumpe 1 UND Pumpe 2) als Fehlerbaum und Zuverlässigkeitsdiagramm ab', () => {
    const value = project()
    const { fehlerbaum, zuverlaessigkeitsdiagramm } = deriveFromBdd(value.diagrams.bdd!, value.components, {})
    const kinds = (diagram: DiagramDocument) => Object.values(diagram.nodes).map(node => node.kind).sort()
    expect(kinds(fehlerbaum)).toEqual(['and', 'basicEvent', 'basicEvent', 'basicEvent', 'or'])
    expect(kinds(zuverlaessigkeitsdiagramm)).toEqual(['BLOCK', 'BLOCK', 'BLOCK', 'END', 'START'])
    expect(fehlerbaum.provenance).toEqual({ origin: 'derived', derivedFrom: 'bdd', stale: false })
    expect(zuverlaessigkeitsdiagramm.provenance).toEqual({ origin: 'derived', derivedFrom: 'bdd', stale: false })
  })

  it('beschreibt für 500 zufällige monotone BDDs dieselbe Funktion', () => {
    let state = 17
    const random = (k: number) => { state = (state * 1103515245 + 12345) % 2147483648; return Math.floor(state / 2147483648 * k) }
    const ids = ['V0', 'V1', 'V2', 'V3', 'V4']
    const registry = Object.fromEntries(ids.map(id => [id, { id: id as never, name: id, failureRate: 1e-4 }]))
    const q = new Map(ids.map((id, i) => [id as never, 0.05 + 0.13 * i]))
    let checked = 0
    for (let round = 0; checked < 500 && round < 20000; round++) {
      const count = 1 + random(7)
      const vars = Array.from({ length: count }, () => ids[random(5)]!)
      const target = (i: number) => { const t = i + 1 + random(count - i + 1); return t >= count ? (t === count ? 'z' : 'o') : 'k' + t }
      const edges: [string, Branch, string][] = []
      for (let i = 0; i < count; i++) edges.push(['k' + i, 'low', target(i)], ['k' + i, 'high', target(i)])
      const succ = new Map(edges.map(([f, p, t]) => [f + p, t]))
      const reachable = new Set<string>()
      const walk = (id: string) => { if (reachable.has(id) || !id.startsWith('k')) return; reachable.add(id); walk(succ.get(id + 'low')!); walk(succ.get(id + 'high')!) }
      walk('k0')
      const diagram = bdd([...vars.flatMap((v, i) => reachable.has('k' + i) ? [['k' + i, BDD_NODE, v] as [string, string, string]] : []), ...ends],
        edges.filter(([f]) => reachable.has(f)))
      let source
      try { source = buildBddFromBddDiagram(diagram, registry) } catch { continue } // nicht monoton
      if (source.root < 2) continue // konstant
      const { fehlerbaum, zuverlaessigkeitsdiagramm } = deriveFromBdd(diagram, registry, {})
      const expected = bddFailureProbability(source, q)
      expect(bddFailureProbability(buildBddFromDiagram(fehlerbaum, registry), q)).toBeCloseTo(expected, 12)
      expect(bddFailureProbability(buildBddFromRbdDiagram(zuverlaessigkeitsdiagramm, registry), q)).toBeCloseTo(expected, 12)
      checked++
    }
    expect(checked).toBe(500)
  })

  it('behält Kommentare auf den Zielflächen', () => {
    const value = project()
    const note = { id: 'n1', text: 'Notiz', position: { x: 0, y: 0 } }
    const previous = { fehlerbaum: { ...bdd([], []), annotations: [note] } as never }
    expect(deriveFromBdd(value.diagrams.bdd!, value.components, previous).fehlerbaum.annotations).toEqual([note])
  })
})

describe('leaveBdd (#100)', () => {
  it('tut nichts, wenn sich das BDD seit dem Betreten nicht geändert hat', () => {
    const value = project()
    expect(leaveBdd(value, value.diagrams.bdd).kind).toBe('unchanged')
  })

  it('zählt vertauschte Ausgänge als Änderung', () => {
    const value = project()
    const swapped = { ...value.diagrams.bdd!, edges: value.diagrams.bdd!.edges.map(edge => edge.from === 'b'
      ? { ...edge, fromPort: edge.fromPort === 'low' ? 'high' : 'low' } : edge) }
    expect(bddSignature(swapped)).not.toBe(bddSignature(value.diagrams.bdd))
  })

  it('leitet ohne Rückfrage ab, wenn Fehlerbaum und Zuverlässigkeitsdiagramm leer sind', () => {
    const result = leaveBdd(project(), undefined)
    expect(result.kind).toBe('derive')
    if (result.kind !== 'derive') return
    expect(result.confirm).toBeUndefined()
    expect(Object.keys(result.project.diagrams.fehlerbaum!.nodes)).toHaveLength(5)
    expect(Object.keys(result.project.diagrams.zuverlaessigkeitsdiagramm!.nodes)).toHaveLength(5)
  })

  it('sperrt ein geändertes, unvollständiges BDD mit konkreter Meldung', () => {
    const open = project(bdd([['a', BDD_NODE, 'v'], ...ends], [['a', 'low', 'z']]))
    expect(leaveBdd(open, undefined)).toEqual({ kind: 'blocked',
      message: 'Das BDD ist noch nicht vollständig. Der Ausgang „ausgefallen“ von „Ventil“ ist nicht verbunden.' })
  })

  it('sperrt ein BDD, das von keiner Komponente abhängt', () => {
    const constant = project(bdd([['a', BDD_NODE, 'v'], ...ends], [['a', 'low', 'o'], ['a', 'high', 'o']]))
    const result = leaveBdd(constant, undefined)
    expect(result.kind).toBe('blocked')
    expect(result.kind === 'blocked' && result.message).toContain('Das System fällt immer aus')
  })

  it('sperrt eine Negation auch ohne Änderung (#4)', () => {
    const negation = project(bdd([['a', BDD_NODE, 'v'], ...ends], [['a', 'low', 'o'], ['a', 'high', 'z']]))
    expect(leaveBdd(negation, negation.diagrams.bdd).kind).toBe('blocked')
  })

  it('fragt nach, bevor ein unabhängig erstellter Fehlerbaum überschrieben wird', () => {
    const value = project()
    const { fehlerbaum: other } = deriveFromBdd(bdd([['a', BDD_NODE, 'v'], ...ends], [['a', 'low', 'z'], ['a', 'high', 'o']]), value.components, {})
    value.diagrams.fehlerbaum = other
    const result = leaveBdd(value, undefined)
    expect(result.kind === 'derive' && result.confirm).toBe(
      'Der Fehlerbaum passt nicht zum BDD, er wurde unabhängig erstellt oder geändert. Er wird jetzt überschrieben. Fortfahren?')
  })

  it('fragt nicht, wenn beide Ziele aus dem BDD beim Betreten stammen', () => {
    const entered = project()
    const first = leaveBdd(entered, undefined)
    if (first.kind !== 'derive') throw new Error('erwartet: derive')
    // Jetzt eine Änderung im BDD: Pumpe 2 entfällt, Ventil ODER Pumpe 1.
    const changed = bdd([['a', BDD_NODE, 'v'], ['b', BDD_NODE, 'p1'], ...ends],
      [['a', 'low', 'b'], ['a', 'high', 'o'], ['b', 'low', 'z'], ['b', 'high', 'o']])
    const value = { ...first.project, diagrams: { ...first.project.diagrams, bdd: changed } }
    const result = leaveBdd(value, entered.diagrams.bdd)
    expect(result.kind).toBe('derive')
    expect(result.kind === 'derive' && result.confirm).toBeUndefined()
  })

  it('fragt nach, wenn der Fehlerbaum mehrere TOP-Elemente hat (Codex-Review PR #126)', () => {
    const onlyValve = bdd([['a', BDD_NODE, 'v'], ...ends], [['a', 'low', 'z'], ['a', 'high', 'o']])
    const value = project()
    // Zwei unverbundene Basisereignisse: Das erste allein beschreibt dieselbe Funktion wie das BDD beim Betreten.
    value.diagrams.fehlerbaum = {
      nodes: {
        t1: { id: 't1' as never, kind: 'basicEvent', componentRef: 'v' as never },
        t2: { id: 't2' as never, kind: 'basicEvent', componentRef: 'p1' as never },
      },
      edges: [], layout: {}, provenance: { origin: 'authored', stale: false },
    }
    const result = leaveBdd(value, onlyValve)
    expect(result.kind === 'derive' && result.confirm).toBe(
      'Der Fehlerbaum passt nicht zum BDD, er wurde unabhängig erstellt oder geändert. Er wird jetzt überschrieben. Fortfahren?')
  })

  it('fragt für beide Ziele gemeinsam', () => {
    const value = project()
    const { fehlerbaum, zuverlaessigkeitsdiagramm } = deriveFromBdd(bdd([['a', BDD_NODE, 'v'], ...ends], [['a', 'low', 'z'], ['a', 'high', 'o']]), value.components, {})
    value.diagrams.fehlerbaum = fehlerbaum
    value.diagrams.zuverlaessigkeitsdiagramm = zuverlaessigkeitsdiagramm
    // Betreten mit dem Kühlungs-BDD, dann geändert: beide Ziele passen nicht zum Stand beim Betreten.
    value.diagrams.bdd = bdd([['a', BDD_NODE, 'v'], ['b', BDD_NODE, 'p1'], ...ends],
      [['a', 'low', 'b'], ['a', 'high', 'o'], ['b', 'low', 'z'], ['b', 'high', 'o']])
    const result = leaveBdd(value, cooling())
    expect(result.kind === 'derive' && result.confirm).toBe(
      'Fehlerbaum und Zuverlässigkeitsdiagramm passen nicht zum BDD, sie wurden unabhängig erstellt oder geändert. Beide werden jetzt überschrieben. Fortfahren?')
  })
})
