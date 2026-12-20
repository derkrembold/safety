import { listNodes, rootNodes, successorsOf, type DiagramDocument } from '../diagram'
import type { ComponentId, NodeId } from '../ids'
import type { LogicExpr } from '../logic/expr'
import type { ComponentRegistry } from '../registry'
import { validateComponentRefs, validateGraphStructure } from '../validation'
import { buildBdd } from './build'
import type { Bdd, BddBuildOptions } from './types'
import { BddError } from './types'

/**
 * Builds the system-failure {@link Bdd} for a Zuverlässigkeitsdiagramm (issue #57).
 *
 * The fault tree's `buildBddFromDiagram` cannot be reused here: its edges run
 * gate -> input, while RBD edges run the opposite way, following signal flow from the
 * diagram's one required start block to its one required end block (issue #53).
 *
 * This computes, for every block `n`, `failed(n)`: the system has failed counting only
 * from `n` onward to the end --
 *
 * ```
 * failed(end)  =  n has failed
 * failed(n)    =  n has failed  OR  ( AND over n's successors s of failed(s) )
 * ```
 *
 * i.e. the subsystem from `n` on has failed if `n` itself fails, or if *every* way
 * onward from `n` has failed. The overall result is `failed(start)`. This is exactly
 * the dualised convention from `src/core/logic/expr.ts` (also stated in Konzept.md): a
 * single successor ORs its own failure onto the chain (series: any one failing fails
 * it), several successors AND their failures together (parallel: every alternative must
 * fail). Expanding the diamond `a -> {b, c} -> d` by hand confirms this reduces to
 * `failed(a) = a OR d OR (b AND c)` -- the same formula a per-path AND-of-ORs would give
 * for that one topology, but computed through shared per-node sub-expressions instead of
 * enumerating paths (see the Codex-Review note below).
 *
 * Every node is computed at most once and memoised, so a merge point (several
 * predecessors sharing one successor, as at a diamond's far side) *reuses* that
 * successor's existing expression instead of re-expanding it per path. An earlier
 * version instead enumerated every start-to-end path explicitly and combined them with
 * one big AND-of-ORs; Codex's review of PR #78 measured that this is exponential in the
 * number of chained diamonds (2^k paths from only 3k+1 blocks for k diamonds in a row,
 * already seconds of synchronous UI-thread work for k in the teens) even though the
 * resulting BDD itself stays tiny -- the blow-up happened in expression construction,
 * before `buildBdd`'s own node-count limit ever got a chance to apply. The per-node
 * memoisation here is linear in the diagram's size instead.
 */
/** Anfang and Ende of a block diagram (#88): no component, they never fail. */
export const RBD_START = 'START'
export const RBD_END = 'END'
export const isRbdTerminal = (kind: string) => kind === RBD_START || kind === RBD_END

/**
 * Rules for Anfang/Ende that the generic graph checks do not cover (Codex-Review PR #89):
 * they only guarantee *some* single start and end, not that the typed elements sit there.
 * The palette already prevents these cases, but an imported file need not.
 */
export function rbdTerminalProblems(diagram: DiagramDocument): string[] {
  const nodes = listNodes(diagram)
  const problems: string[] = []
  const starts = nodes.filter(node => node.kind === RBD_START)
  const ends = nodes.filter(node => node.kind === RBD_END)
  if (starts.length > 1) problems.push(`Es gibt ${starts.length} Anfänge, erlaubt ist höchstens einer.`)
  if (ends.length > 1) problems.push(`Es gibt ${ends.length} Enden, erlaubt ist höchstens eines.`)
  if (starts.some(node => diagram.edges.some(edge => edge.to === node.id))) {
    problems.push('Der Anfang darf keinen Eingang haben.')
  }
  if (ends.some(node => diagram.edges.some(edge => edge.from === node.id))) {
    problems.push('Das Ende darf keinen Ausgang haben.')
  }
  if ([...starts, ...ends].some(node => node.componentRef !== undefined)) {
    problems.push('Anfang und Ende dürfen keine Komponente haben.')
  }
  return problems
}

export function buildBddFromRbdDiagram(
  diagram: DiagramDocument,
  registry: ComponentRegistry,
  options: BddBuildOptions = {},
): Bdd {
  return buildBdd(rbdFailureExpression(diagram, registry), options)
}

/** The system-failure expression behind {@link buildBddFromRbdDiagram}, before BDD construction. */
export function rbdFailureExpression(diagram: DiagramDocument, registry: ComponentRegistry): LogicExpr {
  const nodes = listNodes(diagram)
  if (!nodes.length) throw new BddError('Das Zuverlässigkeitsdiagramm ist leer.')
  const issues = [...validateGraphStructure(diagram), ...validateComponentRefs(diagram, registry)]
  if (issues.length) throw new BddError(issues.map(issue => issue.message).join('\n'))
  const terminalProblems = rbdTerminalProblems(diagram)
  if (terminalProblems.length) throw new BddError(terminalProblems.join(' '))
  // `validateGraphStructure` already guarantees exactly one root (start, no incoming
  // edge) for a non-empty, cycle-free diagram -- but not a unique end. Without this, a
  // diagram with several never-converging ends (e.g. `a -> b` and `a -> c`, no further
  // edges) would silently compute *some* ambiguous result (Codex-Review PR #78: not even
  // "every end individually required", despite an earlier version of this comment
  // claiming that) instead of being rejected as the incomplete model it is.
  const ends = nodes.filter(node => successorsOf(diagram, node.id).length === 0)
  if (ends.length !== 1) throw new BddError('Das Zuverlässigkeitsdiagramm muss genau einen Endpunkt haben.')
  const componentOf = new Map<NodeId, ComponentId>()
  for (const node of nodes) {
    if (isRbdTerminal(node.kind)) continue
    if (node.componentRef === undefined) throw new BddError(`Block ${node.id} ohne Komponentenidentität.`)
    componentOf.set(node.id, node.componentRef)
  }
  if (!componentOf.size) throw new BddError('Das Zuverlässigkeitsdiagramm enthält keinen Block.')

  const variables = new Map<ComponentId, LogicExpr>()
  const variable = (component: ComponentId): LogicExpr => {
    const existing = variables.get(component)
    if (existing) return existing
    const created: LogicExpr = { kind: 'var', component }
    variables.set(component, created)
    return created
  }

  // `null` stands for "can never fail": Anfang and Ende (#88) have no failure of their
  // own, and an onward part that reaches the Ende directly cannot fail either.
  const and = (parts: readonly (LogicExpr | null)[]): LogicExpr | null =>
    parts.some(part => part === null) ? null : { kind: 'and', children: parts as LogicExpr[] }
  const or = (a: LogicExpr | null, b: LogicExpr | null): LogicExpr | null =>
    a === null ? b : b === null ? a : { kind: 'or', children: [a, b] }

  // Iterative post-order (two-phase stack, as in `buildBddFromElements`): push a node
  // unexpanded, then its successors; a node is only resolved once every successor
  // already has a cached `failed` expression, so children are always ready first.
  const start = rootNodes(diagram)[0]!
  const failedFrom = new Map<NodeId, LogicExpr | null>()
  const stack: { id: NodeId; expanded: boolean }[] = [{ id: start.id, expanded: false }]
  while (stack.length) {
    const frame = stack.pop()!
    if (failedFrom.has(frame.id)) continue
    const next = successorsOf(diagram, frame.id)
    if (frame.expanded || next.length === 0) {
      const component = componentOf.get(frame.id)
      const ownFailure = component === undefined ? null : variable(component)
      failedFrom.set(frame.id, or(ownFailure, next.length === 0 ? null : and(next.map(id => failedFrom.get(id)!))))
      continue
    }
    stack.push({ id: frame.id, expanded: true })
    for (const successor of next) stack.push({ id: successor, expanded: false })
  }
  const failure = failedFrom.get(start.id)
  if (!failure) throw new BddError('Anfang und Ende sind direkt verbunden, ohne Block dazwischen.')
  return failure
}
