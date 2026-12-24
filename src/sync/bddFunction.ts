import { buildBdd, type Bdd } from '../core/bdd'
import { BDD_NODE, BDD_NODE_SIZE, BDD_ONE, BDD_TERMINAL_SIZE, BDD_ZERO, bddEdgePoints, bddInput, bddOutput, buildBddFromBddDiagram } from '../core/bdd/editor'
import { sampleEdge } from '../shared/rbdGeometry'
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
 * Innerhalb einer Zeile stehen die Knoten in der Reihenfolge, in der eine Tiefensuche vom
 * ersten Knoten aus (erst „funktioniert“) sie erreicht; das hält Kreuzungen gering.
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
  const widest = Math.max(...rows.map(items => items.length))

  const sizeOf = (index: number) => index > 1 ? BDD_NODE_SIZE : BDD_TERMINAL_SIZE
  const kindOf = (index: number) => index > 1 ? BDD_NODE : index === 1 ? BDD_ONE : BDD_ZERO
  // Je BDD-Knoten eine Zeile und eine Spalte in halben Spaltenbreiten; Nachbarn in einer Zeile
  // liegen mindestens zwei halbe Spalten auseinander.
  const row = new Map<number, number>()
  const slot = new Map<number, number>()
  rows.forEach((items, r) => items.forEach((index, c) => {
    row.set(index, r)
    slot.set(index, widest - items.length + 2 * c)
  }))
  const links = decisions.flatMap(index => {
    const node = bdd.nodes[index]!
    return node.kind === 'decision' ? (['low', 'high'] as const).map(branch => ({ branch, from: index, to: node[branch] })) : []
  })
  const at = clearPaths(links, rows, row, slot, sizeOf, kindOf)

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
  return { ...base, nodes, edges, layout }
}

/** Abstand, den eine Verbindung zu fremden Knoten mindestens hält. */
const BDD_CLEARANCE = 8
/**
 * Rechenbudget für das Freiräumen, in geprüften Linienpunkten. Hält die Ableitung auch bei
 * großen BDDs unter etwa einer Drittelsekunde; ist es aufgebraucht, bleibt die bis dahin
 * beste Anordnung. Ein Zähler statt einer Uhr, damit das Ergebnis reproduzierbar bleibt.
 */
const BDD_CLEAR_BUDGET = 4_000_000
/** Zwei Knoten zugleich zu verschieben wird nur bei so wenigen beteiligten Knoten versucht. */
const BDD_PAIR_LIMIT = 12

type Link = { branch: 'low' | 'high'; from: number; to: number }
type Size = { w: number; h: number }

/**
 * Räumt die Wege der Verbindungen frei (Codex-Review PR #130) und liefert die linke obere Ecke
 * je Knoten. Läuft eine Verbindung durch einen fremden Knoten, wird ein beteiligter Knoten
 * (das Hindernis oder ein Ende der Verbindung) auf einen freien Platz seiner Zeile gesetzt,
 * und zwar auf den, der die Zahl der Überschneidungen am stärksten senkt. Es wird nur
 * verschoben, wenn die Zahl sinkt, deshalb endet die Suche immer. Bei einer Serie entsteht so
 * eine Treppe, bei der Parallelschaltung die gespiegelte.
 */
function clearPaths(
  links: readonly Link[],
  rows: readonly (readonly number[])[],
  row: ReadonlyMap<number, number>,
  slot: Map<number, number>,
  sizeOf: (index: number) => Size,
  kindOf: (index: number) => string,
): Map<number, Point> {
  const half = BDD_COLUMN / 2
  const position = (index: number): Point => ({
    x: BDD_MARGIN + slot.get(index)! * half + (BDD_NODE_SIZE.w - sizeOf(index).w) / 2,
    y: BDD_MARGIN + row.get(index)! * BDD_ROW,
  })
  const curve = (link: Link) => sampleEdge({ points: bddEdgePoints(bddOutput(link.branch, position(link.from)), bddInput(kindOf(link.to), position(link.to))) }, 96)
  let work = 0
  const hits = (link: Link, samples: readonly Point[], obstacle: number) => {
    if (obstacle === link.from || obstacle === link.to) return false
    work += samples.length
    const box = position(obstacle), { w, h } = sizeOf(obstacle)
    const left = box.x - BDD_CLEARANCE, right = box.x + w + BDD_CLEARANCE, top = box.y - BDD_CLEARANCE, bottom = box.y + h + BDD_CLEARANCE
    return samples.some(point => point.x > left && point.x < right && point.y > top && point.y < bottom)
  }
  const all = [...row.keys()]
  // Linienverläufe je Runde zwischengespeichert; neu berechnet werden nur die Verbindungen der
  // gerade verschobenen Knoten.
  let cached = new Map<Link, Point[]>()
  const moved = new Set<number>()
  const samplesOf = (link: Link) => moved.has(link.from) || moved.has(link.to) ? curve(link) : cached.get(link)!
  /** Überschneidungen, an denen einer der verschobenen Knoten beteiligt ist (als Hindernis oder als Ende). */
  const involving = () => {
    let count = 0
    for (const link of links) {
      const samples = samplesOf(link)
      if (moved.has(link.from) || moved.has(link.to)) {
        for (const obstacle of all) if (hits(link, samples, obstacle)) count++
      } else {
        for (const index of moved) if (hits(link, samples, index)) count++
      }
    }
    return count
  }
  const collided = () => {
    const found = new Set<number>()
    for (const link of links) {
      const samples = cached.get(link)!
      for (const obstacle of all) if (hits(link, samples, obstacle)) found.add(obstacle).add(link.from).add(link.to)
    }
    return found
  }
  const freeSlots = (index: number, low: number, high: number) => {
    const taken = rows[row.get(index)!]!.filter(other => other !== index).map(other => slot.get(other)!)
    const result: number[] = []
    for (let to = low; to <= high; to++) if (to !== slot.get(index) && !taken.some(other => Math.abs(other - to) < 2)) result.push(to)
    return result
  }
  {
    for (let round = 0; round < 400 && work < BDD_CLEAR_BUDGET; round++) {
      cached = new Map(links.map(link => [link, curve(link)]))
      const candidates = [...collided()]
      if (!candidates.length) break
      const slots = [...slot.values()]
      const low = Math.min(...slots) - 4, high = Math.max(...slots) + 4
      let best: { moves: [number, number][]; gain: number; distance: number } | undefined
      const consider = (moves: [number, number][], gain: number) => {
        const distance = moves.reduce((sum, [, to]) => sum + Math.abs(to), 0)
        if (gain > 0 && (!best || gain > best.gain || (gain === best.gain && distance < best.distance))) best = { moves, gain, distance }
      }
      // Ein Knoten auf einen anderen Platz seiner Zeile.
      for (const index of candidates) {
        if (work >= BDD_CLEAR_BUDGET) break
        const original = slot.get(index)!
        moved.clear(); moved.add(index)
        const before = involving()
        for (const to of freeSlots(index, low, high)) {
          slot.set(index, to)
          consider([[index, to - original]], before - involving())
        }
        slot.set(index, original)
      }
      // Reicht keiner allein, zwei zugleich.
      if (!best && candidates.length <= BDD_PAIR_LIMIT) {
        for (const a of candidates) for (const b of candidates) {
          if (a >= b || work >= BDD_CLEAR_BUDGET) continue
          const originalA = slot.get(a)!, originalB = slot.get(b)!
          moved.clear(); moved.add(a).add(b)
          const before = involving()
          for (const toA of freeSlots(a, low, high)) {
            slot.set(a, toA)
            for (const toB of freeSlots(b, low, high)) {
              slot.set(b, toB)
              consider([[a, toA - originalA], [b, toB - originalB]], before - involving())
            }
            slot.set(b, originalB)
          }
          slot.set(a, originalA)
        }
      }
      moved.clear()
      if (!best) break
      for (const [index, delta] of (best as { moves: [number, number][] }).moves) slot.set(index, slot.get(index)! + delta)
    }
  }
  return new Map(all.map(index => [index, position(index)]))
}
