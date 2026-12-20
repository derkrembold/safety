import { describe, expect, it } from 'vitest'
import { createEmptyProject, type ComponentDefinition, type Project } from '../core'
import { rbdFailureExpression, RBD_END, RBD_START } from '../core/bdd'
import type { DiagramDocument, DiagramNode } from '../core/diagram'
import { asComponentId, asEdgeId, asNodeId } from '../core/ids'
import { calculateResults } from '../fehlerbaum/results'
import { deriveFaultTree, faultTreeMatches, leaveRbd, rbdBlockingMessage } from './rbdToFaultTree'

/**
 * Anfang und Ende im Zuverlässigkeitsdiagramm (#88). `anfang`/`ende` in den Kanten sind
 * die beiden neuen Elemente ohne Komponente, alle übrigen Namen Blöcke mit eigener
 * Komponente gleichen Namens (λ = 1e-4/h, also R = e^-1 bei t = 10000 h).
 */
function rbd(edges: string, blocks: string[] = []): Project {
  const pairs = edges.split(' ').filter(Boolean).map(pair => pair.split('>') as [string, string])
  const names = [...new Set([...blocks, ...pairs.flat()])]
  const components: Record<string, ComponentDefinition> = {}
  const nodes: Record<string, DiagramNode> = {}
  for (const name of names) {
    if (name.startsWith('anfang') || name.startsWith('ende')) {
      nodes[name] = { id: asNodeId(name), kind: name.startsWith('anfang') ? RBD_START : RBD_END }
    } else {
      components[name] = { id: asComponentId(name), name, failureRate: 1e-4 }
      nodes[name] = { id: asNodeId(name), kind: 'BLOCK', componentRef: asComponentId(name) }
    }
  }
  const diagram: DiagramDocument = {
    nodes,
    edges: pairs.map(([from, to], index) => ({ id: asEdgeId(`e${index}`), from: asNodeId(from), to: asNodeId(to) })),
    layout: Object.fromEntries(names.map((name, index) => [name, { x: index * 200, y: 32 }])),
    provenance: { origin: 'authored', stale: false },
  }
  const project = createEmptyProject('Test')
  return {
    ...project,
    parameters: { ...project.parameters, missionTimeHours: 10000 },
    components,
    diagrams: { ...project.diagrams, zuverlaessigkeitsdiagramm: diagram },
  }
}

const R = Math.exp(-1)
const reliability = (project: Project) => calculateResults(project, 'zuverlaessigkeitsdiagramm').reliability.value!

function shape(project: Project): string {
  const fehlerbaum = deriveFaultTree(project.diagrams.zuverlaessigkeitsdiagramm!, project.components)
  const children = (id: string) => fehlerbaum.edges.filter(edge => edge.from === id).map(edge => edge.to)
  const root = Object.keys(fehlerbaum.nodes).find(id => !fehlerbaum.edges.some(edge => edge.to === id))!
  const text = (id: string): string => {
    const node = fehlerbaum.nodes[id]!
    if (node.kind === 'basicEvent') return node.componentRef!
    return `${node.kind === 'or' ? 'ODER' : 'UND'}(${children(id).map(text).join(', ')})`
  }
  return text(root)
}

describe('Berechnung mit Anfang und Ende (#88)', () => {
  it('rechnet „Anfang → {A, B} → Ende“ als reine Parallelschaltung', () => {
    expect(reliability(rbd('anfang>a anfang>b a>ende b>ende'))).toBeCloseTo(1 - (1 - R) ** 2, 12)
  })

  it('ändert an einer Serie nichts', () => {
    expect(reliability(rbd('anfang>a a>b b>ende'))).toBeCloseTo(reliability(rbd('a>b')), 12)
    expect(reliability(rbd('a>b'))).toBeCloseTo(R * R, 12)
  })

  it('erlaubt eine Parallelschaltung nur am Schluss', () => {
    expect(reliability(rbd('a>b a>c b>ende c>ende'))).toBeCloseTo(R * (1 - (1 - R) ** 2), 12)
  })

  it('lehnt eine direkte Verbindung von Anfang und Ende sowie ein Diagramm ohne Block ab', () => {
    const direct = rbd('anfang>ende')
    expect(() => rbdFailureExpression(direct.diagrams.zuverlaessigkeitsdiagramm!, direct.components))
      .toThrow('keinen Block')
    const bypass = rbd('anfang>a a>ende anfang>ende')
    expect(() => rbdFailureExpression(bypass.diagrams.zuverlaessigkeitsdiagramm!, bypass.components))
      .toThrow('direkt verbunden')
  })
})

describe('Ableitung zum Fehlerbaum mit Anfang und Ende (#88)', () => {
  it('macht aus „Anfang → {A, B} → Ende“ ein UND, Anfang und Ende tauchen nicht auf', () => {
    const project = rbd('anfang>a anfang>b a>ende b>ende')
    expect(shape(project)).toBe('UND(a, b)')
    const fehlerbaum = deriveFaultTree(project.diagrams.zuverlaessigkeitsdiagramm!, project.components)
    expect(faultTreeMatches(fehlerbaum, project.diagrams.zuverlaessigkeitsdiagramm!, project.components)).toBe(true)
  })

  it('verbindet Serie und Parallelschaltung am Schluss', () => {
    expect(shape(rbd('anfang>a a>b a>c b>ende c>ende'))).toBe('ODER(a, UND(b, c))')
  })
})

describe('Meldungen mit Anfang und Ende (#88)', () => {
  const message = (project: Project) =>
    rbdBlockingMessage(project.diagrams.zuverlaessigkeitsdiagramm!, project.components)

  it('akzeptiert vollständige Diagramme mit und ohne Anfang/Ende', () => {
    expect(message(rbd('anfang>a anfang>b a>ende b>ende'))).toBeUndefined()
    expect(message(rbd('a>b'))).toBeUndefined()
  })

  it('meldet einen unverbundenen Anfang bzw. ein unverbundenes Ende eigens', () => {
    expect(message(rbd('a>b', ['anfang']))).toContain('Der Anfang ist noch mit keinem Block verbunden.')
    expect(message(rbd('a>b', ['ende']))).toContain('Das Ende ist noch mit keinem Block verbunden.')
  })

  it('nennt Blöcke, die vom Anfang aus nicht erreichbar sind oder nicht zum Ende führen', () => {
    expect(message(rbd('anfang>a a>ende b>ende'))).toContain('„b“ hat keinen Eingang. Jeder Block muss vom Anfang aus erreichbar sein.')
    expect(message(rbd('anfang>a anfang>b a>ende'))).toContain('„b“ hat keinen Ausgang. Jeder Block muss zum Ende führen.')
  })

  it('weist bei mehreren Enden ohne Ende-Element auf die Palette hin', () => {
    expect(message(rbd('a>b a>c'))).toContain('ein Ende aus der Palette setzen')
  })

  it('meldet ein Diagramm ganz ohne Block und eine direkte Verbindung', () => {
    expect(message(rbd('anfang>ende'))).toContain('Es gibt noch keinen Block.')
    expect(message(rbd('anfang>ende'))).toContain('direkt verbunden')
  })
})

describe('Regeln für Anfang und Ende auch bei importierten Modellen (Codex-Review PR #89)', () => {
  const rejects = (project: Project, text: string) => {
    const diagram = project.diagrams.zuverlaessigkeitsdiagramm!
    expect(rbdBlockingMessage(diagram, project.components)).toContain(text)
    expect(() => rbdFailureExpression(diagram, project.components)).toThrow(text)
    expect(leaveRbd(project, undefined).kind).toBe('blocked')
  }

  it('lehnt zwei Anfänge ab (Codex\' Fall: Anfang1 → Anfang2 → A → Ende)', () => {
    rejects(rbd('anfang>anfang2 anfang2>a a>ende'), 'Es gibt 2 Anfänge, erlaubt ist höchstens einer.')
  })

  it('lehnt zwei Enden ab', () => {
    rejects(rbd('a>ende ende>ende2'), 'Es gibt 2 Enden, erlaubt ist höchstens eines.')
  })

  it('lehnt einen Anfang mit Eingang und ein Ende mit Ausgang ab', () => {
    rejects(rbd('a>anfang anfang>b'), 'Der Anfang darf keinen Eingang haben.')
    rejects(rbd('a>ende ende>b'), 'Das Ende darf keinen Ausgang haben.')
  })

  it('lehnt Anfang oder Ende mit Komponente ab', () => {
    const project = rbd('anfang>a a>ende')
    const diagram = project.diagrams.zuverlaessigkeitsdiagramm!
    const withRef = {
      ...project,
      diagrams: {
        ...project.diagrams,
        zuverlaessigkeitsdiagramm: {
          ...diagram,
          nodes: { ...diagram.nodes, anfang: { ...diagram.nodes.anfang!, componentRef: asComponentId('a') } },
        },
      },
    }
    rejects(withRef, 'Anfang und Ende dürfen keine Komponente haben.')
  })
})
