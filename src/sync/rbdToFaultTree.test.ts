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

  it('stellt eine Brückenschaltung äquivalent dar, das Querglied erscheint zweimal', () => {
    // Klassische Brücke: s -> {a, b}, a -> c, b -> d, a -> d (Querverbindung), {c, d} -> e.
    const source = rbd('s>a s>b a>c b>d a>d c>e d>e')
    const { fehlerbaum, project } = derived(source)
    expect(faultTreeMatches(fehlerbaum, source.diagram, project.components)).toBe(true)
    expect(shape(fehlerbaum, source.project)).toBe('ODER(s, UND(ODER(a, UND(c, d)), ODER(b, d)), e)')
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

  /** k verkettete Diamanten m0 -> {a_i, b_i} -> m_{i+1}. */
  function diamonds(k: number): string {
    return Array.from({ length: k }, (_, i) => `m${i}>a${i} m${i}>b${i} a${i}>m${i + 1} b${i}>m${i + 1}`).join(' ')
  }

  it('bleibt bei 25 verketteten Diamanten mit einer einzigen Komponente schnell (Regressionsfall aus #78, Codex-Review PR #87)', () => {
    const names = diamonds(25).split(/[ >]/)
    const source = rbd(diamonds(25), [], Object.fromEntries(names.map(name => [name, 'p'])))
    expect(Object.keys(source.diagram.nodes)).toHaveLength(76)
    const started = performance.now()
    expect(shape(derived(source).fehlerbaum, source.project)).toBe('p')
    expect(performance.now() - started).toBeLessThan(1000)
  })

  it('leitet eine lange Serie von Parallelpaaren ab, ohne Pfadmengen aufzuzählen (Codex-Review PR #87)', () => {
    // 30 Paare: 2^30 minimale Pfadmengen, aber nur 30 Schnittmengen der Größe 2.
    const source = rbd(diamonds(30))
    const started = performance.now()
    const { fehlerbaum, project } = derived(source)
    expect(performance.now() - started).toBeLessThan(1000)
    const text = shape(fehlerbaum, source.project)
    expect(text.startsWith('ODER(m0, UND(a0, b0), m1, UND(a1, b1), m2')).toBe(true)
    expect(text.match(/UND/g)).toHaveLength(30)
    expect(faultTreeMatches(fehlerbaum, source.diagram, project.components)).toBe(true)
    // Ergebnisse nur an 8 Paaren vergleichen: Die Ergebnis-BDDs ordnen Variablen
    // alphabetisch (a0..a29, b0..), was bei 30 Paaren ihr Knotenlimit sprengt -- in
    // beiden Reitern gleichermaßen, unabhängig von dieser Ableitung.
    const small = derived(rbd(diamonds(8))).project
    expect(calculateResults(small, 'fehlerbaum').reliability.value)
      .toBeCloseTo(calculateResults(small, 'zuverlaessigkeitsdiagramm').reliability.value!, 12)
  })

  it('leitet Codex\' Fall ab: 13 Diamanten mit gemeinsamer Zwischenkomponente, ein Zweig der letzten Stufe gelöscht', () => {
    const edges = diamonds(13).split(' ').filter(pair => !pair.includes('b12')).join(' ')
    const shared = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`m${i}`, 'm']))
    const source = rbd(edges, [], shared)
    const { fehlerbaum, project } = derived(source)
    expect(faultTreeMatches(fehlerbaum, source.diagram, project.components)).toBe(true)
    expect(calculateResults(project, 'fehlerbaum').reliability.value)
      .toBeCloseTo(calculateResults(project, 'zuverlaessigkeitsdiagramm').reliability.value!, 12)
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

  it('bricht bei einer Ableitungsgrenze ab und lässt beide Diagramme unverändert (Codex-Review PR #87)', () => {
    const before = derived(rbd('x>y'))
    const source = rbd('a>b b>c')
    const project = {
      ...source.project,
      components: { ...source.project.components, ...before.project.components },
      diagrams: { ...source.project.diagrams, fehlerbaum: before.fehlerbaum },
    }
    const result = leaveRbd(project, emptyDiagram(), { maxElements: 2 })
    expect(result.kind).toBe('failed')
    if (result.kind !== 'failed') return
    expect(result.message).toContain('konnte nicht abgeleitet werden')
    expect(result.message).toContain('mehr als 2 Elemente')
    // leaveRbd() verändert das übergebene Projekt nie, bei einem Fehler gibt es kein neues.
    expect(project.diagrams.fehlerbaum).toBe(before.fehlerbaum)
    expect(project.diagrams.zuverlaessigkeitsdiagramm).toBe(source.diagram)
  })

  it('leert den Fehlerbaum nicht, wenn im Zuverlässigkeitsdiagramm nie etwas gebaut wurde', () => {
    const tree = derived(rbd('a>b'))
    const project = { ...tree.project, diagrams: { ...tree.project.diagrams, zuverlaessigkeitsdiagramm: emptyDiagram() } }
    expect(leaveRbd(project, emptyDiagram())).toEqual({ kind: 'unchanged' })
  })
})
