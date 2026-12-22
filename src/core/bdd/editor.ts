import type { DiagramDocument, Point } from '../diagram'
import type { ComponentId, NodeId } from '../ids'
import { findCycle } from '../validation'

/**
 * Elemente des BDD-Editors (#4). Ein Knoten (Kreis) steht für eine Komponente und hat zwei
 * Ausgänge: „funktioniert“ (`low`, Richtung 0) und „ausgefallen“ (`high`, Richtung 1). Die
 * Endknoten 0 (Erfolg) und 1 (Ausfall) gibt es je höchstens einmal. Es gibt kein NOT: der
 * Editor kennt nur diese drei Elemente (monotone Funktionen, Konzept.md).
 */
export const BDD_NODE = 'BDD_NODE'
export const BDD_ZERO = 'BDD_ZERO'
export const BDD_ONE = 'BDD_ONE'
export const isBddTerminal = (kind: string) => kind === BDD_ZERO || kind === BDD_ONE

export type BddBranch = 'low' | 'high'
export const BDD_BRANCH_LABEL: Record<BddBranch, string> = { low: 'funktioniert', high: 'ausgefallen' }

export const BDD_NODE_SIZE = { w: 64, h: 64 }
export const BDD_TERMINAL_SIZE = { w: 56, h: 40 }
export const bddSizeOf = (kind: string) => isBddTerminal(kind) ? BDD_TERMINAL_SIZE : BDD_NODE_SIZE

/** Eingang: oben in der Mitte. */
export function bddInput(kind: string, position: Point): Point {
  return { x: position.x + bddSizeOf(kind).w / 2, y: position.y }
}

/** Ausgänge eines Knotens: unten links (funktioniert) und unten rechts (ausgefallen), auf dem Kreis. */
export function bddOutput(branch: BddBranch, position: Point): Point {
  const r = BDD_NODE_SIZE.w / 2
  const offset = r * Math.SQRT1_2
  return { x: position.x + r + (branch === 'low' ? -offset : offset), y: position.y + r + offset }
}

/** Kurve von einem Ausgang nach unten zum Eingang des Nachfolgers. */
export function bddEdgePoints(from: Point, to: Point): [Point, Point, Point, Point] {
  const bend = Math.max(28, Math.abs(to.y - from.y) / 2)
  return [from, { x: from.x, y: from.y + bend }, { x: to.x, y: to.y - bend }, to]
}

/**
 * Warum sich `from` (Ausgang `branch`) nicht mit `to` verbinden lässt, oder `undefined`.
 * Jeder Ausgang hat genau einen Nachfolger; Kreise sind nicht erlaubt.
 */
export function bddConnectError(diagram: DiagramDocument, from: NodeId, branch: BddBranch, to: NodeId): string | undefined {
  const source = diagram.nodes[from], target = diagram.nodes[to]
  if (!source || !target) return 'Unbekanntes Element.'
  if (source.kind !== BDD_NODE) return 'Endknoten haben keinen Ausgang.'
  if (from === to) return 'Ein Knoten kann nicht mit sich selbst verbunden werden.'
  if (diagram.edges.some(edge => edge.from === from && edge.fromPort === branch)) {
    return `Der Ausgang „${BDD_BRANCH_LABEL[branch]}“ ist schon verbunden. Lösche zuerst die bestehende Verbindung.`
  }
  const next = { ...diagram, edges: [...diagram.edges, { id: 'probe' as never, from, to, fromPort: branch }] }
  if (findCycle(next)) return 'Diese Verbindung würde einen Kreis erzeugen.'
  return undefined
}

/**
 * Monotonie (Codex-Review PR #98). Ohne NOT darf der Ausfall einer Komponente das System
 * nie wieder funktionieren lassen. Ein gezeichnetes BDD kann das trotzdem ausdrücken, etwa
 * „funktioniert“ → 1 und „ausgefallen“ → 0, auch verteilt über mehrere Knoten.
 *
 * Geprüft wird exakt: Die Funktion jeder Wurzel, deren erreichbarer Teil vollständig
 * verbunden ist, wird in ein reduziertes geordnetes BDD übersetzt (Komponenten-IDs sortiert).
 * In einem ROBDD ist die Funktion genau dann monoton, wenn an jedem Knoten der Zweig
 * „funktioniert“ höchstens dort ausfällt, wo auch „ausgefallen“ ausfällt (low ≤ high).
 */
type Ref = number // 0 und 1 sind die Endknoten, ab 2 Entscheidungen
interface Decision { readonly variable: number; readonly low: Ref; readonly high: Ref }

class TooLarge extends Error {}

class Robdd {
  readonly nodes: (Decision | undefined)[] = [undefined, undefined]
  private readonly unique = new Map<string, Ref>()
  private readonly iteMemo = new Map<string, Ref>()
  private readonly limit: number
  constructor(limit: number) { this.limit = limit }
  mk(variable: number, low: Ref, high: Ref): Ref {
    if (low === high) return low
    const key = `${variable},${low},${high}`
    let ref = this.unique.get(key)
    if (ref === undefined) {
      if (this.nodes.length >= this.limit) throw new TooLarge()
      ref = this.nodes.length
      this.nodes.push({ variable, low, high })
      this.unique.set(key, ref)
    }
    return ref
  }
  private top(ref: Ref) { return ref < 2 ? Infinity : this.nodes[ref]!.variable }
  private cofactor(ref: Ref, variable: number, value: 0 | 1): Ref {
    const node = this.nodes[ref]
    if (!node || node.variable !== variable) return ref
    return value ? node.high : node.low
  }
  /** if f then g else h */
  ite(f: Ref, g: Ref, h: Ref): Ref {
    if (f === 1) return g
    if (f === 0) return h
    if (g === h) return g
    if (g === 1 && h === 0) return f
    const key = `${f},${g},${h}`
    const known = this.iteMemo.get(key)
    if (known !== undefined) return known
    const v = Math.min(this.top(f), this.top(g), this.top(h))
    const result = this.mk(v,
      this.ite(this.cofactor(f, v, 0), this.cofactor(g, v, 0), this.cofactor(h, v, 0)),
      this.ite(this.cofactor(f, v, 1), this.cofactor(g, v, 1), this.cofactor(h, v, 1)))
    this.iteMemo.set(key, result)
    return result
  }
  /** Erster Knoten mit low ≰ high, oder `undefined`, wenn die Funktion monoton ist. */
  violation(root: Ref): Decision | undefined {
    const leqMemo = new Map<string, boolean>()
    const leq = (a: Ref, b: Ref): boolean => {
      if (a === 0 || b === 1 || a === b) return true
      if (a === 1 || b === 0) return false
      const key = `${a},${b}`
      const known = leqMemo.get(key)
      if (known !== undefined) return known
      const v = Math.min(this.top(a), this.top(b))
      const result = leq(this.cofactor(a, v, 0), this.cofactor(b, v, 0)) && leq(this.cofactor(a, v, 1), this.cofactor(b, v, 1))
      leqMemo.set(key, result)
      return result
    }
    const seen = new Set<Ref>()
    const stack = [root]
    while (stack.length) {
      const ref = stack.pop()!
      const node = this.nodes[ref]
      if (!node || seen.has(ref)) continue
      seen.add(ref)
      if (!leq(node.low, node.high)) return node
      stack.push(node.low, node.high)
    }
    return undefined
  }
}

export type BddMonotonicity =
  | { readonly kind: 'monotone' }
  | { readonly kind: 'violation'; readonly component: ComponentId }
  /** Die Prüfung brauchte mehr als `maxNodes` ROBDD-Knoten und wurde abgebrochen. */
  | { readonly kind: 'tooLarge' }

/**
 * Reihenfolge der Komponenten, wie sie gezeichnet sind: Steht auf einer Verbindung Komponente
 * a über Komponente b, kommt a vor b. Ist das widerspruchsfrei (auf allen Pfaden dieselbe
 * Reihenfolge), ergibt eine topologische Sortierung genau diese Ordnung, auch wenn einzelne
 * Pfade Komponenten überspringen (Codex-Nachprüfung PR #98: eine reine Tiefensuche stellte
 * dann alle Komponenten des „funktioniert“-Pfads nach vorn). Gleichrangige Komponenten und
 * der Rest bei Widersprüchen folgen der Reihenfolge des ersten Erreichens (`firstSeen`).
 */
function drawnOrder(diagram: DiagramDocument, branchOf: ReadonlyMap<string, NodeId>, firstSeen: readonly ComponentId[]): ComponentId[] {
  const after = new Map<ComponentId, Set<ComponentId>>(firstSeen.map(component => [component, new Set()]))
  for (const [key, to] of branchOf) {
    const from = diagram.nodes[key.slice(0, key.lastIndexOf(':'))]?.componentRef
    const next = diagram.nodes[to]
    const target = next?.kind === BDD_NODE ? next.componentRef : undefined
    if (from && target && from !== target && after.has(from) && after.has(target)) after.get(from)!.add(target)
  }
  const indegree = new Map(firstSeen.map(component => [component, 0]))
  for (const targets of after.values()) for (const target of targets) indegree.set(target, indegree.get(target)! + 1)
  const order: ComponentId[] = []
  const placed = new Set<ComponentId>()
  while (order.length < firstSeen.length) {
    const ready = firstSeen.filter(component => !placed.has(component) && indegree.get(component) === 0)
    // Widerspruch (Kreis in der Reihenfolge): die früheste noch offene Komponente nehmen.
    const pick = ready[0] ?? firstSeen.find(component => !placed.has(component))!
    order.push(pick)
    placed.add(pick)
    for (const target of after.get(pick)!) indegree.set(target, indegree.get(target)! - 1)
  }
  return order
}

/**
 * Prüft jede vollständig verbundene Wurzel. Unvollständige Teile werden nicht geprüft; sie
 * werden es, sobald ihre letzte Verbindung gezogen wird.
 *
 * Variablenreihenfolge: wie gezeichnet (`drawnOrder`). Für ein geordnet gezeichnetes BDD
 * bleibt das ROBDD dadurch höchstens so groß wie die Zeichnung (Codex-Nachprüfung PR #98:
 * mit nach Identität sortierten Komponenten konnten schon 39 gezeichnete Knoten das Limit
 * sprengen). Ein Abbruch am Limit ist ein eigenes Ergebnis, kein Bestehen.
 */
export function bddMonotonicity(diagram: DiagramDocument, maxNodes = 100_000): BddMonotonicity {
  const branchOf = new Map<string, NodeId>()
  const hasParent = new Set<string>()
  for (const edge of diagram.edges) {
    if (!diagram.nodes[edge.from] || !diagram.nodes[edge.to]) continue
    branchOf.set(`${edge.from}:${edge.fromPort}`, edge.to)
    hasParent.add(edge.to)
  }
  const roots = Object.values(diagram.nodes).filter(node => node.kind === BDD_NODE && !hasParent.has(node.id))
  try {
    for (const root of roots) {
      const result = checkRoot(diagram, branchOf, root.id, maxNodes)
      if (result) return result
    }
  } catch (error) {
    if (error instanceof TooLarge) return { kind: 'tooLarge' }
    throw error
  }
  return { kind: 'monotone' }
}

/**
 * Prüft eine Wurzel für sich, mit eigener Variablenreihenfolge aus genau ihrem erreichbaren
 * Teil. Andere, etwa unvollständige Entwürfe auf derselben Fläche, beeinflussen die
 * Reihenfolge damit nicht (Codex-Nachprüfung PR #98). `undefined`: monoton oder noch offen.
 */
function checkRoot(diagram: DiagramDocument, branchOf: ReadonlyMap<string, NodeId>, rootId: NodeId, maxNodes: number): BddMonotonicity | undefined {
  const reachable = new Set<string>()
  const firstSeen: ComponentId[] = []
  const stack: NodeId[] = [rootId]
  while (stack.length) {
    const id = stack.pop()!
    if (reachable.has(id)) continue
    reachable.add(id)
    const node = diagram.nodes[id]
    if (!node) return undefined
    if (node.kind === BDD_ZERO || node.kind === BDD_ONE) continue
    // Unbekannter Typ aus einer importierten Datei: wie ein offener Teil nicht prüfen, statt
    // ihn im Compiler als Entscheidung zu lesen (Codex-Nachprüfung PR #98).
    if (node.kind !== BDD_NODE) return undefined
    const low = branchOf.get(`${id}:low`), high = branchOf.get(`${id}:high`)
    // Noch offen: nicht prüfen, bis die letzte Verbindung gezogen ist.
    if (!node.componentRef || low === undefined || high === undefined) return undefined
    if (!firstSeen.includes(node.componentRef)) firstSeen.push(node.componentRef)
    stack.push(high, low)
  }
  const ownBranches = new Map([...branchOf].filter(([key]) => reachable.has(key.slice(0, key.lastIndexOf(':')))))
  const components = drawnOrder(diagram, ownBranches, firstSeen)
  const index = new Map(components.map((component, i) => [component, i]))
  const manager = new Robdd(maxNodes)
  const compiled = new Map<string, Ref | null>()
  /** ROBDD der Funktion ab `id`, oder `null` bei einem Kreis aus einer importierten Datei. */
  const compile = (id: NodeId): Ref | null => {
    if (compiled.has(id)) return compiled.get(id)!
    compiled.set(id, null)
    const node = diagram.nodes[id]!
    let result: Ref | null
    if (node.kind === BDD_ZERO) result = 0
    else if (node.kind === BDD_ONE) result = 1
    else {
      const l = compile(branchOf.get(`${id}:low`)!), h = compile(branchOf.get(`${id}:high`)!)
      result = l === null || h === null ? null : manager.ite(manager.mk(index.get(node.componentRef!)!, 0, 1), h, l)
    }
    compiled.set(id, result)
    return result
  }
  const root = compile(rootId)
  if (root === null) return undefined
  const violation = manager.violation(root)
  return violation ? { kind: 'violation', component: components[violation.variable]! } : undefined
}

export const BDD_TOO_LARGE_MESSAGE = 'Das BDD ist zu groß, um zu prüfen, ob es monoton ist (keine Negation enthält). ' +
  'Ordne die Komponenten auf allen Pfaden in derselben Reihenfolge an oder verkleinere das BDD.'

export function bddMonotonicityMessage(component: string): string {
  return `Das BDD wäre nicht monoton: Bei „${component}“ würde ein Ausfall das System wieder funktionieren lassen. ` +
    'Das entspricht einer Negation, und die gibt es im BDD nicht.'
}
