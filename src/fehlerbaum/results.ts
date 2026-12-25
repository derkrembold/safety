import type { ComponentDefinition, Project } from '../core'
import { buildBddFromBddDiagram, buildBddFromDiagram, buildBddFromDiagramAt, buildBddFromRbdDiagram, systemReliability, systemAvailability, systemPfdAvg, bddFailureProbability, instantaneousSystemPfd } from '../core/bdd'
import { minimalCutSets } from '../core/bdd/cutSets'
import type { Bdd } from '../core/bdd'
import type { ComponentId } from '../core'

/**
 * The tabs whose diagram drives this module's calculation. Reused as-is for the
 * Zuverlässigkeitsdiagramm (#57) and the BDD (#99): same math (`systemReliability`/
 * `systemAvailability`/`systemPfdAvg`/`minimalCutSets`), only the Bdd-construction step
 * differs, via {@link diagramAdapter}.
 */
export type ResultsTab = 'fehlerbaum' | 'zuverlaessigkeitsdiagramm' | 'bdd'

function diagramAdapter(tab: ResultsTab) {
  return tab === 'fehlerbaum' ? buildBddFromDiagram : tab === 'bdd' ? buildBddFromBddDiagram : buildBddFromRbdDiagram
}
function emptyDiagramMessage(tab: ResultsTab): string {
  return tab === 'fehlerbaum'
    ? 'Der Fehlerbaum ist leer. Bitte Eingangsereignisse und Gatter verbinden.'
    : tab === 'bdd'
      ? 'Das BDD ist leer. Bitte Knoten und die Endknoten 0 und 1 hinzufügen und verbinden.'
      : 'Das Zuverlässigkeitsdiagramm ist leer. Bitte Blöcke hinzufügen und verbinden.'
}
export function diagramLabel(tab: ResultsTab): string {
  return tab === 'fehlerbaum' ? 'Fehlerbaum' : tab === 'bdd' ? 'BDD' : 'Zuverlässigkeitsdiagramm'
}

export type Value = { value: number; error?: never } | { error: string; value?: never }
const attempt = (fn: () => number): Value => {
  try { const value = fn(); if (!Number.isFinite(value)) throw new Error('Numerische Grenze erreicht.'); return { value } }
  catch (e) { return { error: e instanceof Error ? e.message : String(e) } }
}
export function silBand(pfd: number): string {
  if (!Number.isFinite(pfd) || pfd < 0 || pfd > 1) throw new Error('PFDavg muss zwischen 0 und 1 liegen.')
  if (pfd < 1e-5) return 'Unterhalb des SIL-4-Bands (keine höhere SIL-Stufe)'
  if (pfd < 1e-4) return 'SIL 4'
  if (pfd < 1e-3) return 'SIL 3'
  if (pfd < 1e-2) return 'SIL 2'
  if (pfd < 1e-1) return 'SIL 1'
  return 'Außerhalb der SIL-Bänder (PFDavg ≥ 0,1)'
}
export const formatValue = (value: number): string => !Number.isFinite(value) ? 'Ungültiger Wert' : value === 0 || value === 1 ? String(value)
  : value < 1e-4 ? value.toExponential(5).replace('.', ',') : value.toLocaleString('de-DE', { maximumSignificantDigits: 7 })

/** Relevant input signature excludes layout and unrelated, unused registry entries. */
export function resultsKey(project: Project, tab: ResultsTab = 'fehlerbaum'): string {
  const d = project.diagrams[tab]
  const nodes = Object.values(d?.nodes ?? {}).sort((a,b) => a.id.localeCompare(b.id))
  const ids = [...new Set(nodes.flatMap(n => n.componentRef ? [n.componentRef] : []))].sort()
  return JSON.stringify([project.createdAt, project.name, project.parameters, nodes,
    d?.edges.map(e => [e.from,e.to,e.fromPort ?? '']).sort(), ids.map(id => project.components[id])])
}
export interface ComponentResult {
  component: ComponentDefinition
  reliability: Value; failure: Value; availability: Value; unavailability: Value
}
/** Zwischenwert-Sonde (#45): nur F(t) und die stationäre Nichtverfügbarkeit U des Teilbaums
 * an ihrem Eingang, keine eigene R(t)/PFDavg (so von Derk abgegrenzt, siehe Issue #45). */
export interface ProbeResult {
  failure: Value; unavailability: Value
}
/** Ein Punkt des Verlaufs R(t)/F(t) des Systems (#46). */
export interface CurvePoint { t: number; reliability: number; failure: number }
/** Verlauf von 0 bis zur Missionsdauer; Fehlertext, wenn R(t) nicht berechenbar ist. */
export type Curve = { points: CurvePoint[]; error?: never } | { error: string; points?: never }
/** Anzahl der Abschnitte des Verlaufs; die Kurve hat CURVE_STEPS + 1 Punkte. */
export const CURVE_STEPS = 120
/**
 * #140: Ein Punkt des PFD-Verlaufs. `restart` markiert den Neubeginn nach einer Prüfung zur
 * selben Zeit (Sprung auf 0); der Punkt davor trägt den Wert unmittelbar vor der Prüfung.
 */
export interface PfdPoint { t: number; pfd: number; untested: number; restart?: boolean }
/**
 * #143: Bei λ·τ ≥ 0,1 ist die lineare Näherung q ≈ λ·t merklich zu hoch. Zum Vergleich PFD bei
 * t = τ (linear, wie die Kurve) und der exakte Wert mit q = 1 − e^(−λt), wie F(t).
 */
export interface Linearization { atTau: number; exact: number }
export type PfdCurve = { points: PfdPoint[]; testInterval: number; average: number; linearization?: Linearization; error?: never } | { error: string; points?: never; linearization?: never }
/** Gezeigte Prüfintervalle und Stützstellen je Intervall. */
export const PFD_INTERVALS = 3
export const PFD_STEPS = 40
/** Ab diesem λ·τ einer Komponente weicht die lineare PFD-Näherung merklich ab (#143). */
export const LINEARIZATION_LIMIT = 0.1
export interface Results {
  reliability: Value; failure: Value; availability: Value; unavailability: Value; pfd: Value
  /** #46: R(t) und F(t) des Systems von 0 bis zur Missionsdauer, ohne Prüfung und Reparatur. */
  curve: Curve
  /**
   * #140: PFD(t) über PFD_INTERVALS Prüfintervalle mit perfekter Prüfung (Sägezahn), dazu der
   * Vergleich ohne Prüfung und PFDavg.
   */
  pfdCurve: PfdCurve
  components: ComponentResult[]; cutSets: readonly (readonly ComponentId[])[]; cutSetError?: string
  /** Je Sonden-Knoten-ID (#45); leer, wenn der Baum keine Sonden enthält. */
  probes: Record<string, ProbeResult>
  warnings: string[]
}
function positive(value: number, label: string) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${label} fehlt oder ist ungültig (endliche Zahl > 0 erforderlich).`)
}
/** Components a BDD actually references — a subtree BDD (Sonde) only needs its own,
 * not every component in the whole project, so an unrelated branch without e.g. a
 * repair rate must not block a probe whose own subtree is otherwise fine. */
function componentsOf(bdd: Bdd, components: readonly ComponentDefinition[]): ComponentDefinition[] {
  const ids = new Set(bdd.nodes.flatMap(n => n.kind === 'decision' ? [n.component] : []))
  return components.filter(c => ids.has(c.id))
}
function one(component: ComponentDefinition): Bdd {
  return { root: 2, variableOrder: [component.id], nodes: [{kind:'terminal',value:0},{kind:'terminal',value:1},{kind:'decision',component:component.id,low:0,high:1}] }
}
export function calculateResults(project: Project, tab: ResultsTab = 'fehlerbaum'): Results {
  const diagram = project.diagrams[tab]
  if (!diagram || !Object.keys(diagram.nodes).length) throw new Error(emptyDiagramMessage(tab))
  let bdd: Bdd
  try { bdd = diagramAdapter(tab)(diagram, project.components) }
  catch (e) { throw new Error(`${diagramLabel(tab)} unvollständig oder ungültig: ${e instanceof Error ? e.message : e}`) }
  const ids = [...new Set(Object.values(diagram.nodes).flatMap(n => n.componentRef ? [n.componentRef] : []))].sort()
  const components = ids.map(id => ({...project.components[id]}))
  const t = project.parameters.missionTimeHours, tau = project.parameters.testIntervalHours
  const needRates = (defs: readonly ComponentDefinition[]) => { for (const c of defs) positive(c.failureRate, `Ausfallrate λ für ${c.name} (${c.id})`) }
  const needRepair = (defs: readonly ComponentDefinition[]) => { for (const c of defs) { if (c.repairRate === undefined) throw new Error('Nicht berechenbar – Reparaturrate fehlt.'); positive(c.repairRate, `Reparaturrate μ für ${c.name}`) } }
  const validRates = () => needRates(components)
  const validRepair = () => needRepair(components)
  const failure = (graph: Bdd, defs: ComponentDefinition[], at = t) => bddFailureProbability(graph, new Map(defs.map(c => [c.id, -Math.expm1(-c.failureRate * at)])))
  const unavailable = (graph: Bdd, defs: ComponentDefinition[]) => bddFailureProbability(graph, new Map(defs.map(c => {
    const mu = c.repairRate!, lambda = c.failureRate
    return [c.id, lambda <= mu ? (lambda / mu) / (1 + lambda / mu) : 1 / (1 + mu / lambda)]
  })))
  let cutSets: Results['cutSets'] = [], cutSetError: string | undefined
  try { cutSets = minimalCutSets(bdd) } catch (e) { cutSetError = String(e instanceof Error ? e.message : e) }
  const probes: Results['probes'] = {}
  for (const [id, node] of Object.entries(diagram.nodes)) {
    if (node.kind !== 'probe' && node.kind !== 'sonde') continue
    // The main `buildBddFromDiagram` above already succeeded, so every probe is
    // guaranteed to have exactly one input (`buildBddFromElements`'s own structural
    // check) — a missing edge here would mean that guarantee broke, which is a bug,
    // not a user-facing "nicht berechenbar" case, so it is not wrapped in `attempt`.
    const childId = diagram.edges.find(edge => edge.from === id)?.to
    if (childId === undefined) throw new Error(`Sonde ${id} ohne Eingang trotz erfolgreichem Baumaufbau.`)
    const sub = buildBddFromDiagramAt(diagram, project.components, childId)
    const subComponents = componentsOf(sub, components)
    probes[id] = {
      failure: attempt(() => { needRates(subComponents); positive(t, 'Missionsdauer t'); return failure(sub, subComponents) }),
      unavailability: attempt(() => { needRates(subComponents); needRepair(subComponents); return unavailable(sub, subComponents) }),
    }
  }
  let curve: Curve
  try {
    validRates(); positive(t, 'Missionsdauer t')
    // Dieselbe Rechnung wie die Systemwerte, nur an vielen Zeitpunkten. Der letzte Punkt ist
    // genau die Missionsdauer, damit Kurve und Systemwert übereinstimmen.
    const points: CurvePoint[] = []
    for (let i = 0; i <= CURVE_STEPS; i++) {
      const at = i === CURVE_STEPS ? t : t * i / CURVE_STEPS
      const reliability = systemReliability(bdd, project.components, at), failureAt = failure(bdd, components, at)
      if (!Number.isFinite(reliability) || !Number.isFinite(failureAt)) throw new Error('Numerische Grenze erreicht.')
      points.push({ t: at, reliability, failure: failureAt })
    }
    curve = { points }
  } catch (e) { curve = { error: e instanceof Error ? e.message : String(e) } }
  let pfdCurve: PfdCurve
  try {
    validRates(); positive(tau, 'Prüfintervall τ')
    // Dieselben Annahmen wie PFDavg: q_i(u) = min(1, λ_i·u) seit der letzten Prüfung, perfekte
    // Prüfung alle τ setzt u auf 0. Ohne Prüfung läuft u einfach weiter (u = t).
    const pfdAt = (u: number) => instantaneousSystemPfd(bdd, project.components, u)
    // Stützstellen je Intervall: gleichmäßig, dazu die Knicke bei u = 1/λ_i, ab denen q_i = 1
    // bleibt (Codex zu PR #142). Ohne sie verbindet die Linie über den Knick hinweg, und die
    // gezeichnete Fläche weicht von PFDavg ab. Die Vergleichskurve hat ihre Knicke bei t = 1/λ_i.
    const kinks = components.map(c => 1 / c.failureRate)
    const inInterval = [...new Set([
      ...Array.from({ length: PFD_STEPS + 1 }, (_, i) => i === PFD_STEPS ? tau : tau * i / PFD_STEPS),
      ...kinks.filter(u => u > 0 && u < tau),
    ])].sort((x, y) => x - y)
    const untestedKinks = kinks.filter(t => t > 0 && t < PFD_INTERVALS * tau)
    const points: PfdPoint[] = []
    for (let k = 0; k < PFD_INTERVALS; k++) {
      const start = k * tau
      const times = [...new Set([
        ...inInterval.map(u => start + u),
        ...untestedKinks.filter(t => t > start && t < start + tau),
      ])].sort((x, y) => x - y)
      for (const [i, at] of times.entries()) {
        if (k > 0 && i === 0) {
          points.push({ t: start, pfd: pfdAt(0), untested: pfdAt(start), restart: true })
          continue
        }
        // Am Intervallende genau τ seit der Prüfung, sonst Zeit seit dem Intervallanfang.
        const u = i === times.length - 1 ? tau : at - start
        points.push({ t: at, pfd: pfdAt(u), untested: pfdAt(at) })
      }
    }
    if (points.some(p => !Number.isFinite(p.pfd) || !Number.isFinite(p.untested))) throw new Error('Numerische Grenze erreicht.')
    // Mit relativer Toleranz: 3,2e-5 · 3125 ist dezimal genau 0,1, in Gleitkomma 0,09999999999999999
    // (Codex zu PR #144). Die Schwelle soll so gelten, wie man sie von Hand nachrechnet.
    const linearized = components.some(c => c.failureRate * tau >= LINEARIZATION_LIMIT * (1 - 1e-9))
    pfdCurve = { points, testInterval: tau, average: systemPfdAvg(bdd, project.components, tau),
      ...(linearized ? { linearization: { atTau: pfdAt(tau), exact: failure(bdd, components, tau) } } : {}) }
  } catch (e) { pfdCurve = { error: e instanceof Error ? e.message : String(e) } }
  return {
    curve,
    pfdCurve,
    reliability: attempt(() => { validRates(); positive(t,'Missionsdauer t'); return systemReliability(bdd,project.components,t) }),
    failure: attempt(() => { validRates(); positive(t,'Missionsdauer t'); return failure(bdd,components) }),
    availability: attempt(() => { validRates(); validRepair(); return systemAvailability(bdd,project.components) }),
    unavailability: attempt(() => { validRates(); validRepair(); return unavailable(bdd,components) }),
    pfd: attempt(() => { validRates(); positive(tau,'Prüfintervall τ'); return systemPfdAvg(bdd,project.components,tau) }),
    components: components.map(component => {
      const c = component, graph = one(c), registry = {[c.id]: c}
      const check = () => positive(c.failureRate, 'Ausfallrate λ')
      const repair = () => { if (c.repairRate === undefined) throw new Error('Nicht berechenbar – Reparaturrate fehlt.'); positive(c.repairRate,'Reparaturrate μ') }
      return { component: c,
        reliability: attempt(() => { check(); positive(t,'Missionsdauer t'); return systemReliability(graph,registry,t) }),
        failure: attempt(() => { check(); positive(t,'Missionsdauer t'); return failure(graph,[c]) }),
        availability: attempt(() => { check(); repair(); return systemAvailability(graph,registry) }),
        unavailability: attempt(() => { check(); repair(); return unavailable(graph,[c]) }),
      }
    }), cutSets, cutSetError, probes,
    // #143: Die Warnung zur linearen PFD-Näherung steht jetzt mit Zahlen unter dem PFD-Verlauf (pfdCurve.linearization).
    warnings: [],
  }
}
