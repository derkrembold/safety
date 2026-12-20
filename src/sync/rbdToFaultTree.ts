import { buildBdd, buildBddFromDiagram, minimalCutSets, rbdFailureExpression } from '../core/bdd'
import { emptyDiagram, listNodes, predecessorsOf, successorsOf, type DiagramDocument, type DiagramNode, type Edge, type Point } from '../core/diagram'
import { newEdgeId, newNodeId, type ComponentId, type NodeId } from '../core/ids'
import type { LogicExpr } from '../core/logic/expr'
import { readOnceTree, type GateTree } from '../core/logic/readOnce'
import type { Project } from '../core/project'
import type { ComponentRegistry } from '../core/registry'
import { findCycle } from '../core/validation'
import { EVENT_SIZE, GATE_SIZE } from '../fehlerbaum/geometry'

const RBD = 'zuverlaessigkeitsdiagramm'

export function isEmptyDiagram(diagram: DiagramDocument | undefined): boolean {
  return !diagram || listNodes(diagram).length === 0
}

/**
 * The diagram's logical content: blocks, their components and connections, but not the
 * layout. Konzept.md: only content changes are carried over, moving blocks is not.
 */
export function contentSignature(diagram: DiagramDocument | undefined): string {
  if (!diagram) return '[]'
  const nodes = listNodes(diagram).map(node => [node.id, node.kind, node.componentRef ?? ''] as const)
    .sort((a, b) => a[0].localeCompare(b[0]))
  const edges = diagram.edges.map(edge => [edge.from, edge.to] as const)
    .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]))
  return JSON.stringify([nodes, edges])
}

/**
 * Why the block diagram cannot be left right now, naming the blocks concerned, or
 * undefined when it is complete (Konzept.md: a tab can only be left in a valid state).
 */
export function rbdBlockingMessage(diagram: DiagramDocument, registry: ComponentRegistry): string | undefined {
  const nodes = listNodes(diagram)
  if (!nodes.length) return undefined
  const name = (id: NodeId) => blockName(diagram.nodes[id], registry)
  const problems: string[] = []
  if (diagram.edges.some(edge => !diagram.nodes[edge.from] || !diagram.nodes[edge.to])) {
    problems.push('Eine Verbindung führt zu einem Block, den es nicht mehr gibt.')
  }
  const unnamed = nodes.filter(node => node.componentRef === undefined || !Object.hasOwn(registry, node.componentRef))
  if (unnamed.length) problems.push(`${list(unnamed.map(node => name(node.id)))} ohne Komponente.`)
  const cycle = findCycle(diagram)
  if (cycle) {
    problems.push(`Die Verbindungen bilden einen Kreis: ${[...cycle, cycle[0]!].map(name).join(' → ')}.`)
  } else {
    const starts = nodes.filter(node => predecessorsOf(diagram, node.id).length === 0)
    const ends = nodes.filter(node => successorsOf(diagram, node.id).length === 0)
    if (starts.length > 1) {
      problems.push(`${list(starts.map(node => name(node.id)))} ${starts.length === 2 ? 'haben beide' : 'haben alle'} keinen Eingang. Nur der Startblock darf ohne Eingang sein.`)
    }
    if (ends.length > 1) {
      problems.push(`${list(ends.map(node => name(node.id)))} ${ends.length === 2 ? 'haben beide' : 'haben alle'} keinen Ausgang. Nur der Endblock darf ohne Ausgang sein.`)
    }
  }
  if (!problems.length) return undefined
  return `Das Zuverlässigkeitsdiagramm ist noch nicht vollständig. ${problems.join(' ')}`
}

function blockName(node: DiagramNode | undefined, registry: ComponentRegistry): string {
  if (!node) return '?'
  const component = node.componentRef !== undefined && Object.hasOwn(registry, node.componentRef)
    ? registry[node.componentRef] : undefined
  return node.label ?? component?.name ?? node.kind
}

function list(names: readonly string[]): string {
  const quoted = names.map(name => `„${name}“`)
  return quoted.length < 2 ? quoted.join('') : `${quoted.slice(0, -1).join(', ')} und ${quoted.at(-1)}`
}

const dual = (expr: LogicExpr): LogicExpr =>
  expr.kind === 'and' ? { kind: 'or', children: expr.children.map(dual) }
    : expr.kind === 'or' ? { kind: 'and', children: expr.children.map(dual) }
      : expr

/** Components in flow order, so derived gates list their inputs from start to end. */
function flowOrder(diagram: DiagramDocument): ComponentId[] {
  const indegree = new Map(listNodes(diagram).map(node => [node.id, predecessorsOf(diagram, node.id).length]))
  const queue = listNodes(diagram).filter(node => indegree.get(node.id) === 0).map(node => node.id)
  const order: ComponentId[] = []
  while (queue.length) {
    const id = queue.shift()!
    const ref = diagram.nodes[id]?.componentRef
    if (ref !== undefined && !order.includes(ref)) order.push(ref)
    for (const next of successorsOf(diagram, id)) {
      indegree.set(next, indegree.get(next)! - 1)
      if (indegree.get(next) === 0) queue.push(next)
    }
  }
  return order
}

/** The OR/AND structure of a complete, non-empty block diagram (Serie → ODER, Parallel → UND). */
export function rbdGateTree(diagram: DiagramDocument, registry: ComponentRegistry): GateTree {
  const failure = rbdFailureExpression(diagram, registry)
  const cuts = minimalCutSets(buildBdd(failure))
  const paths = minimalCutSets(buildBdd(dual(failure)))
  return readOnceTree(cuts, paths, flowOrder(diagram))
}

const LEVEL_HEIGHT = 120
const MARGIN = 40
const SLOT_GAP = 32
/** Same per-character estimate as `canvasSize()` uses for the label right of an element. */
const LABEL_CHAR_WIDTH = 8

/**
 * A fault tree equivalent to `rbd`, laid out automatically with TOP at the top
 * (Konzept.md: a derived diagram gets its own layout, the source's is not carried over).
 * Comments already on the fault-tree canvas are kept; they belong to no element.
 */
export function deriveFaultTree(
  rbd: DiagramDocument,
  registry: ComponentRegistry,
  previous?: DiagramDocument,
): DiagramDocument {
  const base: DiagramDocument = {
    ...emptyDiagram('derived'),
    ...(previous?.annotations ? { annotations: previous.annotations } : {}),
    provenance: { origin: 'derived', derivedFrom: RBD, stale: false },
  }
  if (isEmptyDiagram(rbd)) return base

  const tree = rbdGateTree(rbd, registry)
  const nodes: Record<string, DiagramNode> = Object.create(null)
  const edges: Edge[] = []
  const layout: Record<string, Point> = Object.create(null)
  const counter = { or: 0, and: 0 }
  const labelOf = (item: GateTree) => item.kind === 'event'
    ? registry[item.component]?.name ?? item.component
    : `${item.kind === 'or' ? 'ODER' : 'UND'} ${++counter[item.kind]}`

  // Labels first (in reading order), so widths and numbering are known before placing.
  const labels = new Map<GateTree, string>()
  const label = (item: GateTree) => {
    labels.set(item, labelOf(item))
    if (item.kind !== 'event') item.children.forEach(label)
  }
  label(tree)
  const sizeOf = (item: GateTree) => item.kind === 'event' ? EVENT_SIZE : GATE_SIZE
  const ownWidth = (item: GateTree) => sizeOf(item).w + 10 + labels.get(item)!.length * LABEL_CHAR_WIDTH + SLOT_GAP
  const widths = new Map<GateTree, number>()
  const width = (item: GateTree): number => {
    const children = item.kind === 'event' ? 0 : item.children.reduce((sum, child) => sum + width(child), 0)
    const result = Math.max(ownWidth(item), children)
    widths.set(item, result)
    return result
  }
  width(tree)

  const place = (item: GateTree, left: number, depth: number): NodeId => {
    const id = newNodeId()
    const { w } = sizeOf(item)
    const slot = widths.get(item)!
    nodes[id] = item.kind === 'event'
      ? { id, kind: 'basicEvent', label: labels.get(item)!, componentRef: item.component }
      : { id, kind: item.kind, label: labels.get(item)! }
    // Centred over its own slot; the label to its right takes the slot's right part.
    const labelRoom = ownWidth(item) - w - SLOT_GAP
    layout[id] = { x: Math.round(left + (slot - w - labelRoom) / 2), y: MARGIN + depth * LEVEL_HEIGHT }
    if (item.kind !== 'event') {
      let cursor = left + (slot - item.children.reduce((sum, child) => sum + widths.get(child)!, 0)) / 2
      for (const child of item.children) {
        const childId = place(child, cursor, depth + 1)
        edges.push({ id: newEdgeId(), from: id, to: childId })
        cursor += widths.get(child)!
      }
    }
    return id
  }
  place(tree, MARGIN, 0)
  return { ...base, nodes, edges, layout }
}

/** Whether two diagrams describe the same system, compared by their minimal cut sets. */
function cutKey(build: () => ReturnType<typeof buildBdd>): string | undefined {
  try {
    return JSON.stringify(minimalCutSets(build()))
  } catch {
    return undefined
  }
}

export function faultTreeMatches(fehlerbaum: DiagramDocument, rbd: DiagramDocument, registry: ComponentRegistry): boolean {
  if (isEmptyDiagram(fehlerbaum)) return isEmptyDiagram(rbd)
  if (isEmptyDiagram(rbd)) return false
  const left = cutKey(() => buildBddFromDiagram(fehlerbaum, registry))
  return left !== undefined && left === cutKey(() => buildBdd(rbdFailureExpression(rbd, registry)))
}

export type LeaveRbd =
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'blocked'; readonly message: string }
  | { readonly kind: 'derive'; readonly project: Project; readonly confirm?: string }

/**
 * What leaving the block-diagram tab has to do (Konzept.md, issue #58):
 * nothing if its content is unchanged since `entered`, block with a concrete message if
 * it is incomplete, otherwise derive the fault tree. Overwriting a non-empty fault tree
 * that does not describe the system as it was on entering needs confirmation, e.g. an
 * independently built one from an older project file.
 */
export function leaveRbd(project: Project, entered: DiagramDocument | undefined): LeaveRbd {
  const rbd = project.diagrams[RBD] ?? emptyDiagram()
  if (contentSignature(rbd) === contentSignature(entered)) return { kind: 'unchanged' }
  const message = rbdBlockingMessage(rbd, project.components)
  if (message) return { kind: 'blocked', message }
  const previous = project.diagrams.fehlerbaum
  const fehlerbaum = deriveFaultTree(rbd, project.components, previous)
  const next: Project = {
    ...project,
    modifiedAt: new Date().toISOString(),
    diagrams: { ...project.diagrams, fehlerbaum },
  }
  const overwrites = previous !== undefined && !isEmptyDiagram(previous) &&
    !faultTreeMatches(previous, entered ?? emptyDiagram(), project.components)
  return overwrites
    ? { kind: 'derive', project: next, confirm: 'Der Fehlerbaum passt nicht zum Zuverlässigkeitsdiagramm, er wurde unabhängig erstellt oder geändert. Er wird jetzt überschrieben. Fortfahren?' }
    : { kind: 'derive', project: next }
}
