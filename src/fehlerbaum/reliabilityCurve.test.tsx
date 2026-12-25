import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { sharedSensorProject, SENSOR } from '../core/fixtures'
import { CURVE_STEPS, calculateResults, formatValue } from './results'
import { ResultsPanel } from './ResultsPanel'
import { decimalsFor, formatTime, labelWidth, timeScale, timeTicks } from './chartTicks'
import { ReliabilityChart } from './ReliabilityChart'

/** #46: Verlauf R(t)/F(t) des Systems von 0 bis zur Missionsdauer. */

// TOP = Sensor UND (Ventil A ODER Ventil B), siehe sharedSensorProject.
const lambda = { s: 1e-5, a: 2e-5, b: 3e-5 }
const exact = (t: number) => (1 - Math.exp(-lambda.s * t)) * (1 - Math.exp(-lambda.a * t) * Math.exp(-lambda.b * t))

describe('Verlauf R(t)/F(t) in den Ergebnissen (#46)', () => {
  it('läuft von 0 bis zur Missionsdauer und endet genau beim Systemwert', () => {
    const results = calculateResults(sharedSensorProject())
    const points = results.curve.points!
    expect(points).toHaveLength(CURVE_STEPS + 1)
    expect(points[0]).toEqual({ t: 0, reliability: 1, failure: 0 })
    expect(points.at(-1)!.t).toBe(8760)
    expect(points.at(-1)!.reliability).toBe(results.reliability.value)
    expect(points.at(-1)!.failure).toBe(results.failure.value)
  })

  it('stimmt an jedem Punkt mit der geschlossenen Formel überein, R + F = 1', () => {
    for (const p of calculateResults(sharedSensorProject()).curve.points!) {
      expect(p.failure).toBeCloseTo(exact(p.t), 14)
      expect(p.reliability + p.failure).toBeCloseTo(1, 12)
    }
  })

  it('ist keine reine Exponentialfunktion: wegen der Redundanz beginnt F(t) quadratisch', () => {
    const [, first, second] = calculateResults(sharedSensorProject()).curve.points!
    // Bei einer Exponentialfunktion wäre F(2h)/F(h) ≈ 2, bei zwei nötigen Ausfällen ≈ 4.
    expect(second!.failure / first!.failure).toBeCloseTo(4, 1)
  })

  it('meldet einen Fehler statt einer Kurve, wenn eine Ausfallrate fehlt', () => {
    const p = sharedSensorProject()
    p.components = { ...p.components, [SENSOR]: { ...p.components[SENSOR], failureRate: 0 } }
    expect(calculateResults(p).curve.error).toMatch(/Ausfallrate λ für Sensor/)
  })

  it('wählt runde Teilstriche und setzt die Missionsdauer ans Ende', () => {
    expect(timeTicks(8760)).toEqual({ ticks: [0, 2000, 4000, 6000, 8000, 8760], step: 2000 })
    expect(timeTicks(1000).ticks).toEqual([0, 200, 400, 600, 800, 1000])
    expect(timeTicks(0.6)).toEqual({ ticks: [0, 0.2, 0.4, 0.6], step: 0.2 })
  })
})
describe('Diagramm im Ergebnisbereich (#46)', () => {
  it('zeigt die Kurve nach „Berechnen“, mit Erklärung als Tooltip und Werten am Kurvenende', async () => {
    render(<ResultsPanel project={sharedSensorProject()} />)
    expect(screen.queryByRole('img', { name: /Verlauf von R\(t\) und F\(t\)/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Berechnen' }))
    const chart = screen.getByRole('img', { name: /Verlauf von R\(t\) und F\(t\) von 0 bis 8\.760 h/ })
    const summary = screen.getByText('Verlauf R(t) und F(t) bis zur Missionsdauer')
    expect(summary).toHaveAttribute('title', expect.stringMatching(/ohne einen einzigen Ausfall.*Ohne Prüfung und Reparatur/))
    const failure = calculateResults(sharedSensorProject()).failure.value!
    expect(within(chart).getByText(`F(8.760 h) = ${formatValue(failure)}`)).toBeInTheDocument()
    expect(chart.querySelectorAll('path.chart-line')).toHaveLength(2)
  })

  it('zeigt Werte zu einem Zeitpunkt mit der Tastatur und als Tabelle', async () => {
    render(<ResultsPanel project={sharedSensorProject()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Berechnen' }))
    const cursor = screen.getByRole('slider', { name: 'Zeitpunkt im Verlauf R(t)/F(t)' })
    fireEvent.keyDown(cursor, { key: 'Home' })
    expect(cursor).toHaveAttribute('aria-valuetext', 't = 0 h: R = 1, F = 0')
    fireEvent.keyDown(cursor, { key: 'ArrowRight', shiftKey: true })
    expect(cursor).toHaveAttribute('aria-valuenow', String(8760 * 10 / CURVE_STEPS))
    expect(screen.getByText('t = 730 h')).toBeInTheDocument()
    fireEvent.blur(cursor)
    expect(screen.queryByText('t = 730 h')).toBeNull()
    await userEvent.click(within(screen.getByText('Verlauf R(t) und F(t) bis zur Missionsdauer').closest('details')!).getByText('Werte als Tabelle'))
    const table = screen.getByRole('table', { name: /Verlauf in Zehntelschritten/ })
    expect(within(table).getAllByRole('row')).toHaveLength(12)
    expect(within(table).getByRole('rowheader', { name: '8.760 h' })).toBeInTheDocument()
  })

  it('zeigt den Fehler statt der Kurve, wenn R(t) nicht berechenbar ist', async () => {
    const p = sharedSensorProject()
    p.components = { ...p.components, [SENSOR]: { ...p.components[SENSOR], failureRate: 0 } }
    render(<ResultsPanel project={p} />)
    await userEvent.click(screen.getByRole('button', { name: 'Berechnen' }))
    expect(screen.queryByRole('img', { name: /Verlauf/ })).toBeNull()
    expect(screen.getByText('Verlauf R(t) und F(t) bis zur Missionsdauer').closest('details')!.textContent).toMatch(/Ausfallrate λ für Sensor/)
  })
})

/** Codex zu PR #141: Achsenbeschriftungen dürfen sich nicht überdecken, kurze Dauern nicht „0 h“ zeigen. */
describe('Zeitachse bei ungewöhnlichen Missionsdauern (#46)', () => {
  function chartFor(missionTimeHours: number) {
    const p = sharedSensorProject()
    p.parameters = { ...p.parameters, missionTimeHours }
    const view = render(<ReliabilityChart points={calculateResults(p).curve.points!} />)
    const svg = view.container.querySelector('.chart-frame svg')!
    const ticks = [...svg.querySelectorAll('text.time-tick')]
    return { view, ticks: ticks.map(t => ({ label: t.textContent!, x: Number(t.getAttribute('x')), anchor: t.getAttribute('text-anchor') })) }
  }
  function overlaps(ticks: { label: string; x: number; anchor: string | null }[]) {
    const box = (t: (typeof ticks)[number]) => {
      const w = labelWidth(t.label)
      return t.anchor === 'end' ? [t.x - w, t.x] : t.anchor === 'middle' ? [t.x - w / 2, t.x + w / 2] : [t.x, t.x + w]
    }
    return ticks.slice(1).filter((t, i) => box(ticks[i]!)[1]! > box(t)[0]!).map(t => t.label)
  }

  it.each([8760, 9000, 9900, 1000, 1500, 0.01, 0.75])('Missionsdauer %s h: Achsenbeschriftungen überlappen nicht', missionTimeHours => {
    const { ticks, view } = chartFor(missionTimeHours)
    expect(overlaps(ticks)).toEqual([])
    expect(new Set(ticks.map(t => t.label)).size).toBe(ticks.length)
    view.unmount()
  })

  it('9000 h: 8.000 h entfällt, weil es „9.000 h“ berühren würde', () => {
    const { ticks } = chartFor(9000)
    expect(ticks.map(t => t.label)).toEqual(['0 h', '2.000 h', '4.000 h', '6.000 h', '9.000 h'])
  })

  it('0,01 h (36 Sekunden): Anzeige in Sekunden, Start, erster Schritt und Ende unterscheidbar', () => {
    const { ticks } = chartFor(0.01)
    expect(ticks.at(-1)!.label).toBe('36 s')
    expect(ticks[0]!.label).toBe('0 s')
    const cursor = screen.getByRole('slider', { name: 'Zeitpunkt im Verlauf R(t)/F(t)' })
    fireEvent.keyDown(cursor, { key: 'Home' })
    const start = cursor.getAttribute('aria-valuetext')
    fireEvent.keyDown(cursor, { key: 'ArrowRight' })
    const first = cursor.getAttribute('aria-valuetext')
    fireEvent.keyDown(cursor, { key: 'End' })
    const end = cursor.getAttribute('aria-valuetext')
    expect(start).toMatch(/^t = 0 s:/)
    expect(first).toMatch(/^t = 0,3 s:/)
    expect(end).toMatch(/^t = 36 s:/)
  })

  it('wechselt die Einheit nach der Dauer und wählt genug Nachkommastellen', () => {
    expect(timeScale(8760)).toEqual({ unit: 'h', factor: 1 })
    expect(timeScale(0.5)).toEqual({ unit: 'min', factor: 60 })
    expect(timeScale(0.01)).toEqual({ unit: 's', factor: 3600 })
    expect(decimalsFor(73)).toBe(0)
    expect(decimalsFor(0.3)).toBe(1)
    expect(decimalsFor(0.1)).toBe(1)
    expect(decimalsFor(0.02)).toBe(2)
    expect(formatTime(0.01, timeScale(0.01), 1)).toBe('36 s')
  })
})
