import type { ComponentId } from '../ids'

export type GateTree =
  | { readonly kind: 'event'; readonly component: ComponentId }
  | { readonly kind: 'or' | 'and'; readonly children: readonly GateTree[] }

type Family = readonly (readonly ComponentId[])[]

/**
 * Builds a readable OR/AND tree for a monotone failure function, given its minimal cut
 * sets and minimal path sets (issue #58).
 *
 * A monotone function with at least two variables is read-once (exactly a series-parallel
 * structure) iff at every level either its cut sets or its path sets fall apart into
 * variable-disjoint groups:
 *
 * - cut sets disjoint  ->  OR of the groups  (series in the block diagram)
 * - path sets disjoint ->  AND of the groups (parallel in the block diagram)
 *
 * This works on the function, not on the drawing, so a fully cross-connected stage (every
 * block of one parallel pair wired to both blocks of the next) still comes out as the
 * textbook "parallel pairs in series", although its graph is not series-parallel.
 *
 * Where neither family splits (a bridge, or one component used in several places), that
 * sub-function falls back to the OR of its minimal cut sets, which is always correct.
 * `order` only decides the order of children, so the result reads in flow direction.
 */
export function readOnceTree(cuts: Family, paths: Family, order: readonly ComponentId[]): GateTree {
  const rank = new Map(order.map((id, index) => [id, index]))
  const rankOf = (id: ComponentId) => rank.get(id) ?? Number.MAX_SAFE_INTEGER
  const firstRank = (ids: readonly ComponentId[]) => Math.min(...ids.map(rankOf))
  const event = (component: ComponentId): GateTree => ({ kind: 'event', component })

  function build(cuts: Family, paths: Family): GateTree {
    const variables = [...new Set(cuts.flat())].sort((a, b) => rankOf(a) - rankOf(b))
    if (variables.length === 1) return event(variables[0]!)
    const byCuts = groups(variables, cuts)
    if (byCuts.length > 1) {
      return {
        kind: 'or',
        children: byCuts.map(group => build(within(cuts, group), project(paths, group))),
      }
    }
    const byPaths = groups(variables, paths)
    if (byPaths.length > 1) {
      return {
        kind: 'and',
        children: byPaths.map(group => build(project(cuts, group), within(paths, group))),
      }
    }
    const sorted = [...cuts].sort((a, b) => firstRank(a) - firstRank(b))
    return {
      kind: 'or',
      children: sorted.map(cut => cut.length === 1
        ? event(cut[0]!)
        : { kind: 'and', children: [...cut].sort((a, b) => rankOf(a) - rankOf(b)).map(event) }),
    }
  }

  /** Connected components of the "occur together in one set" relation, in flow order. */
  function groups(variables: readonly ComponentId[], family: Family): ComponentId[][] {
    const parent = new Map(variables.map(id => [id, id]))
    const find = (id: ComponentId): ComponentId => {
      let root = id
      while (parent.get(root) !== root) root = parent.get(root)!
      parent.set(id, root)
      return root
    }
    for (const set of family) {
      for (const id of set.slice(1)) parent.set(find(id), find(set[0]!))
    }
    const byRoot = new Map<ComponentId, ComponentId[]>()
    for (const id of variables) {
      const root = find(id)
      byRoot.set(root, [...(byRoot.get(root) ?? []), id])
    }
    return [...byRoot.values()].sort((a, b) => firstRank(a) - firstRank(b))
  }

  return build(cuts, paths)
}

function within(family: Family, group: readonly ComponentId[]): Family {
  const members = new Set(group)
  return family.filter(set => set.every(id => members.has(id)))
}

/** Restricts every set to `group` and keeps only the minimal ones. */
function project(family: Family, group: readonly ComponentId[]): Family {
  const members = new Set(group)
  const projected = family
    .map(set => [...new Set(set.filter(id => members.has(id)))])
    .sort((a, b) => a.length - b.length)
  const minimal: ComponentId[][] = []
  for (const set of projected) {
    if (!minimal.some(kept => kept.every(id => set.includes(id)))) minimal.push(set)
  }
  return minimal
}
