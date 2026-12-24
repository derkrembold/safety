import { describe, expect, it } from 'vitest'
import { createEmptyProject, type ComponentDefinition, type Project } from '../core'
import { bddFailureProbability, buildBddFromDiagram, buildBddFromRbdDiagram } from '../core/bdd'
import { BDD_NODE, BDD_ONE, BDD_ZERO, bddEdgeCurve, bddInput, bddMonotonicity, bddOutput, bddSizeOf, buildBddFromBddDiagram } from '../core/bdd/editor'
import { sampleEdge } from '../shared/rbdGeometry'
import { emptyDiagram, type DiagramDocument } from '../core/diagram'
import { asComponentId, asEdgeId, asNodeId, type ComponentId } from '../core/ids'
import type { GateTree } from '../core/logic/factor'
import { overwriteConfirm } from './bddFunction'
import { leaveBdd } from './bddToDiagrams'
import { deriveRbd, leaveFaultTree } from './faultTreeToRbd'
import { faultTreeFromGateTree, leaveRbd } from './rbdToFaultTree'

/** BDD aus Zuverlässigkeitsdiagramm und Fehlerbaum ableiten (#84). */

/** Zuverlässigkeitsdiagramm aus `"a>b b>c"`, jeder Block seine eigene Komponente. */
function rbd(edges: string): Project {
  const pairs = edges.split(' ').filter(Boolean).map(pair => pair.split('>') as [string, string])
  const names = [...new Set(pairs.flat())]
  const project = createEmptyProject('Test')
  const components: Record<string, ComponentDefinition> = {}
  for (const name of names) components[name] = { id: asComponentId(name), name, failureRate: 1e-4 }
  const diagram: DiagramDocument = {
    nodes: Object.fromEntries(names.map(name => [name, { id: asNodeId(name), kind: 'BLOCK', componentRef: asComponentId(name) }])),
    edges: pairs.map(([from, to], index) => ({ id: asEdgeId(`e${index}`), from: asNodeId(from), to: asNodeId(to) })),
    layout: Object.fromEntries(names.map((name, index) => [name, { x: index * 200, y: 32 }])),
    provenance: { origin: 'authored', stale: false },
  }
  return { ...project, components, diagrams: { ...project.diagrams, zuverlaessigkeitsdiagramm: diagram } }
}

function derived(result: ReturnType<typeof leaveRbd>): Project {
  if (result.kind !== 'derive') throw new Error(`erwartet: derive, war ${result.kind}`)
  return result.project
}

/** Struktur des BDD als Text: `Komponente(funktioniert, ausgefallen)`, Terminale als 0/1. */
function shape(bdd: DiagramDocument, project: Project): string {
  const root = Object.keys(bdd.nodes).find(id => !bdd.edges.some(edge => edge.to === id))!
  const text = (id: string): string => {
    const node = bdd.nodes[id]!
    if (node.kind === BDD_ZERO) return '0'
    if (node.kind === BDD_ONE) return '1'
    const next = (port: string) => text(bdd.edges.find(edge => edge.from === id && edge.fromPort === port)!.to)
    return `${project.components[node.componentRef!]!.name}(${next('low')}, ${next('high')})`
  }
  return text(root)
}


/**
 * Verbindungen, die einen fremden Knoten schneiden, als „Quelle→Ziel durch X“ (Codex-Review
 * PR #130). Geprüft wird die gezeichnete Kurve gegen das Rechteck jedes anderen Knotens.
 */
function collisions(bdd: DiagramDocument): string[] {
  const found: string[] = []
  for (const edge of bdd.edges) {
    const from = bdd.layout[edge.from]!, to = bdd.layout[edge.to]!
    const samples = sampleEdge(bddEdgeCurve(bddOutput(edge.fromPort as 'low' | 'high', from), bddInput(bdd.nodes[edge.to]!.kind, to), bdd.routing === 'lanes'), 400)
    for (const node of Object.values(bdd.nodes)) {
      if (node.id === edge.from || node.id === edge.to) continue
      const box = bdd.layout[node.id]!, { w, h } = bddSizeOf(node.kind)
      if (samples.some(p => p.x > box.x && p.x < box.x + w && p.y > box.y && p.y < box.y + h)) {
        found.push(`${edge.from}→${edge.to} durch ${node.id}`)
      }
    }
  }
  return found
}

function overlaps(bdd: DiagramDocument): number {
  const boxes = Object.values(bdd.nodes).map(node => ({ ...bdd.layout[node.id]!, ...bddSizeOf(node.kind) }))
  let count = 0
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i]!, b = boxes[j]!
    if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) count++
  }
  return count
}

describe('BDD aus dem Zuverlässigkeitsdiagramm (#84)', () => {
  it('Serie: A fällt aus oder, wenn A funktioniert, B', () => {
    const project = derived(leaveRbd(rbd('A>B'), undefined))
    expect(shape(project.diagrams.bdd!, project)).toBe('A(B(0, 1), 1)')
    expect(project.diagrams.bdd!.provenance).toEqual({ origin: 'derived', derivedFrom: 'zuverlaessigkeitsdiagramm', stale: false })
  })

  it('Parallel: ausgefallen nur, wenn A und B ausfallen', () => {
    const project = derived(leaveRbd(rbd('S>A S>B A>E B>E'), undefined))
    expect(shape(project.diagrams.bdd!, project)).toBe('S(A(E(0, 1), B(E(0, 1), 1)), 1)')
  })

  it('Komponentenidentität: Knoten verweisen auf die Komponenten der Blöcke, keine Kopien', () => {
    const source = rbd('S>A S>B A>E B>E')
    const project = derived(leaveRbd(source, undefined))
    expect(project.components).toEqual(source.components)
    const refs = Object.values(project.diagrams.bdd!.nodes).flatMap(node => node.componentRef ?? [])
    expect(new Set(refs)).toEqual(new Set(['S', 'A', 'B', 'E']))
  })

  it('Anordnung: erster Knoten oben, Zeile je Komponente, Terminale unten mit 0 links von 1', () => {
    const project = derived(leaveRbd(rbd('S>A S>B A>E B>E'), undefined))
    const bdd = project.diagrams.bdd!
    const y = (id: string) => bdd.layout[id]!.y
    const root = Object.keys(bdd.nodes).find(id => !bdd.edges.some(edge => edge.to === id))!
    expect(Math.min(...Object.keys(bdd.nodes).map(y))).toBe(y(root))
    for (const edge of bdd.edges) expect(y(edge.to)).toBeGreaterThan(y(edge.from))
    const zero = Object.keys(bdd.nodes).find(id => bdd.nodes[id]!.kind === BDD_ZERO)!
    const one = Object.keys(bdd.nodes).find(id => bdd.nodes[id]!.kind === BDD_ONE)!
    expect(y(zero)).toBe(Math.max(...Object.keys(bdd.nodes).map(y)))
    expect(y(one)).toBe(y(zero))
    expect(bdd.layout[zero]!.x).toBeLessThan(bdd.layout[one]!.x)
    const rows = new Map<string, Set<number>>()
    for (const node of Object.values(bdd.nodes)) if (node.kind === BDD_NODE) rows.set(node.componentRef!, (rows.get(node.componentRef!) ?? new Set()).add(y(node.id)))
    for (const ys of rows.values()) expect(ys.size).toBe(1)
    expect(bdd.edges.every(edge => edge.toPort === 'top' && (edge.fromPort === 'low' || edge.fromPort === 'high'))).toBe(true)
  })

  it('freie Wege: Serie aus vier Blöcken, keine Verbindung läuft durch einen fremden Knoten', () => {
    const bdd = derived(leaveRbd(rbd('A>B B>C C>D'), undefined)).diagrams.bdd!
    expect(collisions(bdd)).toEqual([])
    expect(overlaps(bdd)).toBe(0)
  })

  it('freie Wege: Parallelschaltung aus vier Blöcken (dual zur Serie)', () => {
    const bdd = derived(leaveRbd(rbd('S>A S>B S>C S>D A>E B>E C>E D>E'), undefined)).diagrams.bdd!
    expect(collisions(bdd)).toEqual([])
    expect(overlaps(bdd)).toBe(0)
  })

  it('freie Wege: Serie aus zwölf Blöcken (Codex-Review PR #130)', () => {
    const names = Array.from({ length: 12 }, (_, i) => `B${i}`)
    const bdd = derived(leaveRbd(rbd(names.slice(1).map((name, i) => `${names[i]}>${name}`).join(' ')), undefined)).diagrams.bdd!
    expect(Object.keys(bdd.nodes)).toHaveLength(14)
    expect(collisions(bdd)).toEqual([])
    expect(overlaps(bdd)).toBe(0)
  })

  it('freie Wege: zehn parallele Blöcke zwischen S und E, Kanten paarweise angelegt (Codex-Review PR #130)', () => {
    const pairs = Array.from({ length: 10 }, (_, i) => `S>B${i} B${i}>E`).join(' ')
    const bdd = derived(leaveRbd(rbd(pairs), undefined)).diagrams.bdd!
    expect(Object.keys(bdd.nodes)).toHaveLength(14)
    expect(collisions(bdd)).toEqual([])
    expect(overlaps(bdd)).toBe(0)
  })

  it('das abgeleitete BDD ist gültig, monoton und lässt sich unverändert verlassen', () => {
    const project = derived(leaveRbd(rbd('S>A S>B A>E B>E'), undefined))
    expect(bddMonotonicity(project.diagrams.bdd!).kind).toBe('monotone')
    expect(() => buildBddFromBddDiagram(project.diagrams.bdd!, project.components)).not.toThrow()
    expect(leaveBdd(project, project.diagrams.bdd).kind).toBe('unchanged')
  })

  it('reines Verschieben von Blöcken ändert das BDD nicht', () => {
    const project = derived(leaveRbd(rbd('A>B'), undefined))
    const entered = project.diagrams.zuverlaessigkeitsdiagramm!
    const moved = { ...entered, layout: { A: { x: 500, y: 300 }, B: { x: 900, y: 40 } } }
    expect(leaveRbd({ ...project, diagrams: { ...project.diagrams, zuverlaessigkeitsdiagramm: moved } }, entered).kind).toBe('unchanged')
  })

  it('ein leeres Zuverlässigkeitsdiagramm ergibt ein leeres BDD', () => {
    const before = derived(leaveRbd(rbd('A>B'), undefined))
    const entered = before.diagrams.zuverlaessigkeitsdiagramm
    const project = derived(leaveRbd({ ...before, diagrams: { ...before.diagrams, zuverlaessigkeitsdiagramm: emptyDiagram() } }, entered))
    expect(project.diagrams.bdd!.nodes).toEqual({})
    expect(project.diagrams.bdd!.edges).toEqual([])
  })

  it('behält Kommentare auf der BDD-Fläche', () => {
    const source = rbd('A>B')
    const note = { id: 'n1', text: 'Notiz', position: { x: 0, y: 0 } }
    source.diagrams.bdd = { ...emptyDiagram(), annotations: [note] } as never
    expect(derived(leaveRbd(source, undefined)).diagrams.bdd!.annotations).toEqual([note])
  })

  it('zu groß: nichts wird geändert, mit Meldung', () => {
    const source = rbd('S>A S>B A>E B>E')
    const result = leaveRbd(source, undefined, { maxBddNodes: 3 })
    expect(result.kind).toBe('failed')
    expect(result.kind === 'failed' && result.message).toMatch(/^Das BDD konnte nicht abgeleitet werden \(.*\)\. Zuverlässigkeitsdiagramm, Fehlerbaum und BDD bleiben unverändert\.$/)
  })
})

describe('Rückfrage vor dem Überschreiben des BDD (#84)', () => {
  it('fragt nicht, wenn das BDD aus dem Stand beim Betreten stammt', () => {
    const first = derived(leaveRbd(rbd('A>B'), undefined))
    const entered = first.diagrams.zuverlaessigkeitsdiagramm!
    const changed = rbd('A>B B>C').diagrams.zuverlaessigkeitsdiagramm!
    const result = leaveRbd({ ...first, components: rbd('A>B B>C').components, diagrams: { ...first.diagrams, zuverlaessigkeitsdiagramm: changed } }, entered)
    expect(result.kind === 'derive' && result.confirm).toBeUndefined()
  })

  it('fragt, wenn das BDD unabhängig erstellt wurde', () => {
    const first = derived(leaveRbd(rbd('A>B'), undefined))
    const other = derived(leaveRbd(rbd('A>B'), undefined)).diagrams.bdd!
    // Unabhängiges BDD: nur „A“ (vertauschte Funktion zum Stand beim Betreten).
    const onlyA: DiagramDocument = { ...other, nodes: { a: { id: asNodeId('a'), kind: BDD_NODE, componentRef: asComponentId('A') }, z: { id: asNodeId('z'), kind: BDD_ZERO }, o: { id: asNodeId('o'), kind: BDD_ONE } },
      edges: [{ id: asEdgeId('x'), from: asNodeId('a'), to: asNodeId('z'), fromPort: 'low', toPort: 'top' }, { id: asEdgeId('y'), from: asNodeId('a'), to: asNodeId('o'), fromPort: 'high', toPort: 'top' }] }
    const entered = first.diagrams.zuverlaessigkeitsdiagramm!
    const changed = { ...entered, edges: [] , nodes: { A: entered.nodes.A! } }
    const result = leaveRbd({ ...first, diagrams: { ...first.diagrams, zuverlaessigkeitsdiagramm: changed, bdd: onlyA } }, entered)
    expect(result.kind === 'derive' && result.confirm).toBe(
      'Das BDD passt nicht zum Zuverlässigkeitsdiagramm, es wurde unabhängig erstellt oder geändert. Es wird jetzt überschrieben. Fortfahren?')
  })

  it('fragt gemeinsam für Fehlerbaum und BDD', () => {
    const source = rbd('A>B')
    const other = derived(leaveRbd(rbd('A>B'), undefined))
    // Beide Ziele existieren, aber der Stand beim Betreten war leer: keines passt.
    const result = leaveRbd({ ...source, diagrams: { ...source.diagrams, fehlerbaum: other.diagrams.fehlerbaum, bdd: other.diagrams.bdd } }, emptyDiagram())
    expect(result.kind === 'derive' && result.confirm).toBe(
      'Fehlerbaum und BDD passen nicht zum Zuverlässigkeitsdiagramm, sie wurden unabhängig erstellt oder geändert. Beide werden jetzt überschrieben. Fortfahren?')
  })

  it('ein unvollständiges BDD passt nie', () => {
    const first = derived(leaveRbd(rbd('A>B'), undefined))
    const entered = first.diagrams.zuverlaessigkeitsdiagramm!
    const open: DiagramDocument = { ...first.diagrams.bdd!, edges: first.diagrams.bdd!.edges.slice(1) }
    const changed = rbd('A>B B>C')
    const result = leaveRbd({ ...first, components: changed.components, diagrams: { ...first.diagrams, zuverlaessigkeitsdiagramm: changed.diagrams.zuverlaessigkeitsdiagramm, bdd: open } }, entered)
    expect(result.kind === 'derive' && result.confirm).toMatch(/^Das BDD passt nicht/)
  })

  it('Texte der Rückfrage', () => {
    expect(overwriteConfirm([], 'bdd')).toBeUndefined()
    expect(overwriteConfirm(['zuverlaessigkeitsdiagramm', 'bdd'], 'fehlerbaum')).toBe(
      'Zuverlässigkeitsdiagramm und BDD passen nicht zum Fehlerbaum, sie wurden unabhängig erstellt oder geändert. Beide werden jetzt überschrieben. Fortfahren?')
  })
})

describe('BDD aus dem Fehlerbaum (#84)', () => {
  it('leitet beim Verlassen des Fehlerbaums auch das BDD ab', () => {
    const project = { ...createEmptyProject('FT'), components: Object.fromEntries(['A', 'B', 'C'].map(id => [id, { id: asComponentId(id), name: id, failureRate: 1e-4 }])) }
    const tree: GateTree = { kind: 'or', children: [{ kind: 'event', component: 'A' as ComponentId }, { kind: 'and', children: [{ kind: 'event', component: 'B' as ComponentId }, { kind: 'event', component: 'C' as ComponentId }] }] }
    project.diagrams.fehlerbaum = faultTreeFromGateTree(tree, project.components, { ...emptyDiagram(), provenance: { origin: 'authored', stale: false } })
    const result = leaveFaultTree(project, undefined)
    if (result.kind !== 'derive') throw new Error(result.kind)
    expect(shape(result.project.diagrams.bdd!, result.project)).toBe('A(B(0, C(0, 1)), 1)')
    expect(result.project.diagrams.bdd!.provenance?.derivedFrom).toBe('fehlerbaum')
    expect(result.confirm).toBeUndefined()
  })
})

describe('dieselbe Funktion für 300 zufällige Strukturen (#84)', () => {
  it('BDD aus Fehlerbaum und aus Zuverlässigkeitsdiagramm haben die Ausfallwahrscheinlichkeit der Quelle und freie Wege', () => {
    let state = 11
    const random = (k: number) => { state = (state * 1103515245 + 12345) % 2147483648; return Math.floor(state / 2147483648 * k) }
    const ids = ['V0', 'V1', 'V2', 'V3', 'V4', 'V5'] as ComponentId[]
    const q = new Map(ids.map((id, i) => [id, 0.04 + 0.11 * i]))
    const gate = (depth: number): GateTree => depth === 0 || random(3) === 0
      ? { kind: 'event', component: ids[random(ids.length)]! }
      : { kind: random(2) ? 'or' : 'and', children: Array.from({ length: 2 + random(2) }, () => gate(depth - 1)) }
    const bad: unknown[] = []
    for (let round = 0; round < 300; round++) {
      const project = { ...createEmptyProject('Zufall'), components: Object.fromEntries(ids.map(id => [id, { id, name: id, failureRate: 1e-4 }])) }
      project.diagrams.fehlerbaum = faultTreeFromGateTree(gate(3), project.components, { ...emptyDiagram(), provenance: { origin: 'authored', stale: false } })
      const expected = bddFailureProbability(buildBddFromDiagram(project.diagrams.fehlerbaum, project.components), q)

      const fromTree = leaveFaultTree(project, undefined)
      if (fromTree.kind !== 'derive') throw new Error(fromTree.kind)
      expect(bddFailureProbability(buildBddFromBddDiagram(fromTree.project.diagrams.bdd!, project.components), q)).toBeCloseTo(expected, 12)

      const withRbd = { ...project, diagrams: { ...project.diagrams, zuverlaessigkeitsdiagramm: deriveRbd(project.diagrams.fehlerbaum) } }
      expect(bddFailureProbability(buildBddFromRbdDiagram(withRbd.diagrams.zuverlaessigkeitsdiagramm!, project.components), q)).toBeCloseTo(expected, 12)
      const fromRbd = leaveRbd(withRbd, undefined)
      if (fromRbd.kind !== 'derive') throw new Error(fromRbd.kind)
      expect(bddFailureProbability(buildBddFromBddDiagram(fromRbd.project.diagrams.bdd!, project.components), q)).toBeCloseTo(expected, 12)
      for (const bdd of [fromTree.project.diagrams.bdd!, fromRbd.project.diagrams.bdd!]) {
        const c = collisions(bdd).length; if (c) bad.push([round, Object.keys(bdd.nodes).length, c])
        expect(overlaps(bdd)).toBe(0)
      }
    }
    expect(bad).toEqual([])
  })
})

describe('freie Wege auch bei großen BDDs (Codex-Review PR #130)', () => {
  it('Serie aus 40 Blöcken und 60 zufällige tiefe Strukturen mit 12 Komponenten', () => {
    const names = Array.from({ length: 40 }, (_, i) => `B${i}`)
    const series = derived(leaveRbd(rbd(names.slice(1).map((name, i) => `${names[i]}>${name}`).join(' ')), undefined)).diagrams.bdd!
    expect(collisions(series)).toEqual([])
    let state = 23
    const random = (k: number) => { state = (state * 1103515245 + 12345) % 2147483648; return Math.floor(state / 2147483648 * k) }
    const ids = Array.from({ length: 12 }, (_, i) => `K${i}`) as ComponentId[]
    const gate = (depth: number): GateTree => depth === 0 || random(4) === 0
      ? { kind: 'event', component: ids[random(ids.length)]! }
      : { kind: random(2) ? 'or' : 'and', children: Array.from({ length: 2 + random(2) }, () => gate(depth - 1)) }
    let largest = 0
    for (let round = 0; round < 60; round++) {
      const project = { ...createEmptyProject('Groß'), components: Object.fromEntries(ids.map(id => [id, { id, name: id, failureRate: 1e-4 }])) }
      project.diagrams.fehlerbaum = faultTreeFromGateTree(gate(5), project.components, { ...emptyDiagram(), provenance: { origin: 'authored', stale: false } })
      const result = leaveFaultTree(project, undefined)
      if (result.kind !== 'derive') throw new Error(result.kind)
      const bdd = result.project.diagrams.bdd!
      largest = Math.max(largest, Object.keys(bdd.nodes).length)
      expect(collisions(bdd)).toEqual([])
      expect(overlaps(bdd)).toBe(0)
    }
    expect(largest).toBeGreaterThan(30)
  })
})

describe('Abtastung senkrechter Vorstücke (Codex-Review PR #130)', () => {
  it('sampleEdge trifft einen Kreis auf dem senkrechten Abschnitt', () => {
    const samples = sampleEdge(bddEdgeCurve({ x: 55, y: 55 }, { x: 432, y: 455 }, true), 400)
    expect(samples.some(p => Math.hypot(p.x - 55, p.y - 255) < 32)).toBe(true)
  })

  it('die Kollisionsprüfung erkennt einen Knoten auf der senkrechten Bahn', () => {
    const bdd = derived(leaveRbd(rbd('A>B'), undefined)).diagrams.bdd!
    const one = Object.keys(bdd.nodes).find(id => bdd.nodes[id]!.kind === BDD_ONE)!
    const a = Object.keys(bdd.nodes).find(id => bdd.nodes[id]!.componentRef === 'A')!
    const lane = bddOutput('high', bdd.layout[a]!).x
    // Fremder Knoten mitten auf die Bahn von A nach 1, in der Zeile zwischen beiden.
    const blocker: DiagramDocument = {
      ...bdd,
      nodes: { ...bdd.nodes, x: { id: asNodeId('x'), kind: BDD_NODE, componentRef: asComponentId('B') } },
      layout: { ...bdd.layout, x: { x: lane - 32, y: (bdd.layout[a]!.y + bdd.layout[one]!.y) / 2 - 32 } },
    }
    expect(collisions(blocker).some(text => text.endsWith('durch x'))).toBe(true)
  })
})

