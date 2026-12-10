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
 * gate -> input, while RBD edges run the opposite way, following signal flow from start
 * to end (issue #53). Instead this uses the classic two-terminal reliability-network
 * method: enumerate every simple path from the diagram's one required start block (no
 * incoming edge) to an end block (no outgoing edge). The system *works* iff at least one
 * path is entirely intact (every block on it works); by De Morgan's law the system
 * *fails* iff, for every such path, at least one block on it has failed:
 *
 * ```
 * failed  =  AND over paths ( OR over blocks on that path ( block has failed ) )
 * ```
 *
 * This is exactly the dualised convention from `src/core/logic/expr.ts` (also stated in
 * Konzept.md): blocks in series on one path OR their failures together (any one of them
 * failing already fails that path), independent parallel paths AND their failures
 * together (every path must fail before the system does). Working directly off
 * enumerated paths, rather than a recursive series/parallel-tree reduction, also covers
 * non-tree DAGs such as bridge networks, not just simple nested series/parallel
 * structures.
 *
 * If the diagram branches into several end blocks that never converge again, each is
 * treated as its own required deliverable: the system only works if the start can reach
 * *every* one of them. This was not otherwise specified by Issue #57 or Konzept.md, but
 * falls out for free from this method (a depth-first walk from the start simply ends --
 * and thereby completes a path -- at every block without a successor, whichever end
 * block that happens to be) and reduces to the ordinary single-end case whenever the
 * diagram does converge to one.
 */
export function buildBddFromRbdDiagram(
  diagram: DiagramDocument,
  registry: ComponentRegistry,
  options: BddBuildOptions = {},
): Bdd {
  const nodes = listNodes(diagram)
  if (!nodes.length) throw new BddError('Das Zuverlässigkeitsdiagramm ist leer.')
  const issues = [...validateGraphStructure(diagram), ...validateComponentRefs(diagram, registry)]
  if (issues.length) throw new BddError(issues.map(issue => issue.message).join('\n'))
  const componentOf = new Map<NodeId, ComponentId>()
  for (const node of nodes) {
    if (node.componentRef === undefined) throw new BddError(`Block ${node.id} ohne Komponentenidentität.`)
    componentOf.set(node.id, node.componentRef)
  }

  // `validateGraphStructure` already guarantees exactly one root for a non-empty,
  // cycle-free diagram (NO_ROOT/MULTIPLE_ROOTS would otherwise be in `issues` above).
  // That same guarantee also makes every node reachable from it: in a finite acyclic
  // graph with a single node that has no incoming edge, walking any node's predecessors
  // backwards cannot cycle and cannot regress forever, so it must terminate at that one
  // root -- which, reversed, is a forward path from the root to the node. The walk below
  // therefore visits every block.
  const start = rootNodes(diagram)[0]!

  const paths: NodeId[][] = []
  const current: NodeId[] = []
  function walk(id: NodeId) {
    current.push(id)
    const next = successorsOf(diagram, id)
    if (next.length === 0) paths.push([...current])
    else for (const successor of next) walk(successor)
    current.pop()
  }
  walk(start.id)

  const variables = new Map<ComponentId, LogicExpr>()
  const variable = (component: ComponentId): LogicExpr => {
    const existing = variables.get(component)
    if (existing) return existing
    const created: LogicExpr = { kind: 'var', component }
    variables.set(component, created)
    return created
  }
  const expr: LogicExpr = {
    kind: 'and',
    children: paths.map(path => ({
      kind: 'or' as const,
      children: path.map(id => variable(componentOf.get(id)!)),
    })),
  }
  return buildBdd(expr, options)
}
