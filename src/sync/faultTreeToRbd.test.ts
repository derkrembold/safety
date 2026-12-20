import { describe, expect, it } from 'vitest'
import { createEmptyProject, type ComponentDefinition, type Project } from '../core'
import { RBD_END, RBD_START } from '../core/bdd'
import { emptyDiagram, type DiagramDocument, type DiagramNode, type Edge } from '../core/diagram'
import { asComponentId, asEdgeId, asNodeId } from '../core/ids'
import { calculateResults } from '../fehlerbaum/results'
import { deriveRbd, faultTreeBlockingMessage, leaveFaultTree, MAX_RBD_EDGES } from './faultTreeToRbd'
import { deriveFaultTree, faultTreeMatches } from './rbdToFaultTree'

/** Fehlerbaum aus einer Verschachtelung: `['or', 'a', ['and', 'b', 'c']]`; Namen sind Eingänge mit gleichnamiger Komponente. */
type Spec = string | GateSpec
interface GateSpec extends ReadonlyArray<Spec> { readonly 0: 'or' | 'and' | 'probe' }

function ft(spec: Spec, components: string[] = []): Project {
  const nodes: Record<string, DiagramNode> = {}
  const edges: Edge[] = []
  const layout: Record<string, { x: number; y: number }> = {}
  const registry: Record<string, ComponentDefinition> = {}
  let next = 0
  let leaf = 0
  const build = (item: Spec, depth: number): string => {
    const id = `n${next++}`
    if (typeof item === 'string') {
      registry[item] = { id: asComponentId(item), name: item, failureRate: 1e-4 }
      nodes[id] = { id: asNodeId(id), kind: 'basicEvent', componentRef: asComponentId(item), label: item }
      layout[id] = { x: leaf++ * 100, y: depth * 100 }
      return id
    }
    const [kind, ...children] = item as readonly [string, ...Spec[]]
    nodes[id] = { id: asNodeId(id), kind, label: `${kind}${id}` }
    const childIds = children.map(child => build(child, depth + 1))
    layout[id] = { x: layout[childIds[0]!]!.x, y: depth * 100 }
    for (const child of childIds) edges.push({ id: asEdgeId(`e${child}`), from: asNodeId(id), to: asNodeId(child) })
    return id
  }
  build(spec, 0)
  for (const name of components) registry[name] = { id: asComponentId(name), name, failureRate: 1e-4 }
  const project = createEmptyProject('Test')
  const fehlerbaum: DiagramDocument = { nodes, edges, layout, provenance: { origin: 'authored', stale: false } }
  return { ...project, parameters: { ...project.parameters, missionTimeHours: 10000 }, components: registry, diagrams: { fehlerbaum } }
}

/** Fehlerbaum als Text, Eingänge über ihren Komponentennamen. */
function shape(fehlerbaum: DiagramDocument): string {
  const children = (id: string) => fehlerbaum.edges.filter(edge => edge.from === id).map(edge => edge.to)
  const root = Object.keys(fehlerbaum.nodes).find(id => !fehlerbaum.edges.some(edge => edge.to === id))!
  const text = (id: string): string => {
    const node = fehlerbaum.nodes[id]!
    if (node.kind === 'basicEvent') return node.componentRef!
    return `${node.kind === 'or' ? 'ODER' : 'UND'}(${children(id).map(text).join(', ')})`
  }
  return text(root)
}

function derived(project: Project) {
  const rbd = deriveRbd(project.diagrams.fehlerbaum!)
  return { rbd, project: { ...project, diagrams: { ...project.diagrams, zuverlaessigkeitsdiagramm: rbd } } }
}

/** Kanten als `a>b`, Blöcke über ihre Komponente, Anfang/Ende als `A`/`E`. */
function edgesOf(rbd: DiagramDocument): string[] {
  const label = (id: string) => {
    const node = rbd.nodes[id]!
    return node.kind === RBD_START ? 'A' : node.kind === RBD_END ? 'E' : node.componentRef!
  }
  return rbd.edges.map(edge => `${label(edge.from)}>${label(edge.to)}`).sort()
}

describe('Ableitung Fehlerbaum → Zuverlässigkeitsdiagramm (#85)', () => {
  it('macht aus ODER eine Serie zwischen Anfang und Ende', () => {
    expect(edgesOf(derived(ft(['or', 'a', 'b', 'c'])).rbd)).toEqual(['A>a', 'a>b', 'b>c', 'c>E'])
  })

  it('macht aus UND eine Parallelschaltung, die ohne Anfang und Ende nicht darstellbar wäre', () => {
    expect(edgesOf(derived(ft(['and', 'a', 'b'])).rbd)).toEqual(['A>a', 'A>b', 'a>E', 'b>E'])
  })

  it('verbindet in Serie liegende Parallelschaltungen vollständig miteinander', () => {
    expect(edgesOf(derived(ft(['or', ['and', 'a', 'b'], ['and', 'c', 'd']])).rbd))
      .toEqual(['A>a', 'A>b', 'a>c', 'a>d', 'b>c', 'b>d', 'c>E', 'd>E'])
  })

  it('übersetzt einen einzelnen Standardeingang in Anfang → Block → Ende', () => {
    expect(edgesOf(derived(ft('a')).rbd)).toEqual(['A>a', 'a>E'])
  })

  it('lässt Sonden weg, ihre Eingänge zählen ganz normal', () => {
    expect(edgesOf(derived(ft(['or', ['probe', ['and', 'a', 'b']], 'c'])).rbd))
      .toEqual(['A>a', 'A>b', 'a>c', 'b>c', 'c>E'])
  })

  it('übernimmt mehrfach verwendete Komponenten als mehrere Blöcke mit derselben Identität', () => {
    // a kommt zweimal vor; logisch ist UND(ODER(a, b), ODER(a, c)) = ODER(a, UND(b, c)).
    const { rbd } = derived(ft(['and', ['or', 'a', 'b'], ['or', 'a', 'c']]))
    expect(edgesOf(rbd)).toEqual(['A>a', 'a>b', 'a>c', 'b>E', 'c>E'])
    const refs = Object.values(rbd.nodes).flatMap(node => node.componentRef ?? [])
    expect(new Set(refs)).toEqual(new Set(['a', 'b', 'c']))
  })

  it('liefert in beiden Reitern dieselben Ergebnisse und denselben Fehlerbaum zurück', () => {
    const cases: Spec[] = [
      ['or', 'a', 'b', 'c'],
      ['and', 'a', 'b'],
      ['or', 's', ['and', ['or', 'x', 'y'], 'z'], 'e'],
      ['and', ['or', 'a', ['and', 'b', 'c']], ['or', 'd', 'e']],
      ['or', ['and', 'a', 'b'], ['and', 'c', 'd'], ['and', 'e', 'f']],
    ]
    for (const spec of cases) {
      const { rbd, project } = derived(ft(spec))
      expect(calculateResults(project, 'zuverlaessigkeitsdiagramm').reliability.value)
        .toBeCloseTo(calculateResults(project, 'fehlerbaum').reliability.value!, 12)
      expect(faultTreeMatches(project.diagrams.fehlerbaum!, rbd, project.components)).toBe(true)
      // Hin und zurück: derselbe Fehlerbaum in derselben Form.
      expect(shape(deriveFaultTree(rbd, project.components))).toBe(shape(project.diagrams.fehlerbaum!))
    }
  })

  it('ordnet von links nach rechts: Anfang ganz links, Ende ganz rechts', () => {
    const { rbd } = derived(ft(['or', ['and', 'a', 'b'], 'c']))
    const x = (kind: string) => rbd.layout[Object.values(rbd.nodes).find(node => node.kind === kind)!.id]!.x
    const xs = Object.values(rbd.layout).map(point => point.x)
    expect(x(RBD_START)).toBe(Math.min(...xs))
    expect(x(RBD_END)).toBe(Math.max(...xs))
    expect(rbd.provenance).toEqual({ origin: 'derived', derivedFrom: 'fehlerbaum', stale: false })
  })
})

describe('Meldung bei unvollständigem Fehlerbaum (#85)', () => {
  const message = (project: Project) => faultTreeBlockingMessage(project.diagrams.fehlerbaum!, project.components)

  it('ist für einen leeren oder vollständigen Fehlerbaum leer', () => {
    expect(faultTreeBlockingMessage(emptyDiagram(), {})).toBeUndefined()
    expect(message(ft(['or', 'a', ['probe', 'b']]))).toBeUndefined()
  })

  it('nennt Verknüpfungen ohne Eingang und Sonden ohne Eingang', () => {
    const project = ft(['or', 'a', 'b'])
    const tree = project.diagrams.fehlerbaum!
    const withOpen: Project = {
      ...project,
      diagrams: {
        fehlerbaum: {
          ...tree,
          nodes: {
            ...tree.nodes,
            g: { id: asNodeId('g'), kind: 'and', label: 'UND 7' },
            p: { id: asNodeId('p'), kind: 'probe', label: 'Sonde 1' },
          },
          edges: [...tree.edges, { id: asEdgeId('x1'), from: asNodeId('n0'), to: asNodeId('g') }, { id: asEdgeId('x2'), from: asNodeId('n0'), to: asNodeId('p') }],
        },
      },
    }
    expect(message(withOpen)).toContain('„UND 7“ hat noch keinen Eingang.')
    expect(message(withOpen)).toContain('„Sonde 1“: Eine Sonde braucht genau einen Eingang.')
  })

  it('nennt mehrere oberste Elemente', () => {
    const project = ft(['or', 'a', 'b'])
    const tree = project.diagrams.fehlerbaum!
    const loose: Project = {
      ...project,
      components: { ...project.components, c: { id: asComponentId('c'), name: 'c', failureRate: 1e-4 } },
      diagrams: {
        fehlerbaum: { ...tree, nodes: { ...tree.nodes, c: { id: asNodeId('c'), kind: 'basicEvent', componentRef: asComponentId('c'), label: 'Pumpe' } } },
      },
    }
    expect(message(loose)).toContain('„orn0“ und „Pumpe“ haben beide keinen Ausgang nach oben.')
  })
})

describe('Verlassen des Fehlerbaum-Reiters (#85)', () => {
  it('tut nichts ohne inhaltliche Änderung', () => {
    const project = ft(['or', 'a', 'b'])
    expect(leaveFaultTree(project, project.diagrams.fehlerbaum)).toEqual({ kind: 'unchanged' })
  })

  it('verhindert den Wechsel bei unvollständigem Fehlerbaum', () => {
    const project = ft(['or', 'a', 'b'])
    const tree = project.diagrams.fehlerbaum!
    const open: Project = { ...project, diagrams: { fehlerbaum: { ...tree, nodes: { ...tree.nodes, g: { id: asNodeId('g'), kind: 'or', label: 'ODER 9' } } } } }
    expect(leaveFaultTree(open, tree)).toMatchObject({ kind: 'blocked' })
  })

  it('leitet ohne Rückfrage ab, wenn das Zuverlässigkeitsdiagramm leer ist', () => {
    const project = ft(['and', 'a', 'b'])
    const result = leaveFaultTree(project, emptyDiagram())
    expect(result.kind).toBe('derive')
    if (result.kind !== 'derive') return
    expect(result.confirm).toBeUndefined()
    expect(edgesOf(result.project.diagrams.zuverlaessigkeitsdiagramm!)).toEqual(['A>a', 'A>b', 'a>E', 'b>E'])
  })

  it('leitet ohne Rückfrage ab, wenn das Zuverlässigkeitsdiagramm zum Stand beim Betreten passt', () => {
    const before = ft(['or', 'a', 'b'], ['c'])
    const rbd = deriveRbd(before.diagrams.fehlerbaum!)
    const after = ft(['or', 'a', 'b', 'c'])
    const project = { ...after, diagrams: { ...after.diagrams, zuverlaessigkeitsdiagramm: rbd } }
    const result = leaveFaultTree(project, before.diagrams.fehlerbaum)
    expect(result.kind === 'derive' && result.confirm).toBeFalsy()
  })

  it('fragt nach, bevor ein unabhängig erstelltes Zuverlässigkeitsdiagramm überschrieben wird', () => {
    const other = deriveRbd(ft(['or', 'x', 'y']).diagrams.fehlerbaum!)
    const project = ft(['or', 'a', 'b'], ['x', 'y'])
    const result = leaveFaultTree({ ...project, diagrams: { ...project.diagrams, zuverlaessigkeitsdiagramm: other } }, emptyDiagram())
    expect(result.kind === 'derive' && result.confirm).toContain('überschrieben')
  })

  it('leert das Zuverlässigkeitsdiagramm, wenn der Fehlerbaum durch Löschen leer geworden ist', () => {
    const before = ft(['or', 'a', 'b'])
    const project = { ...before, diagrams: { fehlerbaum: emptyDiagram(), zuverlaessigkeitsdiagramm: deriveRbd(before.diagrams.fehlerbaum!) } }
    const result = leaveFaultTree(project, before.diagrams.fehlerbaum)
    expect(result.kind === 'derive' && result.confirm).toBeFalsy()
    expect(result.kind === 'derive' && Object.keys(result.project.diagrams.zuverlaessigkeitsdiagramm!.nodes)).toHaveLength(0)
  })

  it('bricht bei einer Ableitungsgrenze ab und lässt beide Diagramme unverändert', () => {
    const project = ft(['or', 'a', 'b', 'c'])
    const result = leaveFaultTree(project, emptyDiagram(), { maxElements: 2 })
    expect(result.kind).toBe('failed')
    expect(result.kind === 'failed' && result.message).toContain('Zuverlässigkeitsdiagramm konnte nicht abgeleitet werden')
    expect(project.diagrams.zuverlaessigkeitsdiagramm).toBeUndefined()
  })

  it('wertet die Umstellung älterer Elementtypen auf die aktuellen Namen nicht als Änderung', () => {
    const current = ft(['or', 'a', ['and', 'b', ['probe', 'c']]])
    const legacyName: Record<string, string> = { basicEvent: 'standardeingang', or: 'oder', and: 'und', probe: 'sonde' }
    const entered: DiagramDocument = {
      ...current.diagrams.fehlerbaum!,
      nodes: Object.fromEntries(Object.values(current.diagrams.fehlerbaum!.nodes)
        .map(node => [node.id, { ...node, kind: legacyName[node.kind]! }])),
    }
    expect(leaveFaultTree(current, entered).kind).toBe('unchanged')
  })

  it('bricht bei zu vielen Verbindungen ab, bevor sie angelegt werden, und lässt beide Diagramme unverändert', () => {
    // ODER(UND(A1…An), UND(B1…Bn)): n² Verbindungen zwischen den beiden Parallelgruppen.
    const n = 400
    const group = (prefix: string): Spec => ['and', ...Array.from({ length: n }, (_, i) => `${prefix}${i}`)] as unknown as GateSpec
    const project = ft(['or', group('a'), group('b')])
    const started = performance.now()
    const result = leaveFaultTree(project, emptyDiagram())
    expect(performance.now() - started).toBeLessThan(500)
    expect(result.kind).toBe('failed')
    expect(result.kind === 'failed' && result.message).toContain(`mehr als ${MAX_RBD_EDGES} Verbindungen`)
    expect(project.diagrams.zuverlaessigkeitsdiagramm).toBeUndefined()
  })

  it('leitet eine Serie zweier Parallelgruppen innerhalb der Verbindungsgrenze ab', () => {
    const group = (prefix: string): Spec => ['and', ...Array.from({ length: 20 }, (_, i) => `${prefix}${i}`)] as unknown as GateSpec
    const rbd = deriveRbd(ft(['or', group('a'), group('b')]).diagrams.fehlerbaum!)
    expect(rbd.edges).toHaveLength(20 + 20 * 20 + 20)
    expect(new Set(Object.values(rbd.layout).map(point => point.x)).size).toBe(4)
  })
})
