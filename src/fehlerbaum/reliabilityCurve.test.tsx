import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { sharedSensorProject, SENSOR } from '../core/fixtures'
import { CURVE_STEPS, calculateResults, formatValue } from './results'
import { ResultsPanel } from './ResultsPanel'
import { timeTicks } from './chartTicks'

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
    // 8000 läge zu nah an 8760 und würde dessen Beschriftung überdecken.
    expect(timeTicks(8760)).toEqual([0, 2000, 4000, 6000, 8760])
    expect(timeTicks(1000)).toEqual([0, 200, 400, 600, 800, 1000])
    expect(timeTicks(100)).toEqual([0, 20, 40, 60, 80, 100])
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
    const cursor = screen.getByRole('slider', { name: 'Zeitpunkt im Verlauf' })
    fireEvent.keyDown(cursor, { key: 'Home' })
    expect(cursor).toHaveAttribute('aria-valuetext', 't = 0 h: R = 1, F = 0')
    fireEvent.keyDown(cursor, { key: 'ArrowRight', shiftKey: true })
    expect(cursor).toHaveAttribute('aria-valuenow', String(8760 * 10 / CURVE_STEPS))
    expect(screen.getByText('t = 730 h')).toBeInTheDocument()
    fireEvent.blur(cursor)
    expect(screen.queryByText('t = 730 h')).toBeNull()
    await userEvent.click(screen.getByText('Werte als Tabelle'))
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
