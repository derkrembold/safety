import { describe, expect, it } from 'vitest'
import { RBD_END, RBD_START } from '../core/bdd'
import type { DiagramDocument, DiagramNode, Edge, Point } from '../core/diagram'
import { asComponentId, asEdgeId, asNodeId } from '../core/ids'
import { crosses, edgeBounds, edgeCurve, edgePath, RBD_BLOCK_HEIGHT, RBD_BLOCK_WIDTH, RBD_TURN, sampleEdge } from '../shared/rbdGeometry'
import { deriveRbd } from './faultTreeToRbd'

/**
 * Issue #94: the derived reliability block diagram must not route a connection through a
 * foreign block. Derk's project „Neues Projekt.safety (5).json“ showed Eingang 3 → Ende
 * running straight through Eingang 2, so it looked like a series.
 */

type Spec = string | GateSpec
interface GateSpec extends ReadonlyArray<Spec> { readonly 0: 'or' | 'and' }

function faultTree(spec: Spec): DiagramDocument {
  const nodes: Record<string, DiagramNode> = {}
  const edges: Edge[] = []
  const layout: Record<string, Point> = {}
  let next = 0
  let leaf = 0
  const build = (item: Spec, depth: number): string => {
    const id = `n${next++}`
    if (typeof item === 'string') {
      nodes[id] = { id: asNodeId(id), kind: 'basicEvent', componentRef: asComponentId(item), label: item }
      layout[id] = { x: leaf++ * 100, y: depth * 100 }
      return id
    }
    const [kind, ...children] = item as readonly [string, ...Spec[]]
    nodes[id] = { id: asNodeId(id), kind, label: id }
    const childIds = children.map(child => build(child, depth + 1))
    layout[id] = { x: layout[childIds[0]!]!.x, y: depth * 100 }
    for (const child of childIds) edges.push({ id: asEdgeId(`e${child}`), from: asNodeId(id), to: asNodeId(child) })
    return id
  }
  build(spec, 0)
  return { nodes, edges, layout, provenance: { origin: 'authored', stale: false } }
}

interface Rect { x: number; y: number; w: number; h: number }
const rectOf = (rbd: DiagramDocument, id: string): Rect => ({ ...rbd.layout[id]!, w: RBD_BLOCK_WIDTH, h: RBD_BLOCK_HEIGHT })
const inside = (p: Point, r: Rect) => p.x > r.x + 0.5 && p.x < r.x + r.w - 0.5 && p.y > r.y + 0.5 && p.y < r.y + r.h - 0.5
const name = (rbd: DiagramDocument, id: string) => rbd.nodes[id]!.componentRef ?? rbd.nodes[id]!.kind

/** Every connection that passes through a block other than its own two ends. */
function crossings(rbd: DiagramDocument): string[] {
  const found: string[] = []
  for (const edge of rbd.edges) {
    const a = rectOf(rbd, edge.from), b = rectOf(rbd, edge.to)
    const obstacles = Object.keys(rbd.nodes).filter(id => id !== edge.from && id !== edge.to).map(id => rectOf(rbd, id))
    const curve = edgeCurve({ x: a.x + a.w, y: a.y + a.h / 2 }, { x: b.x, y: b.y + b.h / 2 }, obstacles)
    const { box, position: corner } = edgeBounds(curve)
    const points = sampleEdge(curve, 400)
    for (const other of Object.keys(rbd.nodes)) {
      if (other === edge.from || other === edge.to) continue
      const r = rectOf(rbd, other)
      if (r.x >= corner.x + box.w || r.x + r.w <= corner.x || r.y >= corner.y + box.h || r.y + r.h <= corner.y) continue
      if (points.some(p => inside(p, r))) {
        found.push(`${name(rbd, edge.from)} → ${name(rbd, edge.to)} durch ${name(rbd, other)}`)
      }
    }
  }
  return found
}

function overlaps(rbd: DiagramDocument): string[] {
  const ids = Object.keys(rbd.nodes)
  const found: string[] = []
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const a = rectOf(rbd, ids[i]!), b = rectOf(rbd, ids[j]!)
    if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) found.push(`${name(rbd, ids[i]!)} / ${name(rbd, ids[j]!)}`)
  }
  return found
}

const position = (rbd: DiagramDocument, component: string) =>
  rbd.layout[Object.values(rbd.nodes).find(node => node.componentRef === component)!.id]!
const terminal = (rbd: DiagramDocument, kind: string) =>
  rbd.layout[Object.values(rbd.nodes).find(node => node.kind === kind)!.id]!

/** Deterministic random fault trees with distinct components (and some reused ones). */
function randomSpec(seed: number): Spec {
  let state = seed
  const random = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648 }
  let counter = 0
  const make = (depth: number): Spec => {
    if (depth > 3 || random() < 0.35) return random() < 0.15 && counter > 0 ? `c${Math.floor(random() * counter)}` : `c${counter++}`
    const children = Array.from({ length: 2 + Math.floor(random() * 3) }, () => make(depth + 1))
    return [random() < 0.5 ? 'or' : 'and', ...children] as unknown as GateSpec
  }
  return make(0)
}

const examples: [string, Spec][] = [
  ['Derks Beispiel UND(E3, ODER(E1, E2), ODER(E4, B1))', ['and', 'e3', ['or', 'e1', 'e2'], ['or', 'e4', 'b1']]],
  ['zwei Parallelgruppen hintereinander, die erste ungleich lang', ['or', ['and', 'x', ['or', 'y', 'z']], ['and', 'u', 'v']]],
  ['Serie', ['or', 'a', 'b', 'c']],
  ['Parallelschaltung', ['and', 'a', 'b', 'c']],
  ['Serie mit Parallelgruppe', ['or', 'a', ['and', 'b', 'c'], 'd']],
  ['Serie aus Parallelgruppen', ['or', ['and', 'a', 'b'], ['and', 'c', 'd', 'e']]],
  ['Parallelgruppe aus Serien', ['and', ['or', 'a', 'b'], ['or', 'c', 'd']]],
  ['tief verschachtelt', ['and', 'a', ['or', 'b', ['and', 'c', ['or', 'd', 'e', 'f']], 'g'], ['or', 'h', ['and', 'i', 'j']]]],
]

describe('Anordnung des abgeleiteten Zuverlässigkeitsdiagramms (#94)', () => {
  for (const [title, spec] of examples) {
    it(`keine Verbindung läuft durch einen fremden Block, keine Überlappung: ${title}`, () => {
      const rbd = deriveRbd(faultTree(spec))
      expect(crossings(rbd)).toEqual([])
      expect(overlaps(rbd)).toEqual([])
    })
  }

  it('gilt auch für 300 zufällige Fehlerbäume', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rbd = deriveRbd(faultTree(randomSpec(seed)))
      expect({ seed, crossings: crossings(rbd), overlaps: overlaps(rbd) }).toEqual({ seed, crossings: [], overlaps: [] })
    }
  })

  it('legt parallele Zweige in eigene Zeilen und Serien in eine Zeile (Derks Beispiel)', () => {
    const rbd = deriveRbd(faultTree(['and', 'e3', ['or', 'e1', 'e2'], ['or', 'e4', 'b1']]))
    const y = (c: string) => position(rbd, c).y
    expect(y('e1')).toBe(y('e2'))
    expect(y('e4')).toBe(y('b1'))
    expect(new Set([y('e3'), y('e1'), y('e4')]).size).toBe(3)
    expect(position(rbd, 'e2').x).toBeGreaterThan(position(rbd, 'e1').x)
  })

  it('setzt Anfang und Ende auf die Mitte der Zweige', () => {
    const rbd = deriveRbd(faultTree(['and', 'e3', ['or', 'e1', 'e2'], ['or', 'e4', 'b1']]))
    const ys = ['e3', 'e1', 'e4'].map(c => position(rbd, c).y)
    const middle = (Math.min(...ys) + Math.max(...ys)) / 2
    expect(terminal(rbd, RBD_START).y).toBe(middle)
    expect(terminal(rbd, RBD_END).y).toBe(middle)
  })
})

describe('Linienführung im Zuverlässigkeitsdiagramm (#94)', () => {
  const port = { from: { x: 144, y: 26 }, to: { x: 600, y: 206 } }

  it('bleibt ohne Hindernis die S-Kurve wie bisher, auch bei langen Verbindungen', () => {
    expect(edgeCurve({ x: 0, y: 0 }, { x: 100, y: 90 })).toEqual({
      points: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 90 }, { x: 100, y: 90 }],
    })
    expect(edgePath(edgeCurve({ x: 0, y: 0 }, { x: 100, y: 90 }))).toBe('M 0 0 C 50 0, 50 90, 100 90')
    expect(edgeCurve(port.from, port.to).lead).toBeUndefined()
  })

  it('führt eine lange Verbindung waagerecht und biegt erst vor dem Ziel ab, wenn die S-Kurve einen Block schneidet', () => {
    const blocker = { x: 300, y: 80, w: 144, h: 52 }
    expect(crosses(edgeCurve(port.from, port.to), [blocker])).toBe(true)
    const curve = edgeCurve(port.from, port.to, [blocker])
    expect(curve.lead).toEqual(port.from)
    expect(curve.points[0]).toEqual({ x: 600 - RBD_TURN, y: 26 })
    expect(edgePath(curve)).toBe(`M 144 26 L ${600 - RBD_TURN} 26 C ${600 - RBD_TURN / 2} 26, ${600 - RBD_TURN / 2} 206, 600 206`)
    expect(crosses(curve, [blocker])).toBe(false)
  })

  it('verdeckt keinen Block, an dem die bisherige S-Kurve vorbeiführte (Codex-Review PR #97)', () => {
    // Quelle (0, 0), fremder Block (350, 0), Ziel (600, 180), jeweils linke obere Ecke.
    const foreign = { x: 350, y: 0, w: 144, h: 52 }
    const curve = edgeCurve(port.from, port.to, [foreign])
    expect(curve.lead).toBeUndefined()
    expect(crosses(curve, [foreign])).toBe(false)
  })

  it('bleibt bei der S-Kurve, wenn auch die Alternative einen Block schneidet', () => {
    const both = [{ x: 300, y: 80, w: 144, h: 52 }, { x: 350, y: 0, w: 144, h: 52 }]
    expect(edgeCurve(port.from, port.to, both).lead).toBeUndefined()
  })

  it('lässt waagerechte und rückwärts laufende Verbindungen unverändert', () => {
    const everywhere = [{ x: -1000, y: -1000, w: 3000, h: 3000 }]
    expect(edgeCurve({ x: 0, y: 40 }, { x: 400, y: 40 }, everywhere).lead).toBeUndefined()
    expect(edgeCurve({ x: 400, y: 0 }, { x: 0, y: 90 }, everywhere).lead).toBeUndefined()
  })
})

describe('Schnittprüfung ohne Abtastung (Codex-Review PR #97)', () => {
  it('stimmt mit einer sehr dichten Abtastung überein, für 5000 zufällige Verbindungen und Blöcke', () => {
    let state = 7
    const random = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648 }
    const hit = (curve: ReturnType<typeof edgeCurve>, r: { x: number; y: number; w: number; h: number }) =>
      sampleEdge(curve, 4000).some(p => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h)
    for (let i = 0; i < 5000; i++) {
      const from = { x: random() * 400, y: random() * 400 }
      const to = { x: from.x + 140 + random() * 600, y: random() * 400 }
      const r = { x: from.x + random() * (to.x - from.x), y: random() * 450 - 25, w: RBD_BLOCK_WIDTH, h: RBD_BLOCK_HEIGHT }
      const blocker = { x: (from.x + to.x) / 2 - 72, y: (from.y + to.y) / 2 - 26, w: RBD_BLOCK_WIDTH, h: RBD_BLOCK_HEIGHT }
      for (const curve of [edgeCurve(from, to), edgeCurve(from, to, [blocker])]) {
        const shrunk = { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 }
        const grown = { x: r.x - 1, y: r.y - 1, w: r.w + 2, h: r.h + 2 }
        // Eindeutige Fälle (mehr als 1 px vom Rand) müssen übereinstimmen.
        if (hit(curve, shrunk)) expect(crosses(curve, [r], 0)).toBe(true)
        if (!hit(curve, grown)) expect(crosses(curve, [r], 0)).toBe(false)
      }
    }
  })

  it('braucht für sehr lange Verbindungen nicht länger als für kurze', () => {
    const blocks = Array.from({ length: 200 }, (_, i) => ({ x: 200 + i * 300, y: 300, w: RBD_BLOCK_WIDTH, h: RBD_BLOCK_HEIGHT }))
    const started = performance.now()
    for (let i = 0; i < 200; i++) crosses(edgeCurve({ x: 0, y: 0 }, { x: 1_000_000, y: 600 }), blocks)
    expect(performance.now() - started).toBeLessThan(200)
  })
})
