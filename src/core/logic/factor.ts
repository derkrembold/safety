import type { ComponentId } from '../ids'
import type { LogicExpr } from './expr'

export type GateTree =
  | { readonly kind: 'event'; readonly component: ComponentId }
  | { readonly kind: 'or' | 'and'; readonly children: readonly GateTree[] }

export class GateTreeLimitError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GateTreeLimitError'
  }
}

interface Term {
  readonly uid: number
  readonly kind: 'var' | 'and' | 'or'
  readonly component?: ComponentId
  readonly children: readonly Term[]
}

type Connective = 'and' | 'or'
const dualOf = (kind: Connective): Connective => kind === 'and' ? 'or' : 'and'

/**
 * Turns a monotone failure expression into a readable OR/AND tree (issue #58).
 *
 * Works directly on the expression DAG with three algebraic rules, applied bottom-up:
 * flattening (`OR(a, OR(b, c)) = OR(a, b, c)`), absorption (`OR(x, AND(x, y)) = x`) and
 * factoring out operands every child shares (`AND(OR(a, x), OR(b, x)) = OR(x, AND(a, b))`,
 * and the dual). Sub-expressions are interned, so equal parts are recognised as one.
 *
 * Factoring is what turns the block diagram's per-block formula back into series/parallel
 * form, including fully cross-connected stages (Derk's example of three parallel pairs in
 * series becomes `OR(B7, AND(B1,B4), AND(B2,B5), AND(B3,B6), B8)`). Where nothing can be
 * factored, e.g. the cross-element of a bridge, that component simply appears twice.
 *
 * Every expression node is processed once and shared parts stay shared, so this is
 * polynomial in the diagram's size -- unlike enumerating cut or path sets, which
 * explodes for a series of parallel pairs (Codex-Review PR #87). Only expanding the
 * result into a tree can duplicate shared parts, which `maxElements` bounds.
 * `order` only sorts children, so the result reads in flow direction.
 */
export function factorExpression(root: LogicExpr, order: readonly ComponentId[], maxElements = 2000): GateTree {
  const interned = new Map<string, Term>()
  const make = (kind: Term['kind'], children: readonly Term[], component?: ComponentId): Term => {
    const key = kind === 'var' ? `v:${component}` : `${kind}:${children.map(child => child.uid).sort((a, b) => a - b).join(',')}`
    let term = interned.get(key)
    if (!term) {
      term = { uid: interned.size, kind, component, children }
      interned.set(key, term)
    }
    return term
  }
  /** The operands of `term` when read as a `kind` connective. */
  const operands = (term: Term, kind: Connective): readonly Term[] => term.kind === kind ? term.children : [term]

  function combine(kind: Connective, input: readonly Term[]): Term {
    const unique = new Map<number, Term>()
    for (const child of input) for (const operand of operands(child, kind)) unique.set(operand.uid, operand)
    const present = new Set(unique.keys())
    const dual = dualOf(kind)
    const children = [...unique.values()]
      .filter(child => !(child.kind === dual && child.children.some(grandchild => present.has(grandchild.uid))))
    if (children.length === 1) return children[0]!
    const sets = children.map(child => operands(child, dual))
    const common = sets[0]!.filter(term => sets.every(set => set.includes(term)))
    if (common.length) {
      const rests = sets.map(set => set.filter(term => !common.includes(term)))
      if (rests.some(rest => rest.length === 0)) return combine(dual, common)
      return combine(dual, [...common, combine(kind, rests.map(rest => combine(dual, rest)))])
    }
    return make(kind, children)
  }

  // Iterative post-order over the shared DAG, each expression object handled once.
  const done = new Map<LogicExpr, Term>()
  const stack: { expr: LogicExpr; expanded: boolean }[] = [{ expr: root, expanded: false }]
  while (stack.length) {
    const { expr, expanded } = stack.pop()!
    if (done.has(expr)) continue
    if (expr.kind === 'var') {
      done.set(expr, make('var', [], expr.component))
    } else if (expr.kind === 'const') {
      throw new Error('Konstante Ausdrücke kommen in einem Zuverlässigkeitsdiagramm nicht vor.')
    } else if (expanded) {
      done.set(expr, combine(expr.kind, expr.children.map(child => done.get(child)!)))
    } else {
      stack.push({ expr, expanded: true })
      for (const child of expr.children) stack.push({ expr: child, expanded: false })
    }
  }

  const rank = new Map(order.map((id, index) => [id, index]))
  const firstRank = new Map<number, number>()
  const rankOf = (term: Term): number => {
    let value = firstRank.get(term.uid)
    if (value === undefined) {
      value = term.kind === 'var'
        ? rank.get(term.component!) ?? Number.MAX_SAFE_INTEGER
        : Math.min(...term.children.map(rankOf))
      firstRank.set(term.uid, value)
    }
    return value
  }
  let elements = 0
  const expand = (term: Term): GateTree => {
    if (++elements > maxElements) {
      throw new GateTreeLimitError(`Der Fehlerbaum hätte mehr als ${maxElements} Elemente.`)
    }
    if (term.kind === 'var') return { kind: 'event', component: term.component! }
    return { kind: term.kind, children: [...term.children].sort((a, b) => rankOf(a) - rankOf(b)).map(expand) }
  }
  return expand(done.get(root)!)
}
