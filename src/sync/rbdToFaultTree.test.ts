import { describe, expect, it } from 'vitest'
import { createEmptyProject, type ComponentDefinition, type Project } from '../core'
import { emptyDiagram, type DiagramDocument } from '../core/diagram'
import { asComponentId, asEdgeId, asNodeId } from '../core/ids'
import { FaultTree } from '../fehlerbaum/model'
import { calculateResults } from '../fehlerbaum/results'
import { contentSignature, deriveFaultTree, faultTreeMatches, leaveRbd, rbdBlockingMessage } from './rbdToFaultTree'

/** Block diagram from `"a>b b>c"`-style edges; every block is its own component named like the block. */
function rbd(edges: string, blocks: string[] = [], shared: Record<string, string> = {}): { diagram: DiagramDocument; project: Project } {
  const pairs = edges.split(' ').filter(Boolean).map(pair => pair.split('>') as [string, string])
  const names = [...new Set([...blocks, ...pairs.flat()])]
  const project = createEmptyProject('Test')
  const components: Record<string, ComponentDefinition> = {}
  for (const name of names) {
    const ref = shared[name] ?? name
    components[ref] = { id: asComponentId(ref), name: ref, failureRate: 1e-4 }
  }
  const diagram: DiagramDocument = {
    nodes: Object.fromEntries(names.map(name =>
      [name, { id: asNodeId(name), kind: 'BLOCK', componentRef: asComponentId(shared[name] ?? name) }])),
    edges: pairs.map(([from, to], index) => ({ id: asEdgeId(`e${index}`), from: asNodeId(from), to: asNodeId(to) })),
    layout: Object.fromEntries(names.map((name, index) => [name, { x: index * 200, y: 32 }])),
    provenance: { origin: 'authored', stale: false },
  }
  return { diagram, project: { ...project, components, diagrams: { ...project.diagrams, zuverlaessigkeitsdiagramm: diagram } } }
}

/** Fault tree as text, e.g. `ODER(a, UND(b, c))`, events by component name. */
function shape(fehlerbaum: DiagramDocument, project: Project): string {
  const children = (id: string) => fehlerbaum.edges.filter(edge => edge.from === id).map(edge => edge.to)
  const root = Object.keys(fehlerbaum.nodes).find(id => !fehlerbaum.edges.some(edge => edge.to === id))!
  const text = (id: string): string => {
    const node = fehlerbaum.nodes[id]!
    if (node.kind === 'basicEvent') return project.components[node.componentRef!]!.name
    return `${node.kind === 'or' ? 'ODER' : 'UND'}(${children(id).map(text).join(', ')})`
  }
  return text(root)
}

function derived({ diagram, project }: ReturnType<typeof rbd>) {
  const fehlerbaum = deriveFaultTree(diagram, project.components)
  return { fehlerbaum, project: { ...project, diagrams: { ...project.diagrams, fehlerbaum } } }
}

describe('Ableitung Zuverlässigkeitsdiagramm → Fehlerbaum (#58)', () => {
  it('macht aus einer Serienschaltung ein ODER', () => {
    const source = rbd('a>b b>c')
    expect(shape(derived(source).fehlerbaum, source.project)).toBe('ODER(a, b, c)')
  })

  it('macht aus einer Parallelschaltung ein UND', () => {
    const source = rbd('s>a s>b a>e b>e')
    expect(shape(derived(source).fehlerbaum, source.project)).toBe('ODER(s, UND(a, b), e)')
  })

  it('löst verschachtelte Strukturen auf: Serie innerhalb einer Parallelschaltung', () => {
    const source = rbd('s>x x>y y>e s>z z>e')
    expect(shape(derived(source).fehlerbaum, source.project)).toBe('ODER(s, UND(ODER(x, y), z), e)')
  })

  it('erkennt vollständig überkreuzte Parallelpaare in Serie (Derks Beispiel vom 20.12.2026)', () => {
    const source = rbd('b7>b1 b7>b4 b1>b2 b1>b5 b4>b2 b4>b5 b2>b3 b2>b6 b5>b3 b5>b6 b3>b8 b6>b8')
    expect(shape(derived(source).fehlerbaum, source.project))
      .toBe('ODER(b7, UND(b1, b4), UND(b2, b5), UND(b3, b6), b8)')
  })

  it('macht aus einem einzelnen Block ein einzelnes Eingangsereignis', () => {
    const source = rbd('', ['a'])
    expect(shape(derived(source).fehlerbaum, source.project)).toBe('a')
  })

  it('fällt bei einer Brückenschaltung auf die Minimalschnitte zurück und bleibt äquivalent', () => {
    // Klassische Brücke: s -> {a, b}, a -> c, b -> d, a -> d (Querverbindung), {c, d} -> e.
    const source = rbd('s>a s>b a>c b>d a>d c>e d>e')
    const { fehlerbaum, project } = derived(source)
    expect(faultTreeMatches(fehlerbaum, source.diagram, project.components)).toBe(true)
    expect(shape(fehlerbaum, source.project)).toMatch(/^ODER\(/)
  })

  it('nutzt eine mehrfach verwendete Komponente als ein und dieselbe Identität', () => {
    // Dieselbe Komponente "p" auf beiden parallelen Zweigen: fällt sie aus, sind beide weg.
    const source = rbd('s>a s>b a>e b>e', [], { a: 'p', b: 'p' })
    const { fehlerbaum } = derived(source)
    expect(shape(fehlerbaum, source.project)).toBe('ODER(s, p, e)')
    const refs = Object.values(fehlerbaum.nodes).map(node => node.componentRef).filter(Boolean)
    expect(new Set(refs)).toEqual(new Set(['s', 'p', 'e']))
  })

  it('liefert für alle Beispiele dieselben Ergebnisse wie das Zuverlässigkeitsdiagramm', () => {
    for (const edges of ['a>b b>c', 's>a s>b a>e b>e', 's>x x>y y>e s>z z>e', 's>a s>b a>c b>d a>d c>e d>e']) {
      const source = rbd(edges)
      const { project } = derived(source)
      const fromRbd = calculateResults(project, 'zuverlaessigkeitsdiagramm')
      const fromTree = calculateResults(project, 'fehlerbaum')
      expect(fromTree.reliability.value).toBeCloseTo(fromRbd.reliability.value!, 12)
      expect(fromTree.pfd.value).toBeCloseTo(fromRbd.pfd.value!, 12)
    }
  })

  it('erzeugt einen Fehlerbaum, den der Fehlerbaum-Editor laden kann, mit TOP oben', () => {
    const source = rbd('s>a s>b a>e b>e')
    const { fehlerbaum, project } = derived(source)
    const tree = FaultTree.fromProject(project)
    expect(tree.all()).toHaveLength(Object.keys(fehlerbaum.nodes).length)
    const top = Object.keys(fehlerbaum.nodes).find(id => !fehlerbaum.edges.some(edge => edge.to === id))!
    for (const id of Object.keys(fehlerbaum.nodes)) {
      if (id !== top) expect(fehlerbaum.layout[id]!.y).toBeGreaterThan(fehlerbaum.layout[top]!.y)
    }
    expect(fehlerbaum.provenance).toEqual({ origin: 'derived', derivedFrom: 'zuverlaessigkeitsdiagramm', stale: false })
  })

  it('behält Kommentare des bisherigen Fehlerbaums', () => {
    const source = rbd('a>b')
    const previous = { ...emptyDiagram(), annotations: { k1: { id: 'k1', text: 'Notiz', position: { x: 1, y: 2 } } } }
    expect(deriveFaultTree(source.diagram, source.project.components, previous).annotations).toEqual(previous.annotations)
  })
})

describe('Meldung bei unvollständigem Zuverlässigkeitsdiagramm (#58)', () => {
  it('ist für ein leeres oder vollständiges Diagramm leer', () => {
    expect(rbdBlockingMessage(emptyDiagram(), {})).toBeUndefined()
    const source = rbd('a>b')
    expect(rbdBlockingMessage(source.diagram, source.project.components)).toBeUndefined()
  })

  it('nennt die Blöcke ohne Eingang bzw. Ausgang', () => {
    const source = rbd('', ['a', 'b'])
    const message = rbdBlockingMessage(source.diagram, source.project.components)!
    expect(message).toContain('„a“ und „b“ haben beide keinen Eingang')
    expect(message).toContain('„a“ und „b“ haben beide keinen Ausgang')
  })

  it('nennt einen Kreis', () => {
    const source = rbd('a>b b>a')
    expect(rbdBlockingMessage(source.diagram, source.project.components)).toContain('Kreis: a → b → a')
  })
})

describe('Verlassen des Reiters Zuverlässigkeitsdiagramm (#58)', () => {
  it('tut nichts, wenn sich inhaltlich nichts geändert hat, auch nicht beim reinen Verschieben', () => {
    const source = rbd('', ['a', 'b']) // unvollständig, darf aber unverändert verlassen werden
    const moved = { ...source.diagram, layout: { ...source.diagram.layout, a: { x: 999, y: 999 } } }
    const project = { ...source.project, diagrams: { ...source.project.diagrams, zuverlaessigkeitsdiagramm: moved } }
    expect(contentSignature(moved)).toBe(contentSignature(source.diagram))
    expect(leaveRbd(project, source.diagram)).toEqual({ kind: 'unchanged' })
  })

  it('verhindert den Wechsel nach einer Änderung, die das Diagramm unvollständig lässt', () => {
    const source = rbd('', ['a', 'b'])
    const result = leaveRbd(source.project, emptyDiagram())
    expect(result.kind).toBe('blocked')
  })

  it('leitet ohne Rückfrage ab, wenn der Fehlerbaum leer ist', () => {
    const source = rbd('a>b')
    const result = leaveRbd(source.project, emptyDiagram())
    expect(result.kind).toBe('derive')
    if (result.kind !== 'derive') return
    expect(result.confirm).toBeUndefined()
    expect(shape(result.project.diagrams.fehlerbaum!, source.project)).toBe('ODER(a, b)')
  })

  it('leitet ohne Rückfrage ab, wenn der bisherige Fehlerbaum zum Stand beim Betreten passt', () => {
    const before = derived(rbd('a>b'))
    const after = rbd('a>b b>c')
    const project = { ...after.project, diagrams: { ...after.project.diagrams, fehlerbaum: before.fehlerbaum } }
    const result = leaveRbd(project, rbd('a>b').diagram)
    expect(result).toMatchObject({ kind: 'derive' })
    expect(result.kind === 'derive' && result.confirm).toBeFalsy()
  })

  it('fragt nach, bevor ein unabhängig erstellter Fehlerbaum überschrieben wird', () => {
    const independent = derived(rbd('x>y')).fehlerbaum // passt nicht zu "a>b"
    const source = rbd('a>b b>c')
    const components = { ...source.project.components, ...rbd('x>y').project.components }
    const project = { ...source.project, components, diagrams: { ...source.project.diagrams, fehlerbaum: independent } }
    const result = leaveRbd(project, rbd('a>b').diagram)
    expect(result.kind === 'derive' && result.confirm).toContain('überschrieben')
  })

  it('leert den Fehlerbaum, wenn das Zuverlässigkeitsdiagramm durch Löschen leer geworden ist', () => {
    const before = derived(rbd('a>b'))
    const project = { ...before.project, diagrams: { ...before.project.diagrams, zuverlaessigkeitsdiagramm: emptyDiagram() } }
    const result = leaveRbd(project, rbd('a>b').diagram)
    expect(result.kind).toBe('derive')
    if (result.kind !== 'derive') return
    expect(result.confirm).toBeUndefined()
    expect(Object.keys(result.project.diagrams.fehlerbaum!.nodes)).toHaveLength(0)
  })

  it('leert den Fehlerbaum nicht, wenn im Zuverlässigkeitsdiagramm nie etwas gebaut wurde', () => {
    const tree = derived(rbd('a>b'))
    const project = { ...tree.project, diagrams: { ...tree.project.diagrams, zuverlaessigkeitsdiagramm: emptyDiagram() } }
    expect(leaveRbd(project, emptyDiagram())).toEqual({ kind: 'unchanged' })
  })
})
