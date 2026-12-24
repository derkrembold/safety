import { buildBdd, RBD_END, RBD_START } from '../core/bdd'
import { emptyDiagram, listNodes, type DiagramDocument, type DiagramNode, type Edge, type Point } from '../core/diagram'
import { newEdgeId, newNodeId, type ComponentId, type NodeId } from '../core/ids'
import type { LogicExpr } from '../core/logic/expr'
import { factorExpression, type GateTree } from '../core/logic/factor'
import { RBD_BLOCK_WIDTH, RBD_TURN } from '../shared/rbdGeometry'
import type { Project } from '../core/project'
import type { ComponentRegistry } from '../core/registry'
import { findCycle } from '../core/validation'
import { bddTargetMatches, deriveBddDiagram, overwriteConfirm, type DiagramTab } from './bddFunction'
import { contentSignature, faultTreeMatches, isEmptyDiagram, quotedList, type LeaveTab } from './rbdToFaultTree'

type Role = 'event' | 'or' | 'and' | 'probe'

/** Project kinds of fault-tree nodes, including the older editor names (`FaultTree.fromProject`). */
function roleOf(kind: string): Role | undefined {
  switch (kind) {
    case 'basicEvent': case 'standardeingang': return 'event'
    case 'or': case 'oder': return 'or'
    case 'and': case 'und': return 'and'
    case 'probe': case 'sonde': return 'probe'
    default: return undefined
  }
}

function elementName(node: DiagramNode | undefined, registry: ComponentRegistry): string {
  if (!node) return '?'
  const component = node.componentRef !== undefined && Object.hasOwn(registry, node.componentRef)
    ? registry[node.componentRef] : undefined
  return node.label ?? component?.name ?? node.kind
}

/** Inputs of a fault-tree element, left to right as drawn. */
function inputsOf(diagram: DiagramDocument, id: NodeId): NodeId[] {
  const x = (child: NodeId) => diagram.layout[child]?.x ?? 0
  return diagram.edges.filter(edge => edge.from === id).map(edge => edge.to).sort((a, b) => x(a) - x(b))
}

/**
 * Why the fault tree cannot be left right now, naming the elements concerned, or undefined
 * when it is complete (Konzept.md, issue #85). An unconnected probe makes the tree
 * incomplete, the same rule the result calculation already applies.
 */
export function faultTreeBlockingMessage(diagram: DiagramDocument, registry: ComponentRegistry): string | undefined {
  const nodes = listNodes(diagram)
  if (!nodes.length) return undefined
  const name = (node: DiagramNode) => elementName(node, registry)
  const problems: string[] = []
  if (diagram.edges.some(edge => !diagram.nodes[edge.from] || !diagram.nodes[edge.to])) {
    problems.push('Eine Verbindung führt zu einem Element, das es nicht mehr gibt.')
  }
  const unknown = nodes.filter(node => roleOf(node.kind) === undefined)
  if (unknown.length) problems.push(`${quotedList(unknown.map(name))}: unbekannter Elementtyp.`)
  const events = nodes.filter(node => roleOf(node.kind) === 'event')
  const unnamed = events.filter(node => node.componentRef === undefined || !Object.hasOwn(registry, node.componentRef))
  if (unnamed.length) problems.push(`${quotedList(unnamed.map(name))} ohne Komponente.`)
  const withInputs = events.filter(node => inputsOf(diagram, node.id).length > 0)
  if (withInputs.length) problems.push(`${quotedList(withInputs.map(name))}: Ein Standardeingang darf keine Eingänge haben.`)
  const gates = nodes.filter(node => roleOf(node.kind) === 'or' || roleOf(node.kind) === 'and')
  const open = gates.filter(node => inputsOf(diagram, node.id).length === 0)
  if (open.length) {
    problems.push(`${quotedList(open.map(name))} ${open.length === 1 ? 'hat' : 'haben'} noch keinen Eingang.`)
  }
  const probes = nodes.filter(node => roleOf(node.kind) === 'probe' && inputsOf(diagram, node.id).length !== 1)
  if (probes.length) {
    problems.push(`${quotedList(probes.map(name))}: Eine Sonde braucht genau einen Eingang.`)
  }
  const cycle = findCycle(diagram)
  if (cycle) {
    problems.push(`Die Verbindungen bilden einen Kreis: ${[...cycle, cycle[0]!].map(id => name(diagram.nodes[id]!)).join(' → ')}.`)
  } else {
    const tops = nodes.filter(node => !diagram.edges.some(edge => edge.to === node.id))
    if (tops.length > 1) {
      problems.push(`${quotedList(tops.map(name))} ${tops.length === 2 ? 'haben beide' : 'haben alle'} keinen Ausgang nach oben. Nur das TOP-Element darf ohne Ausgang sein.`)
    }
  }
  if (!problems.length) return undefined
  return `Der Fehlerbaum ist noch nicht vollständig. ${problems.join(' ')}`
}

/** The fault tree's failure expression, with probes passed through and components shared. */
export function faultTreeExpression(diagram: DiagramDocument): { expression: LogicExpr; order: ComponentId[] } {
  const top = listNodes(diagram).find(node => !diagram.edges.some(edge => edge.to === node.id))!
  const variables = new Map<ComponentId, LogicExpr>()
  const order: ComponentId[] = []
  const done = new Map<NodeId, LogicExpr>()
  const stack: { id: NodeId; expanded: boolean }[] = [{ id: top.id, expanded: false }]
  while (stack.length) {
    const { id, expanded } = stack.pop()!
    if (done.has(id)) continue
    const node = diagram.nodes[id]!
    const role = roleOf(node.kind)!
    const inputs = inputsOf(diagram, id)
    if (role === 'event') {
      const component = node.componentRef!
      if (!variables.has(component)) {
        variables.set(component, { kind: 'var', component })
        order.push(component)
      }
      done.set(id, variables.get(component)!)
    } else if (!expanded) {
      stack.push({ id, expanded: true })
      // Reversed, so the leftmost input is resolved (and ranked) first.
      for (const input of [...inputs].reverse()) stack.push({ id: input, expanded: false })
    } else if (role === 'probe') {
      done.set(id, done.get(inputs[0]!)!)
    } else {
      done.set(id, { kind: role, children: inputs.map(input => done.get(input)!) })
    }
  }
  return { expression: done.get(top.id)!, order }
}

/** Upper bound for the connections of a derived block diagram (see `deriveRbd`). */
export const MAX_RBD_EDGES = 5000

/** Column pitch: the gap between two columns leaves room for a connection to turn (#94). */
const COLUMN = RBD_BLOCK_WIDTH + RBD_TURN + 8
const ROW = 90
const MARGIN = 40

/** Series-parallel structure of the derived diagram, for the layout (#94). */
type Shape =
  | { kind: 'block'; id: NodeId }
  | { kind: 'series' | 'parallel'; parts: Shape[] }

const columnsOf = (shape: Shape): number => shape.kind === 'block' ? 1
  : shape.kind === 'series' ? shape.parts.reduce((sum, part) => sum + columnsOf(part), 0)
  : Math.max(...shape.parts.map(columnsOf))
const rowsOf = (shape: Shape): number => shape.kind === 'block' ? 1
  : shape.kind === 'series' ? Math.max(...shape.parts.map(rowsOf))
  : shape.parts.reduce((sum, part) => sum + rowsOf(part), 0)

/**
 * A block diagram equivalent to the fault tree (Konzept.md: OR → series, AND → parallel),
 * always with Anfang and Ende (#88), laid out from left to right.
 *
 * Series parts are joined by connecting every exit of one part to every entry of the
 * next. Without junction points this is exactly a series composition: reaching any exit
 * of the first part lets the signal continue through any entry of the second. The number
 * of connections can therefore grow quadratically with the number of blocks (two large
 * parallel groups in series), so it is bounded by `maxEdges` before any is created.
 *
 * Layout (#94): series parts stand side by side, parallel branches one below the other,
 * each branch in its own band of rows and starting in the group's first column; parts
 * are centred vertically, so Anfang and Ende sit at the middle. Every block of a branch
 * stays inside its band, and nothing stands to the right of a part's exit within that
 * part, so a connection that runs straight in its row and turns in the gap before its
 * target (`edgeCurve`) never crosses a foreign block.
 */
export function deriveRbd(
  fehlerbaum: DiagramDocument,
  previous?: DiagramDocument,
  maxElements?: number,
  maxEdges = MAX_RBD_EDGES,
): DiagramDocument {
  const base: DiagramDocument = {
    ...emptyDiagram('derived'),
    ...(previous?.annotations ? { annotations: previous.annotations } : {}),
    provenance: { origin: 'derived', derivedFrom: 'fehlerbaum', stale: false },
  }
  if (isEmptyDiagram(fehlerbaum)) return base

  const { expression, order } = faultTreeExpression(fehlerbaum)
  const tree = factorExpression(expression, order, maxElements)
  const nodes: Record<string, DiagramNode> = Object.create(null)
  const edges: Edge[] = []
  const add = (node: DiagramNode) => { nodes[node.id] = node }
  const connect = (from: readonly NodeId[], to: readonly NodeId[]) => {
    if (edges.length + from.length * to.length > maxEdges) {
      throw new RbdLimitError(`Das Zuverlässigkeitsdiagramm hätte mehr als ${maxEdges} Verbindungen.`)
    }
    for (const a of from) for (const b of to) edges.push({ id: newEdgeId(), from: a, to: b, fromPort: 'right', toPort: 'left' })
  }
  const build = (item: GateTree): { entries: NodeId[]; exits: NodeId[]; shape: Shape } => {
    if (item.kind === 'event') {
      const id = newNodeId()
      add({ id, kind: 'BLOCK', componentRef: item.component })
      return { entries: [id], exits: [id], shape: { kind: 'block', id } }
    }
    const parts = item.children.map(build)
    const shapes = parts.map(part => part.shape)
    if (item.kind === 'and') {
      return { entries: parts.flatMap(part => part.entries), exits: parts.flatMap(part => part.exits), shape: { kind: 'parallel', parts: shapes } }
    }
    for (let i = 1; i < parts.length; i++) connect(parts[i - 1]!.exits, parts[i]!.entries)
    return { entries: parts[0]!.entries, exits: parts.at(-1)!.exits, shape: { kind: 'series', parts: shapes } }
  }
  const start = newNodeId()
  add({ id: start, kind: RBD_START })
  const body = build(tree)
  const end = newNodeId()
  add({ id: end, kind: RBD_END })
  connect([start], body.entries)
  connect(body.exits, [end])

  const layout: Record<string, Point> = Object.create(null)
  const put = (id: NodeId, column: number, row: number) => { layout[id] = { x: MARGIN + column * COLUMN, y: MARGIN + row * ROW } }
  const place = (shape: Shape, column: number, row: number, rows: number): void => {
    if (shape.kind === 'block') return put(shape.id, column, row + (rows - 1) / 2)
    if (shape.kind === 'series') {
      for (const part of shape.parts) { place(part, column, row, rows); column += columnsOf(part) }
      return
    }
    // The group's own rows are centred in the space it was given; each branch keeps its band.
    let top = row + (rows - rowsOf(shape)) / 2
    for (const part of shape.parts) { place(part, column, top, rowsOf(part)); top += rowsOf(part) }
  }
  const rows = rowsOf(body.shape)
  put(start, 0, (rows - 1) / 2)
  place(body.shape, 1, 0, rows)
  put(end, 1 + columnsOf(body.shape), (rows - 1) / 2)
  return { ...base, nodes, edges, layout }
}

export class RbdLimitError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RbdLimitError'
  }
}

/**
 * Content signature of a fault tree with the older editor kinds (`oder`, `und`, …) mapped to
 * their current names, and component references kept only on basic events. The editor
 * writes these normalized forms back on its first change, which must not count as a
 * change of content (Codex review of #93).
 */
function faultTreeSignature(diagram: DiagramDocument | undefined): string {
  if (!diagram) return contentSignature(undefined)
  const current: Record<Role, string> = { event: 'basicEvent', or: 'or', and: 'and', probe: 'probe' }
  const nodes = Object.fromEntries(listNodes(diagram).map(node => {
    const role = roleOf(node.kind)
    if (!role) return [node.id, node]
    const { componentRef, ...rest } = node
    return [node.id, { ...rest, kind: current[role], ...(role === 'event' && componentRef !== undefined ? { componentRef } : {}) }]
  }))
  return contentSignature({ ...diagram, nodes })
}

/**
 * What leaving the fault-tree tab has to do (Konzept.md, issue #85), the counterpart of
 * `leaveRbd`: nothing if its content is unchanged since `entered`, block with a concrete
 * message if it is incomplete, otherwise derive the block diagram. Overwriting a
 * non-empty block diagram that does not describe the system as it was on entering needs
 * confirmation.
 */
export function leaveFaultTree(
  project: Project,
  entered: DiagramDocument | undefined,
  options: { maxElements?: number; maxEdges?: number; maxBddNodes?: number } = {},
): LeaveTab {
  const fehlerbaum = project.diagrams.fehlerbaum ?? emptyDiagram()
  if (faultTreeSignature(fehlerbaum) === faultTreeSignature(entered)) return { kind: 'unchanged' }
  const message = faultTreeBlockingMessage(fehlerbaum, project.components)
  if (message) return { kind: 'blocked', message }
  const previous = project.diagrams.zuverlaessigkeitsdiagramm
  let rbd: DiagramDocument
  try {
    rbd = deriveRbd(fehlerbaum, previous, options.maxElements, options.maxEdges)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return {
      kind: 'failed',
      error,
      message: `Das Zuverlässigkeitsdiagramm konnte nicht abgeleitet werden (${reason}). Fehlerbaum und bisheriges Zuverlässigkeitsdiagramm bleiben unverändert.`,
    }
  }
  // #84: auch das BDD, in der Reihenfolge, in der die Komponenten im Fehlerbaum vorkommen.
  let bdd: DiagramDocument
  try {
    if (isEmptyDiagram(fehlerbaum)) {
      bdd = deriveBddDiagram({ root: 0, nodes: [], variableOrder: [] }, 'fehlerbaum', project.diagrams.bdd)
    } else {
      const { expression, order } = faultTreeExpression(fehlerbaum)
      bdd = deriveBddDiagram(buildBdd(expression, { variableOrder: order, maxNodes: options.maxBddNodes }), 'fehlerbaum', project.diagrams.bdd)
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return {
      kind: 'failed',
      error,
      message: `Das BDD konnte nicht abgeleitet werden (${reason}). Fehlerbaum, Zuverlässigkeitsdiagramm und BDD bleiben unverändert.`,
    }
  }
  const next: Project = {
    ...project,
    modifiedAt: new Date().toISOString(),
    diagrams: { ...project.diagrams, zuverlaessigkeitsdiagramm: rbd, bdd },
  }
  const before = entered ?? emptyDiagram()
  const source = faultTreeSourceExpression(before, project.components)
  const overwritten: DiagramTab[] = []
  if (previous !== undefined && !isEmptyDiagram(previous) && !faultTreeMatches(before, previous, project.components)) overwritten.push('zuverlaessigkeitsdiagramm')
  if (!bddTargetMatches(project.diagrams.bdd, source?.expression, source?.order ?? [], project.components)) overwritten.push('bdd')
  const confirm = overwriteConfirm(overwritten, 'fehlerbaum')
  return confirm ? { kind: 'derive', project: next, confirm } : { kind: 'derive', project: next }
}

/** Ausfallausdruck und Komponentenreihenfolge eines vollständigen Fehlerbaums, sonst `undefined`. */
function faultTreeSourceExpression(diagram: DiagramDocument, registry: ComponentRegistry) {
  if (isEmptyDiagram(diagram) || faultTreeBlockingMessage(diagram, registry)) return undefined
  try {
    return faultTreeExpression(diagram)
  } catch {
    return undefined
  }
}
