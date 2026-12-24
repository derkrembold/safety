import { buildBdd, type Bdd } from '../core/bdd'
import { BDD_NODE, BDD_NODE_SIZE, BDD_ONE, BDD_TERMINAL_SIZE, BDD_ZERO, buildBddFromBddDiagram } from '../core/bdd/editor'
import { emptyDiagram, listNodes, type DiagramDocument, type DiagramNode, type Edge, type Point } from '../core/diagram'
import { newEdgeId, newNodeId, type ComponentId, type NodeId } from '../core/ids'
import { createExprBuilder } from '../core/logic/builder'
import { childrenOf, type LogicExpr } from '../core/logic/expr'

/**
 * Funktionsvergleich über BDDs, gemeinsam für alle Ableitungen zwischen Fehlerbaum,
 * Zuverlässigkeitsdiagramm und BDD. Hängt nur vom Kern ab, damit die Sync-Module sich nicht
 * gegenseitig importieren.
 */

/**
 * Canonical form of a BDD: for a fixed variable order a reduced ordered BDD is unique per
 * function, so equal keys mean equal functions. Numbered in a fixed DFS
 * order instead of nested strings, which would grow exponentially on shared nodes.
 */
export function bddKey(bdd: Bdd): string {
  const number = new Map<number, number>([[0, 0], [1, 1]])
  const rows: string[] = []
  const stack = [{ index: bdd.root, expanded: false }]
  while (stack.length) {
    const { index, expanded } = stack.pop()!
    if (number.has(index)) continue
    const node = bdd.nodes[index]!
    if (node.kind !== 'decision') continue
    if (expanded) {
      number.set(index, number.size)
      rows.push(`${node.component}:${number.get(node.low)}:${number.get(node.high)}`)
    } else {
      stack.push({ index, expanded: true }, { index: node.high, expanded: false }, { index: node.low, expanded: false })
    }
  }
  return `${number.get(bdd.root)}|${rows.join(';')}`
}

/**
 * Monotoner Ausdruck einer monotonen Funktion: An jedem Knoten gilt low ≤ high, also
 * f = low ∨ (x ∧ high). Gemeinsame Teile bleiben über das Interning des Builders geteilt.
 */
export function bddExpression(bdd: Bdd): LogicExpr {
  const builder = createExprBuilder()
  const done = new Map<number, LogicExpr>()
  for (let index = 0; index < bdd.nodes.length; index++) {
    const node = bdd.nodes[index]!
    // Kinder stehen vor ihren Eltern, deshalb genügt ein Durchlauf.
    done.set(index, node.kind === 'terminal'
      ? builder.constant(node.value === 1)
      : builder.or([done.get(node.low)!, builder.and([builder.var(node.component), done.get(node.high)!])]))
  }
  return done.get(bdd.root)!
}

export function variablesOf(expression: LogicExpr): ComponentId[] {
  const seen = new Set<LogicExpr>()
  const found = new Set<ComponentId>()
  const stack = [expression]
  while (stack.length) {
    const item = stack.pop()!
    if (seen.has(item)) continue
    seen.add(item)
    if (item.kind === 'var') found.add(item.component)
    stack.push(...childrenOf(item))
  }
  return [...found]
}

/**
 * Ob zwei Ausdrücke dieselbe Funktion beschreiben: gleiche Variablenreihenfolge, also gleiches
 * ROBDD. Zu groß zum Vergleichen gilt als verschieden; dann wird nachgefragt.
 */
export function sameFunction(a: LogicExpr, b: LogicExpr, preferred: readonly ComponentId[]): boolean {
  const used = [...new Set([...variablesOf(a), ...variablesOf(b)])]
  const order = [...preferred.filter(id => used.includes(id)), ...used.filter(id => !preferred.includes(id)).sort()]
  const key = (expression: LogicExpr) => {
    const own = new Set(variablesOf(expression))
    try {
      return bddKey(buildBdd(expression, { variableOrder: order.filter(id => own.has(id)) }))
    } catch {
      return undefined
    }
  }
  const left = key(a)
  return left !== undefined && left === key(b)
}


export type DiagramTab = 'fehlerbaum' | 'zuverlaessigkeitsdiagramm' | 'bdd'

const TITLE: Record<DiagramTab, { the: string; bare: string; pronoun: string }> = {
  fehlerbaum: { the: 'Der Fehlerbaum', bare: 'Fehlerbaum', pronoun: 'er' },
  zuverlaessigkeitsdiagramm: { the: 'Das Zuverlässigkeitsdiagramm', bare: 'Zuverlässigkeitsdiagramm', pronoun: 'es' },
  bdd: { the: 'Das BDD', bare: 'BDD', pronoun: 'es' },
}

/**
 * Rückfrage vor dem Überschreiben abgeleiteter Diagramme, die nicht zur Quelle beim Betreten
 * passen, oder `undefined`, wenn keines betroffen ist. Eine gemeinsame Frage für alle Ziele.
 */
export function overwriteConfirm(targets: readonly DiagramTab[], source: DiagramTab): string | undefined {
  if (!targets.length) return undefined
  const to = `zum ${TITLE[source].bare}`
  if (targets.length === 1) {
    const { the, pronoun } = TITLE[targets[0]!]
    const capital = pronoun[0]!.toUpperCase() + pronoun.slice(1)
    return `${the} passt nicht ${to}, ${pronoun} wurde unabhängig erstellt oder geändert. ${capital} wird jetzt überschrieben. Fortfahren?`
  }
  const names = targets.map(tab => TITLE[tab].bare)
  return `${names.slice(0, -1).join(', ')} und ${names.at(-1)} passen nicht ${to}, sie wurden unabhängig erstellt oder geändert. ${targets.length === 2 ? 'Beide' : 'Alle'} werden jetzt überschrieben. Fortfahren?`
}

/**
 * Ob ein vorhandenes BDD ohne Rückfrage ersetzt werden darf: Es ist leer, oder es beschreibt
 * dieselbe Funktion wie die Quelle beim Betreten (`source`, `undefined`, wenn die Quelle damals
 * leer oder unvollständig war). Ein unvollständiges oder nicht monotones BDD passt nie.
 */
export function bddTargetMatches(
  target: DiagramDocument | undefined,
  source: LogicExpr | undefined,
  order: readonly ComponentId[],
  registry: Parameters<typeof buildBddFromBddDiagram>[1],
): boolean {
  if (!target || !listNodes(target).length) return true
  if (!source) return false
  try {
    return sameFunction(bddExpression(buildBddFromBddDiagram(target, registry)), source, order)
  } catch {
    return false
  }
}

const BDD_ROW = 130
const BDD_COLUMN = 110
const BDD_MARGIN = 40

/**
 * Das BDD-Diagramm zu einem reduzierten geordneten BDD (#84): ein Knoten je Entscheidung, mit
 * der Komponente als Verweis (keine Kopien), „funktioniert“ (`low`) und „ausgefallen“
 * (`high`) als Ausgänge. Automatisches Layout von oben nach unten: eine Zeile je Komponente in
 * der Variablenreihenfolge, die Terminale 0 (links) und 1 (rechts) in der untersten Zeile.
 * Innerhalb einer Zeile stehen die Knoten unter den Ausgängen, die zu ihnen führen, und neben
 * den freigehaltenen Bahnen langer Verbindungen (`placeRows`).
 */
export function deriveBddDiagram(bdd: Bdd, derivedFrom: DiagramTab, previous?: DiagramDocument): DiagramDocument {
  const base: DiagramDocument = {
    ...emptyDiagram('derived'),
    ...(previous?.annotations ? { annotations: previous.annotations } : {}),
    provenance: { origin: 'derived', derivedFrom, stale: false },
  }
  if (bdd.root < 2) return base
  const reached: number[] = []
  const seen = new Set<number>()
  const visit = (index: number) => {
    if (seen.has(index)) return
    seen.add(index)
    reached.push(index)
    const node = bdd.nodes[index]!
    if (node.kind === 'decision') { visit(node.low); visit(node.high) }
  }
  visit(bdd.root)
  const decisions = reached.filter(index => index > 1)
  const rank = new Map(bdd.variableOrder.map((id, i) => [id, i]))
  const levels = [...new Set(decisions.map(index => rank.get((bdd.nodes[index] as { component: ComponentId }).component)!))].sort((a, b) => a - b)
  const rowOfLevel = new Map(levels.map((level, i) => [level, i]))
  const rows: number[][] = levels.map(() => [])
  for (const index of decisions) rows[rowOfLevel.get(rank.get((bdd.nodes[index] as { component: ComponentId }).component)!)!]!.push(index)
  const terminals = [0, 1].filter(index => seen.has(index))
  rows.push(terminals)

  const sizeOf = (index: number) => index > 1 ? BDD_NODE_SIZE : BDD_TERMINAL_SIZE
  const row = new Map<number, number>()
  rows.forEach((items, r) => items.forEach(index => row.set(index, r)))
  const links = decisions.flatMap(index => {
    const node = bdd.nodes[index]!
    return node.kind === 'decision' ? (['low', 'high'] as const).map(branch => ({ branch, from: index, to: node[branch] })) : []
  })
  const at = placeRows(links, rows, row, sizeOf)

  const ids = new Map<number, NodeId>()
  const nodes: Record<string, DiagramNode> = Object.create(null)
  const layout: Record<string, Point> = Object.create(null)
  const left = Math.min(...[...at.values()].map(point => point.x))
  for (const [index, point] of at) {
    const id = newNodeId()
    ids.set(index, id)
    const node = bdd.nodes[index]!
    nodes[id] = node.kind === 'decision'
      ? { id, kind: BDD_NODE, componentRef: node.component }
      : { id, kind: node.value === 1 ? BDD_ONE : BDD_ZERO }
    layout[id] = { x: Math.round(point.x - left + BDD_MARGIN), y: point.y }
  }
  const edges: Edge[] = links.map(({ branch, from, to }) => ({
    id: newEdgeId(), from: ids.get(from)!, to: ids.get(to)!, fromPort: branch, toPort: 'top',
  }))
  return { ...base, nodes, edges, layout, routing: 'lanes' }
}

/** Abstand, den eine senkrechte Bahn zu fremden Knoten mindestens hält. */
const BDD_CLEARANCE = 8

type Link = { branch: 'low' | 'high'; from: number; to: number }
type Size = { w: number; h: number }

/**
 * Anordnung mit freien Wegen (Codex-Review PR #130), Zeile für Zeile von oben nach unten.
 * Eine Verbindung über mehr als eine Zeile läuft senkrecht unter ihrem Ausgang hinab und biegt
 * erst in der Lücke über dem Ziel ab (`bddEdgeCurve`). Die Zeilen dazwischen halten diese
 * senkrechte Bahn frei: Ein Knoten, der in sie hineinragen würde, rückt nach rechts daneben.
 * Bögen über dem Ziel liegen in der Lücke zwischen zwei Zeilen, wo keine Knoten stehen.
 * Damit schneidet keine Verbindung einen fremden Knoten, ohne Suche und für jede Größe.
 *
 * Jeder Knoten strebt unter die Ausgänge, die zu ihm führen; die Terminale stehen in der
 * untersten Zeile, 0 links von 1. Liefert die linke obere Ecke je Knoten.
 */
function placeRows(
  links: readonly Link[],
  rows: readonly (readonly number[])[],
  row: ReadonlyMap<number, number>,
  sizeOf: (index: number) => Size,
): Map<number, Point> {
  const centre = new Map<number, number>()
  const portX = (link: Link) => centre.get(link.from)! + (link.branch === 'low' ? -1 : 1) * BDD_NODE_SIZE.w / 2 * Math.SQRT1_2
  const lanes: { x: number; from: number; to: number }[] = []
  rows.forEach((items, r) => {
    const blocked = lanes.filter(lane => lane.from < r && lane.to > r).map(lane => lane.x)
    const wish = (index: number) => {
      const incoming = links.filter(link => link.to === index).map(portX)
      return incoming.length ? incoming.reduce((sum, x) => sum + x, 0) / incoming.length : 0
    }
    const order = r === rows.length - 1 ? [...items] : [...items].sort((a, b) => wish(a) - wish(b))
    let cursor = -Infinity
    for (const index of order) {
      const half = sizeOf(index).w / 2
      let x = Math.max(wish(index), cursor + BDD_COLUMN)
      for (let moved = true; moved;) {
        moved = false
        for (const lane of blocked) {
          if (Math.abs(lane - x) < half + BDD_CLEARANCE) { x = lane + half + BDD_CLEARANCE + 1; moved = true }
        }
      }
      centre.set(index, x)
      cursor = x
    }
    for (const link of links) {
      if (row.get(link.from) === r && row.get(link.to)! > r + 1) lanes.push({ x: portX(link), from: r, to: row.get(link.to)! })
    }
  })
  return new Map([...centre].map(([index, x]) => [index, { x: x - sizeOf(index).w / 2, y: BDD_MARGIN + row.get(index)! * BDD_ROW }]))
}
