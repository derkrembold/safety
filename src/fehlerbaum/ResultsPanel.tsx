import { useEffect, useState } from 'react'
import type { Project } from '../core'
import { appLogger } from '../debug/appLogger'
import { calculateResults, diagramLabel as diagramLabelOf, formatValue, resultsKey, silBand, type Results, type ResultsTab, type Value } from './results'
import { ReliabilityChart } from './ReliabilityChart'
import { PfdChart } from './PfdChart'
import { shortValue } from './chartTicks'
import './ResultsPanel.css'

function NumberValue({ result }: { result: Value }) {
  return result.error !== undefined ? <span className="result-error">{result.error}</span> : <span>{formatValue(result.value)}</span>
}
export interface ResultsPanelProps {
  project: Project
  /** Which diagram drives the calculation (#57 reuses this panel for the RBD tab). */
  tab?: ResultsTab
  /**
   * Reports the current probe values (#45) and whether they are stale, so the
   * Zwischenwert-Sonden on the canvas can show the same snapshot and the same
   * Veraltet-Markierung as this panel, without each probe running its own
   * calculation. `undefined` probes means "noch keine Berechnung" or a hard
   * failure (same cases in which this panel itself shows no system values).
   * The RBD tab has no Sonde-equivalent, so `probes` is always empty there.
   */
  onResults?: (probes: Results['probes'] | undefined, stale: boolean) => void
}
export function ResultsPanel({ project, tab = 'fehlerbaum', onResults }: ResultsPanelProps) {
  const [collapsed, setCollapsed] = useState(false)
  const [height, setHeight] = useState(300)
  const [snapshot, setSnapshot] = useState<{ key: string; at: string; modified: string; t: number; tau: number; data: Results }>()
  const [error, setError] = useState<string>()
  const key = resultsKey(project, tab)
  const stale = snapshot !== undefined && snapshot.key !== key
  const data = snapshot?.data
  const diagramLabel = diagramLabelOf(tab)
  const actionPrefix = tab === 'fehlerbaum' ? 'fault-tree' : tab === 'bdd' ? 'bdd' : 'rbd'
  const noFailureMessage = tab === 'fehlerbaum' ? 'TOP tritt ohne Komponentenausfall ein.' : 'Das System fällt ohne Komponentenausfall aus.'
  const componentTableSummary = tab === 'fehlerbaum' ? 'Eingangsereignisse' : 'Komponenten'
  useEffect(() => { onResults?.(data?.probes, stale) }, [data, stale, onResults])
  function calculate() {
    const context = { componentIds: [...new Set(Object.values(project.diagrams[tab]?.nodes ?? {}).flatMap(n => n.componentRef ? [n.componentRef] : []))], details: { modelKey: key, parameters: project.parameters } }
    appLogger.logAction(`${actionPrefix}-calculation-requested`, context)
    try {
      const results = calculateResults(project, tab)
      setSnapshot({key, at: new Date().toISOString(), modified: project.modifiedAt, t: project.parameters.missionTimeHours, tau: project.parameters.testIntervalHours, data: results})
      setError(undefined)
      appLogger.logAction(`${actionPrefix}-calculated`, context)
      const failures = [results.reliability, results.failure, results.availability, results.unavailability, results.pfd].flatMap(v => v.error ? [v.error] : [])
      if (results.cutSetError) failures.push(results.cutSetError)
      if (failures.length) appLogger.logError(`${actionPrefix}-calculation-partial`, new Error([...new Set(failures)].join('\n')), context)
    } catch (e) {
      setSnapshot(undefined); setError(e instanceof Error ? e.message : String(e))
      appLogger.logError(`${actionPrefix}-calculation-failed`, e, context)
    }
  }
  return <section className="results-panel" aria-label="Ergebnisbereich">
    <div className="results-toolbar">
      <button type="button" aria-expanded={!collapsed} aria-controls="results-body" onClick={() => setCollapsed(!collapsed)}>Ergebnisse {collapsed ? 'aufklappen' : 'einklappen'}</button>
      <button type="button" title={`„Berechnen“ ermittelt Systemwerte und minimale Ausfallkombinationen aus dem aktuellen ${diagramLabel}.`} onClick={() => { setCollapsed(false); calculate() }}>{stale ? 'Neu berechnen' : 'Berechnen'}</button>
      <span role="status">{stale ? 'Veraltet – Modell oder Parameter geändert.' : snapshot ? 'Berechnet für den angezeigten Modellstand.' : 'Noch keine Berechnung.'}</span>
    </div>
    {!collapsed && <label className="ft-height-slider">Höhe Ergebnisbereich <input type="range" min="130" max="600" step="10" value={height} onChange={e => setHeight(Number(e.target.value))} /> {height} px</label>}
    {!collapsed && <div id="results-body" className="results-body" style={{height}}>
      {error && <p role="alert">{error}</p>}
      {snapshot && data && <>
        <p className="result-context">{stale ? 'Veralteter Berechnungsstand' : 'Berechnungsstand'}: {snapshot.modified}<br />Berechnet: {snapshot.at} · Missionsdauer t = {snapshot.t} h · Prüfintervall τ = {snapshot.tau} h</p>
        <div className="result-values">
          <section><h3>Systemwerte zur Missionsdauer</h3><dl><dt>Zuverlässigkeit R(t)</dt><dd><NumberValue result={data.reliability} /></dd><dt>Ausfallwahrscheinlichkeit F(t)</dt><dd><NumberValue result={data.failure} /></dd></dl></section>
          <section><h3>Stationäre Systemwerte</h3><dl><dt>Verfügbarkeit A</dt><dd><NumberValue result={data.availability} /></dd><dt>Nichtverfügbarkeit U = 1 − A</dt><dd><NumberValue result={data.unavailability} /></dd></dl></section>
          <section><h3>Rechnerische SIL-Einordnung</h3><dl><dt>System-PFDavg zum Prüfintervall τ</dt><dd><NumberValue result={data.pfd} /></dd><dt>Low-Demand-PFDavg-Band</dt><dd>{data.pfd.value !== undefined ? silBand(data.pfd.value) : 'Nicht berechenbar'}</dd></dl></section>
        </div>
        <details className="result-curve" open>
          <summary title="R(t): Wahrscheinlichkeit, dass das System von 0 bis t ohne einen einzigen Ausfall läuft. F(t) = 1 − R(t). Ohne Prüfung und Reparatur; je Komponente R = exp(−λ·t), das System über das BDD.">Verlauf R(t) und F(t) bis zur Missionsdauer</summary>
          {data.curve.error !== undefined ? <p className="result-error">{data.curve.error}</p> : <ReliabilityChart points={data.curve.points} />}
        </details>
        <details className="result-curve" open>
          <summary title="PFD(t): Wahrscheinlichkeit, dass die Sicherheitsfunktion zum Zeitpunkt t ausgefallen ist, ohne dass es bemerkt wurde. Je Komponente q = λ·t seit der letzten Prüfung. Annahmen: Die Prüfung alle τ findet jeden Ausfall, die Reparatur erfolgt sofort, während der Prüfung tritt kein Bedarf ein, und die Prüfung verursacht keine Ausfälle. Danach beginnt PFD(t) wieder bei 0. PFDavg ist der Mittelwert über ein Intervall. Gestrichelt: dasselbe System ohne Prüfung.">Verlauf PFD(t) über drei Prüfintervalle</summary>
          {data.pfdCurve.error !== undefined ? <p className="result-error">{data.pfdCurve.error}</p> : <PfdChart points={data.pfdCurve.points} testInterval={data.pfdCurve.testInterval} average={data.pfdCurve.average} />}
        </details>
        {/* #143: unter dem PFD-Verlauf, auch bei eingeklapptem Abschnitt sichtbar. */}
        {data.pfdCurve.linearization && <p className="result-error" role="note">λ · τ ≥ 0,1: PFD(t), PFDavg und die SIL-Einordnung sind linear genähert (q ≈ λ · t wie in der IEC 61508, höchstens 1) und liegen über dem exakten Wert. Bei t = τ: PFD = {shortValue(data.pfdCurve.linearization.atTau)}, exakt (wie F(t)) {shortValue(data.pfdCurve.linearization.exact)}. Die Kurve ohne Prüfung übertreibt bei großem λ · t noch stärker.</p>}
        <p>Rechnerische Einordnung unter den Modellannahmen, kein vollständiger SIL-Nachweis. Unabhängige Komponenten, konstante Raten, λ_DU = λ sowie synchrone, perfekte Prüfungen; q(t) ≈ λ · t.</p>
        {data.warnings.map(w => <p className="result-error" key={w}>{w}</p>)}
        <section><h3>Minimal Cut Sets (MCS)</h3>{data.cutSetError ? <p role="alert">{data.cutSetError}</p> : <ul className="mcs-list" aria-label="Minimale Ausfallkombinationen">{data.cutSets.map((set,i) => <li key={i}>{set.map(id => { const c = data.components.find(row => row.component.id === id)!.component; return `${c.name} (${id})` }).join(' + ') || noFailureMessage}</li>)}</ul>}</section>
        <details><summary>{componentTableSummary} ({data.components.length} Identitäten)</summary><div className="component-table-scroll"><table><caption>Komponentenwerte zum oben angegebenen Berechnungsstand{stale ? ' – veraltet' : ''}</caption><thead><tr>{['Komponente / Identität','λ [1/h]','μ [1/h]','R(t)','F(t)','A','U'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{data.components.map(row => <tr key={row.component.id}><th scope="row">{row.component.name}<br /><small>{row.component.id}</small></th><td>{formatValue(row.component.failureRate)}</td><td>{row.component.repairRate === undefined ? 'Nicht angegeben' : formatValue(row.component.repairRate)}</td><td><NumberValue result={row.reliability}/></td><td><NumberValue result={row.failure}/></td><td><NumberValue result={row.availability}/></td><td><NumberValue result={row.unavailability}/></td></tr>)}</tbody></table></div></details>
      </>}
    </div>}
  </section>
}
