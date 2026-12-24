import { buildBdd, buildBddFromBddDiagram, BDD_TOO_LARGE_MESSAGE, bddMonotonicity, bddMonotonicityMessage, rbdFailureExpression, type Bdd } from '../core/bdd'
import { emptyDiagram, type DiagramDocument } from '../core/diagram'
import type { ComponentId } from '../core/ids'
import { createExprBuilder } from '../core/logic/builder'
import { childrenOf, type LogicExpr } from '../core/logic/expr'
import { factorExpression } from '../core/logic/factor'
import type { Project } from '../core/project'
import type { ComponentRegistry } from '../core/registry'
import { deriveRbd, faultTreeBlockingMessage, faultTreeExpression } from './faultTreeToRbd'
import { bddKey, faultTreeFromGateTree, isEmptyDiagram, rbdBlockingMessage, type LeaveTab } from './rbdToFaultTree'

/**
 * Fehlerbaum und Zuverlässigkeitsdiagramm aus dem BDD ableiten (#100), nach demselben
 * Synchronisationsmodell wie zwischen Fehlerbaum und Zuverlässigkeitsdiagramm (Konzept.md).
 */

const BDD = 'bdd'

/**
 * Inhalt des BDD ohne Anordnung. Anders als `contentSignature` gehört der Ausgang jeder
 * Verbindung dazu: Vertauschte Ausgänge sind eine andere Funktion.
 */
export function bddSignature(diagram: DiagramDocument | undefined): string {
  const d = diagram ?? emptyDiagram()
  const nodes = Object.values(d.nodes).map(node => [node.id, node.kind, node.componentRef ?? ''] as const)
    .sort((a, b) => a[0].localeCompare(b[0]))
  const edges = d.edges.map(edge => [edge.from, edge.fromPort ?? '', edge.to] as const)
    .sort((a, b) => a.join('\u0000').localeCompare(b.join('\u0000')))
  return JSON.stringify([nodes, edges])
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

function variablesOf(expression: LogicExpr): ComponentId[] {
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
function sameFunction(a: LogicExpr, b: LogicExpr, preferred: readonly ComponentId[]): boolean {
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

/** Ausdruck eines Fehlerbaums oder Zuverlässigkeitsdiagramms, oder `undefined`, wenn unvollständig. */
function targetExpression(tab: 'fehlerbaum' | 'zuverlaessigkeitsdiagramm', diagram: DiagramDocument, registry: ComponentRegistry) {
  // Erst vollständig prüfen: `faultTreeExpression` wertet nur das erste TOP-Element aus, ein
  // zweites, unverbundenes ginge beim Überschreiben ohne Rückfrage verloren (Codex-Review PR #126).
  const incomplete = tab === 'fehlerbaum' ? faultTreeBlockingMessage(diagram, registry) : rbdBlockingMessage(diagram, registry)
  if (incomplete) return undefined
  try {
    return tab === 'fehlerbaum' ? faultTreeExpression(diagram).expression : rbdFailureExpression(diagram, registry)
  } catch {
    return undefined
  }
}

/** Fehlerbaum und Zuverlässigkeitsdiagramm zu einem gültigen BDD. */
export function deriveFromBdd(
  bddDiagram: DiagramDocument,
  registry: ComponentRegistry,
  previous: { fehlerbaum?: DiagramDocument; zuverlaessigkeitsdiagramm?: DiagramDocument },
  options: { maxElements?: number; maxEdges?: number } = {},
): { fehlerbaum: DiagramDocument; zuverlaessigkeitsdiagramm: DiagramDocument } {
  const annotations = (diagram?: DiagramDocument) => diagram?.annotations ? { annotations: diagram.annotations } : {}
  const provenance = { origin: 'derived' as const, derivedFrom: BDD as 'bdd', stale: false }
  if (isEmptyDiagram(bddDiagram)) {
    return {
      fehlerbaum: { ...emptyDiagram('derived'), ...annotations(previous.fehlerbaum), provenance },
      zuverlaessigkeitsdiagramm: { ...emptyDiagram('derived'), ...annotations(previous.zuverlaessigkeitsdiagramm), provenance },
    }
  }
  const bdd = buildBddFromBddDiagram(bddDiagram, registry)
  const tree = factorExpression(bddExpression(bdd), bdd.variableOrder, options.maxElements)
  const fehlerbaum = faultTreeFromGateTree(tree, registry,
    { ...emptyDiagram('derived'), ...annotations(previous.fehlerbaum), provenance })
  const rbd = deriveRbd(fehlerbaum, previous.zuverlaessigkeitsdiagramm, options.maxElements, options.maxEdges)
  return { fehlerbaum, zuverlaessigkeitsdiagramm: { ...rbd, provenance } }
}

/**
 * Was beim Verlassen des BDD-Reiters zu tun ist, Gegenstück zu `leaveRbd`/`leaveFaultTree`:
 * nichts, wenn sich der Inhalt seit dem Betreten nicht geändert hat; sperren mit konkreter
 * Meldung, wenn das BDD unvollständig oder ungültig ist; sonst beide anderen Diagramme
 * ableiten. Passt ein vorhandenes, nicht leeres Ziel nicht zum BDD beim Betreten, wird vor
 * dem Überschreiben gefragt.
 *
 * Unabhängig davon sperrt ein nicht monotones BDD immer (#4, auch nach einem Import).
 */
export function leaveBdd(
  project: Project,
  entered: DiagramDocument | undefined,
  options: { maxElements?: number; maxEdges?: number } = {},
): LeaveTab {
  const bdd = project.diagrams[BDD] ?? emptyDiagram()
  const check = bddMonotonicity(bdd)
  if (check.kind === 'violation') {
    return { kind: 'blocked', message: bddMonotonicityMessage(project.components[check.component]?.name ?? check.component) }
  }
  if (check.kind === 'tooLarge') return { kind: 'blocked', message: BDD_TOO_LARGE_MESSAGE }
  if (bddSignature(bdd) === bddSignature(entered)) return { kind: 'unchanged' }
  if (!isEmptyDiagram(bdd)) {
    let built: Bdd
    try {
      built = buildBddFromBddDiagram(bdd, project.components)
    } catch (error) {
      return { kind: 'blocked', message: `Das BDD ist noch nicht vollständig. ${error instanceof Error ? error.message : String(error)}` }
    }
    // Hängt das Ergebnis von keiner Komponente ab, gibt es keinen sinnvollen Fehlerbaum.
    if (built.root < 2) {
      return { kind: 'blocked', message: `Das BDD hängt von keiner Komponente ab: Das System ${built.root === 1 ? 'fällt immer aus' : 'fällt nie aus'}. Daraus lassen sich Fehlerbaum und Zuverlässigkeitsdiagramm nicht ableiten.` }
    }
  }
  let derived: ReturnType<typeof deriveFromBdd>
  try {
    derived = deriveFromBdd(bdd, project.components, project.diagrams, options)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return {
      kind: 'failed',
      error,
      message: `Fehlerbaum und Zuverlässigkeitsdiagramm konnten nicht abgeleitet werden (${reason}). Alle Diagramme bleiben unverändert.`,
    }
  }
  const next: Project = {
    ...project,
    modifiedAt: new Date().toISOString(),
    diagrams: { ...project.diagrams, ...derived },
  }
  // Ein Ziel wird ohne Rückfrage ersetzt, wenn es leer ist oder dieselbe Funktion beschreibt
  // wie das BDD beim Betreten (dann war es aus ihm abgeleitet oder passend gebaut).
  let enteredExpression: LogicExpr | undefined
  let enteredOrder: readonly ComponentId[] = []
  if (entered && !isEmptyDiagram(entered)) {
    try {
      const built = buildBddFromBddDiagram(entered, project.components)
      enteredExpression = bddExpression(built)
      enteredOrder = built.variableOrder
    } catch {
      enteredExpression = undefined
    }
  }
  const matches = (tab: 'fehlerbaum' | 'zuverlaessigkeitsdiagramm') => {
    const target = project.diagrams[tab]
    if (isEmptyDiagram(target)) return true
    if (!entered || isEmptyDiagram(entered)) return false
    const expression = targetExpression(tab, target!, project.components)
    return expression !== undefined && enteredExpression !== undefined && sameFunction(expression, enteredExpression, enteredOrder)
  }
  const overwritten = [
    ...(matches('fehlerbaum') ? [] : ['Der Fehlerbaum']),
    ...(matches('zuverlaessigkeitsdiagramm') ? [] : ['Das Zuverlässigkeitsdiagramm']),
  ]
  if (!overwritten.length) return { kind: 'derive', project: next }
  const subject = overwritten.length === 2 ? 'Fehlerbaum und Zuverlässigkeitsdiagramm passen' : `${overwritten[0]} passt`
  const object = overwritten.length === 2 ? 'Beide werden' : overwritten[0] === 'Der Fehlerbaum' ? 'Er wird' : 'Es wird'
  return {
    kind: 'derive',
    project: next,
    confirm: `${subject} nicht zum BDD, ${overwritten.length === 2 ? 'sie wurden' : overwritten[0] === 'Der Fehlerbaum' ? 'er wurde' : 'es wurde'} unabhängig erstellt oder geändert. ${object} jetzt überschrieben. Fortfahren?`,
  }
}
