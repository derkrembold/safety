import { buildBdd, buildBddFromDiagram, isRbdTerminal, RBD_END, RBD_START, rbdFailureExpression, rbdTerminalProblems, type Bdd } from '../core/bdd'
import { emptyDiagram, listNodes, predecessorsOf, successorsOf, type DiagramDocument, type DiagramNode, type Edge, type Point } from '../core/diagram'
import { newEdgeId, newNodeId, type ComponentId, type NodeId } from '../core/ids'
import { factorExpression, type GateTree } from '../core/logic/factor'
import type { Project } from '../core/project'
import type { ComponentRegistry } from '../core/registry'
import { findCycle } from '../core/validation'
import { bddKey, bddTargetMatches, deriveBddDiagram, overwriteConfirm, type DiagramTab } from './bddFunction'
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
  // A diagram that was never created has the same content as an empty one. Otherwise
  // merely visiting the block-diagram tab of a new project would count as a change and
  // try to replace the fault tree with an empty one.
  const nodes = listNodes(diagram ?? emptyDiagram()).map(node => [node.id, node.kind, node.componentRef ?? ''] as const)
    .sort((a, b) => a[0].localeCompare(b[0]))
  const edges = (diagram?.edges ?? []).map(edge => [edge.from, edge.to] as const)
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
  const blocks = nodes.filter(node => !isRbdTerminal(node.kind))
  const unnamed = blocks.filter(node => node.componentRef === undefined || !Object.hasOwn(registry, node.componentRef))
  if (unnamed.length) problems.push(`${quotedList(unnamed.map(node => name(node.id)))} ohne Komponente.`)
  if (!blocks.length) problems.push('Es gibt noch keinen Block.')
  problems.push(...rbdTerminalProblems(diagram))
  const anfang = nodes.find(node => node.kind === RBD_START)
  const ende = nodes.find(node => node.kind === RBD_END)
  const has = (verb: [string, string], items: readonly unknown[]) => items.length === 1 ? verb[0] : verb[1]
  const cycle = findCycle(diagram)
  if (cycle) {
    problems.push(`Die Verbindungen bilden einen Kreis: ${[...cycle, cycle[0]!].map(name).join(' → ')}.`)
  } else {
    if (anfang && ende && diagram.edges.some(edge => edge.from === anfang.id && edge.to === ende.id)) {
      problems.push('Anfang und Ende sind direkt verbunden, ohne Block dazwischen.')
    }
    // An unconnected Anfang/Ende gets its own sentence, not a place in the lists below.
    const looseAnfang = anfang !== undefined && successorsOf(diagram, anfang.id).length === 0
    const looseEnde = ende !== undefined && predecessorsOf(diagram, ende.id).length === 0
    if (looseAnfang) problems.push('Der Anfang ist noch mit keinem Block verbunden.')
    if (looseEnde) problems.push('Das Ende ist noch mit keinem Block verbunden.')
    const starts = nodes.filter(node => predecessorsOf(diagram, node.id).length === 0 &&
      node !== anfang && !(looseEnde && node === ende))
    const ends = nodes.filter(node => successorsOf(diagram, node.id).length === 0 &&
      node !== ende && !(looseAnfang && node === anfang))
    if (anfang && starts.length) {
      problems.push(`${quotedList(starts.map(node => name(node.id)))} ${has(['hat', 'haben'], starts)} keinen Eingang. Jeder Block muss vom Anfang aus erreichbar sein.`)
    } else if (!anfang && starts.length > 1) {
      problems.push(`${quotedList(starts.map(node => name(node.id)))} ${starts.length === 2 ? 'haben beide' : 'haben alle'} keinen Eingang. Nur der Startblock darf ohne Eingang sein. Für eine Parallelschaltung am Anfang einen Anfang aus der Palette setzen.`)
    }
    if (ende && ends.length) {
      problems.push(`${quotedList(ends.map(node => name(node.id)))} ${has(['hat', 'haben'], ends)} keinen Ausgang. Jeder Block muss zum Ende führen.`)
    } else if (!ende && ends.length > 1) {
      problems.push(`${quotedList(ends.map(node => name(node.id)))} ${ends.length === 2 ? 'haben beide' : 'haben alle'} keinen Ausgang. Nur der Endblock darf ohne Ausgang sein. Für eine Parallelschaltung am Schluss ein Ende aus der Palette setzen.`)
    }
  }
  if (!problems.length) return undefined
  return `Das Zuverlässigkeitsdiagramm ist noch nicht vollständig. ${problems.join(' ')}`
}

function blockName(node: DiagramNode | undefined, registry: ComponentRegistry): string {
  if (!node) return '?'
  const component = node.componentRef !== undefined && Object.hasOwn(registry, node.componentRef)
    ? registry[node.componentRef] : undefined
  if (node.kind === RBD_START) return 'Anfang'
  if (node.kind === RBD_END) return 'Ende'
  return node.label ?? component?.name ?? node.kind
}

export function quotedList(names: readonly string[]): string {
  const quoted = names.map(name => `„${name}“`)
  return quoted.length < 2 ? quoted.join('') : `${quoted.slice(0, -1).join(', ')} und ${quoted.at(-1)}`
}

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
export function rbdGateTree(diagram: DiagramDocument, registry: ComponentRegistry, maxElements?: number): GateTree {
  return factorExpression(rbdFailureExpression(diagram, registry), flowOrder(diagram), maxElements)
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
  maxElements?: number,
): DiagramDocument {
  const base: DiagramDocument = {
    ...emptyDiagram('derived'),
    ...(previous?.annotations ? { annotations: previous.annotations } : {}),
    provenance: { origin: 'derived', derivedFrom: RBD, stale: false },
  }
  if (isEmptyDiagram(rbd)) return base
  return faultTreeFromGateTree(rbdGateTree(rbd, registry, maxElements), registry, base)
}

/**
 * Lays out an OR/AND tree as a fault tree with TOP at the top. Shared by the derivation
 * from the block diagram and from the BDD (#100).
 */
export function faultTreeFromGateTree(tree: GateTree, registry: ComponentRegistry, base: DiagramDocument): DiagramDocument {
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

export function functionKey(build: () => Bdd): string | undefined {
  try {
    return bddKey(build())
  } catch {
    return undefined
  }
}

/**
 * Whether the fault tree describes the same system as the block diagram. An incomplete
 * fault tree, or one too large to compare, counts as not matching, so the user is asked.
 *
 * Both BDDs use the block diagram's flow order, so the two blocks of a parallel pair sit
 * next to each other. The default alphabetical order separates them (a0..a29, b0..b29)
 * and exceeds the node limit already for a few dozen pairs, which would make every
 * derived fault tree of such a model look independent and prompt needlessly.
 */
export function faultTreeMatches(fehlerbaum: DiagramDocument, rbd: DiagramDocument, registry: ComponentRegistry): boolean {
  if (isEmptyDiagram(fehlerbaum)) return isEmptyDiagram(rbd)
  if (isEmptyDiagram(rbd)) return false
  const rbdVariables = flowOrder(rbd)
  const treeVariables = [...new Set(listNodes(fehlerbaum).flatMap(node => node.componentRef ?? []))]
  const order = [...rbdVariables, ...treeVariables.filter(id => !rbdVariables.includes(id))]
  const restrictedTo = (used: readonly ComponentId[]) => order.filter(id => used.includes(id))
  const left = functionKey(() => buildBddFromDiagram(fehlerbaum, registry, { variableOrder: restrictedTo(treeVariables) }))
  return left !== undefined && left === functionKey(() =>
    buildBdd(rbdFailureExpression(rbd, registry), { variableOrder: restrictedTo(rbdVariables) }))
}

/** What leaving a tab has to do (Konzept.md): nothing, block with a message, or derive. */
export type LeaveTab =
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'blocked'; readonly message: string }
  | { readonly kind: 'derive'; readonly project: Project; readonly confirm?: string }
  | { readonly kind: 'failed'; readonly message: string; readonly error: unknown }

/**
 * What leaving the block-diagram tab has to do (Konzept.md, issues #58, #84):
 * nothing if its content is unchanged since `entered`, block with a concrete message if
 * it is incomplete, otherwise derive the fault tree and the BDD. Overwriting a non-empty fault tree
 * that does not describe the system as it was on entering needs confirmation, e.g. an
 * independently built one from an older project file.
 */
export function leaveRbd(
  project: Project,
  entered: DiagramDocument | undefined,
  options: { maxElements?: number; maxBddNodes?: number } = {},
): LeaveTab {
  const rbd = project.diagrams[RBD] ?? emptyDiagram()
  if (contentSignature(rbd) === contentSignature(entered)) return { kind: 'unchanged' }
  const message = rbdBlockingMessage(rbd, project.components)
  if (message) return { kind: 'blocked', message }
  const previous = project.diagrams.fehlerbaum
  let fehlerbaum: DiagramDocument
  try {
    fehlerbaum = deriveFaultTree(rbd, project.components, previous, options.maxElements)
  } catch (error) {
    // A valid diagram can still exceed a size limit. Nothing has been changed at this
    // point, so both diagrams stay as they are (Codex-Review PR #87).
    const reason = error instanceof Error ? error.message : String(error)
    return {
      kind: 'failed',
      error,
      message: `Der Fehlerbaum konnte nicht abgeleitet werden (${reason}). Zuverlässigkeitsdiagramm und bisheriger Fehlerbaum bleiben unverändert.`,
    }
  }
  // #84: auch das BDD, in Flussreihenfolge (parallele Blöcke stehen nebeneinander).
  let bdd: DiagramDocument
  try {
    bdd = isEmptyDiagram(rbd)
      ? deriveBddDiagram({ root: 0, nodes: [], variableOrder: [] }, RBD, project.diagrams.bdd)
      : deriveBddDiagram(buildBdd(rbdFailureExpression(rbd, project.components), { variableOrder: flowOrder(rbd), maxNodes: options.maxBddNodes }), RBD, project.diagrams.bdd)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return {
      kind: 'failed',
      error,
      message: `Das BDD konnte nicht abgeleitet werden (${reason}). Zuverlässigkeitsdiagramm, Fehlerbaum und BDD bleiben unverändert.`,
    }
  }
  const next: Project = {
    ...project,
    modifiedAt: new Date().toISOString(),
    diagrams: { ...project.diagrams, fehlerbaum, bdd },
  }
  const before = entered ?? emptyDiagram()
  const overwritten: DiagramTab[] = []
  if (previous !== undefined && !isEmptyDiagram(previous) && !faultTreeMatches(previous, before, project.components)) overwritten.push('fehlerbaum')
  if (!bddTargetMatches(project.diagrams.bdd, rbdSourceExpression(before, project.components), flowOrder(before), project.components)) overwritten.push('bdd')
  const confirm = overwriteConfirm(overwritten, RBD)
  return confirm ? { kind: 'derive', project: next, confirm } : { kind: 'derive', project: next }
}

/** Ausfallausdruck eines vollständigen Zuverlässigkeitsdiagramms, sonst `undefined`. */
function rbdSourceExpression(diagram: DiagramDocument, registry: ComponentRegistry) {
  if (isEmptyDiagram(diagram) || rbdBlockingMessage(diagram, registry)) return undefined
  try {
    return rbdFailureExpression(diagram, registry)
  } catch {
    return undefined
  }
}
