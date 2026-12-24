import type { DiagramDocument, Point } from '../diagram'
import type { ComponentDefinition } from '../component'
import type { ComponentId, NodeId } from '../ids'
import type { Bdd, BddNode } from './types'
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

/** Höhe des Bogens über dem Ziel; passt in die Lücke zwischen zwei Zeilen der Ableitung (#84). */
export const BDD_SWEEP = 56

/**
 * Verbindung von einem Ausgang nach unten zum Eingang des Nachfolgers: ein symmetrischer
 * Bogen. Mit `lanes` (abgeleitete BDDs, `DiagramDocument.routing`) läuft eine Verbindung,
 * deren Ziel mehr als einen Bogen tiefer liegt, erst senkrecht unter dem Ausgang hinab (`lead`)
 * und biegt erst knapp über dem Ziel ab. Dazwischen beansprucht sie also nur eine senkrechte
 * Bahn, die die Anordnung der Ableitung freihält (Codex-Review PR #130).
 */
export function bddEdgeCurve(from: Point, to: Point, lanes = false): { readonly lead?: Point; readonly points: [Point, Point, Point, Point] } {
  const dy = to.y - from.y
  if (lanes && dy > BDD_SWEEP) {
    const start = { x: from.x, y: to.y - BDD_SWEEP }
    const bend = BDD_SWEEP / 2
    return { lead: from, points: [start, { x: from.x, y: start.y + bend }, { x: to.x, y: to.y - bend }, to] }
  }
  const bend = Math.max(28, Math.abs(dy) / 2)
  return { points: [from, { x: from.x, y: from.y + bend }, { x: to.x, y: to.y - bend }, to] }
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
  const compiled = compileRoot(diagram, branchOf, rootId, maxNodes)
  if (!compiled) return undefined
  const violation = compiled.manager.violation(compiled.root)
  return violation ? { kind: 'violation', component: compiled.components[violation.variable]! } : undefined
}

/**
 * ROBDD der Funktion ab `rootId`, mit eigener Variablenreihenfolge aus genau dem erreichbaren
 * Teil (`drawnOrder`). `undefined`, wenn dort noch etwas offen ist, ein unbekannter Typ
 * vorkommt (Codex-Nachprüfung PR #98) oder ein Kreis aus einer importierten Datei.
 * Wirft `TooLarge` am Limit.
 */
function compileRoot(diagram: DiagramDocument, branchOf: ReadonlyMap<string, NodeId>, rootId: NodeId, maxNodes: number) {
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
    if (node.kind !== BDD_NODE) return undefined
    const low = branchOf.get(`${id}:low`), high = branchOf.get(`${id}:high`)
    if (!node.componentRef || low === undefined || high === undefined) return undefined
    if (!firstSeen.includes(node.componentRef)) firstSeen.push(node.componentRef)
    stack.push(high, low)
  }
  const ownBranches = new Map([...branchOf].filter(([key]) => reachable.has(key.slice(0, key.lastIndexOf(':')))))
  const components = drawnOrder(diagram, ownBranches, firstSeen)
  const index = new Map(components.map((component, i) => [component, i]))
  const manager = new Robdd(maxNodes)
  const compiled = new Map<string, Ref | null>()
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
  return root === null ? undefined : { manager, root, components }
}

/**
 * Das gezeichnete BDD als reduziertes geordnetes BDD für die Berechnung (#99): dieselbe Form
 * wie aus Fehlerbaum und Zuverlässigkeitsdiagramm (`Bdd`), damit R(t), A, PFDavg, SIL und die
 * minimalen Schnittmengen mit genau derselben Mathematik entstehen. Verlangt ein vollständiges,
 * monotones BDD mit genau einer Wurzel und wirft sonst einen Fehler mit verständlicher Meldung.
 */
export function buildBddFromBddDiagram(diagram: DiagramDocument, registry: Readonly<Record<string, ComponentDefinition>>, maxNodes = 100_000): Bdd {
  const label = (id: NodeId) => {
    const ref = diagram.nodes[id]?.componentRef
    return ref ? registry[ref]?.name ?? ref : id
  }
  const branchOf = new Map<string, NodeId>()
  const hasParent = new Set<string>()
  for (const edge of diagram.edges) {
    if (!diagram.nodes[edge.from] || !diagram.nodes[edge.to]) continue
    // Aus einer Datei kann alles kommen; der Editor erzeugt nichts davon (Codex-Review PR #102).
    if (diagram.nodes[edge.from]!.kind !== BDD_NODE) throw new Error('Ein Endknoten hat eine ausgehende Verbindung.')
    if (edge.fromPort !== 'low' && edge.fromPort !== 'high') {
      throw new Error(`Eine Verbindung von „${label(edge.from)}“ hat keinen gültigen Ausgang.`)
    }
    const key = `${edge.from}:${edge.fromPort}`
    if (branchOf.has(key)) {
      throw new Error(`Der Ausgang „${BDD_BRANCH_LABEL[edge.fromPort]}“ von „${label(edge.from)}“ ist mehrfach verbunden.`)
    }
    branchOf.set(key, edge.to)
    hasParent.add(edge.to)
  }
  if (findCycle(diagram)) throw new Error('Das BDD enthält einen Kreis.')
  const nodes = Object.values(diagram.nodes)
  const unknown = nodes.find(node => node.kind !== BDD_NODE && !isBddTerminal(node.kind))
  if (unknown) throw new Error(`Unbekanntes Element „${unknown.kind}“.`)
  const decisions = nodes.filter(node => node.kind === BDD_NODE)
  if (!decisions.length) throw new Error('Es gibt noch keinen Knoten.')
  for (const node of decisions) {
    if (!node.componentRef || !registry[node.componentRef]) throw new Error(`Der Knoten „${label(node.id)}“ hat keine Komponente.`)
    for (const branch of ['low', 'high'] as const) {
      if (!branchOf.has(`${node.id}:${branch}`)) {
        throw new Error(`Der Ausgang „${BDD_BRANCH_LABEL[branch]}“ von „${label(node.id)}“ ist nicht verbunden.`)
      }
    }
  }
  const roots = decisions.filter(node => !hasParent.has(node.id))
  if (roots.length === 0) throw new Error('Das BDD enthält einen Kreis.')
  if (roots.length > 1) {
    throw new Error(`Es gibt mehrere oberste Knoten (${roots.map(node => `„${label(node.id)}“`).join(', ')}). Ein BDD braucht genau einen.`)
  }
  let compiled: ReturnType<typeof compileRoot>
  try {
    compiled = compileRoot(diagram, branchOf, roots[0]!.id, maxNodes)
  } catch (error) {
    if (error instanceof TooLarge) throw new Error(BDD_TOO_LARGE_MESSAGE, { cause: error })
    throw error
  }
  if (!compiled) throw new Error('Das BDD enthält einen Kreis.')
  // Kreisfrei, nur Knoten haben Ausgänge und es gibt genau eine Wurzel: damit hängt jeder
  // Knoten an ihr (jeder andere hat einen Vorgänger, und die Kette endet an der Wurzel).
  const { manager, root, components } = compiled
  const violation = manager.violation(root)
  if (violation) {
    const component = components[violation.variable]!
    throw new Error(bddMonotonicityMessage(registry[component]?.name ?? component))
  }
  // Nur Erreichbares übernehmen; Kinder stehen vor ihren Eltern (der Manager legt sie so an).
  const reachable = new Set<Ref>()
  const pending = [root]
  while (pending.length) {
    const ref = pending.pop()!
    if (reachable.has(ref)) continue
    reachable.add(ref)
    const node = manager.nodes[ref]
    if (node) pending.push(node.low, node.high)
  }
  const ids = [0, 1, ...[...reachable].filter(ref => ref >= 2).sort((a, b) => a - b)]
  const remap = new Map(ids.map((ref, i) => [ref, i]))
  return {
    root: remap.get(root)!,
    variableOrder: components,
    nodes: ids.map((ref): BddNode => {
      if (ref < 2) return { kind: 'terminal', value: ref as 0 | 1 }
      const node = manager.nodes[ref]!
      return { kind: 'decision', component: components[node.variable]!, low: remap.get(node.low)!, high: remap.get(node.high)! }
    }),
  }
}

export const BDD_TOO_LARGE_MESSAGE = 'Das BDD ist zu groß, um zu prüfen, ob es monoton ist (keine Negation enthält). ' +
  'Ordne die Komponenten auf allen Pfaden in derselben Reihenfolge an oder verkleinere das BDD.'

export function bddMonotonicityMessage(component: string): string {
  return `Das BDD wäre nicht monoton: Bei „${component}“ würde ein Ausfall das System wieder funktionieren lassen. ` +
    'Das entspricht einer Negation, und die gibt es im BDD nicht.'
}
