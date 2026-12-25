import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { sharedSensorProject, SENSOR } from '../core/fixtures'
import { PFD_INTERVALS, PFD_STEPS, calculateResults, formatValue } from './results'
import { ResultsPanel } from './ResultsPanel'
import { niceAxis, shortValue } from './chartTicks'

/** #140: PFD(t) über drei Prüfintervalle (Sägezahn), Vergleich ohne Prüfung, PFDavg, SIL-Grenzen. */

// TOP = Sensor UND (Ventil A ODER Ventil B), τ = 4380 h, q_i(u) = λ_i·u seit der letzten Prüfung.
const lambda = { s: 1e-5, a: 2e-5, b: 3e-5 }
const exact = (u: number) => lambda.s * u * (1 - (1 - lambda.a * u) * (1 - lambda.b * u))
const tau = 4380

function curve() {
  const results = calculateResults(sharedSensorProject())
  return { results, pfd: results.pfdCurve as Extract<typeof results.pfdCurve, { points: unknown }> }
}

describe('PFD-Verlauf in den Ergebnissen (#140)', () => {
  it('hat drei Intervalle mit je einem Sprung auf 0 nach der Prüfung', () => {
    const { points } = curve().pfd
    const samples = points.filter(p => !p.restart)
    expect(samples).toHaveLength(PFD_INTERVALS * PFD_STEPS + 1)
    expect(points.filter(p => p.restart).map(p => p.t)).toEqual([tau, 2 * tau])
    expect(points[0]).toMatchObject({ t: 0, pfd: 0, untested: 0 })
    for (const k of [1, 2]) {
      const at = points.findIndex(p => p.t === k * tau)
      expect(points[at]!.pfd).toBeCloseTo(exact(tau), 15)
      expect(points[at]!.restart).toBeUndefined()
      expect(points[at + 1]).toMatchObject({ t: k * tau, pfd: 0, restart: true })
    }
    expect(samples.at(-1)!.t).toBe(3 * tau)
  })

  it('stimmt mit der Formel überein und wiederholt sich in jedem Intervall', () => {
    const samples = curve().pfd.points.filter(p => !p.restart)
    for (const [i, p] of samples.entries()) {
      const u = i === 0 ? 0 : p.t - Math.floor((p.t - 1e-9) / tau) * tau
      expect(p.pfd).toBeCloseTo(exact(u), 15)
      // Ab dem ersten Schritt: t = 0 ist der Anfang, t = τ der Wert vor der ersten Prüfung.
      if (i > 0 && i + PFD_STEPS < samples.length) expect(samples[i + PFD_STEPS]!.pfd).toBeCloseTo(p.pfd, 15)
    }
  })

  it('ohne Prüfung steigt die Kurve weiter, im ersten Intervall gleich, danach darüber', () => {
    const samples = curve().pfd.points.filter(p => !p.restart)
    for (const p of samples) {
      expect(p.untested).toBeCloseTo(exact(p.t), 15)
      if (p.t <= tau) expect(p.untested).toBe(p.pfd)
      else expect(p.untested).toBeGreaterThan(p.pfd)
    }
  })

  it('PFDavg ist der Mittelwert eines Zahns und gleich dem Systemwert darüber', () => {
    const { results, pfd } = curve()
    expect(pfd.average).toBe(results.pfd.value)
    const tooth = pfd.points.slice(0, PFD_STEPS + 1)
    const h = tau / PFD_STEPS
    const trapezoid = tooth.slice(1).reduce((sum, p, i) => sum + (p.pfd + tooth[i]!.pfd) / 2 * h, 0) / tau
    expect(trapezoid / pfd.average).toBeCloseTo(1, 3)
  })

  it('meldet einen Fehler statt einer Kurve bei fehlender Ausfallrate oder ungültigem Prüfintervall', () => {
    const p = sharedSensorProject()
    p.components = { ...p.components, [SENSOR]: { ...p.components[SENSOR], failureRate: 0 } }
    expect(calculateResults(p).pfdCurve.error).toMatch(/Ausfallrate λ für Sensor/)
    const q = sharedSensorProject(); q.parameters = { ...q.parameters, testIntervalHours: 0 }
    expect(calculateResults(q).pfdCurve.error).toMatch(/Prüfintervall τ/)
  })

  it('wählt eine runde y-Achse knapp über dem größten Wert und kurze Werte', () => {
    expect(niceAxis(0.0726)).toEqual({ max: 0.08, ticks: [0, 0.02, 0.04, 0.06, 0.08] })
    expect(niceAxis(0.0031)).toEqual({ max: 0.004, ticks: [0, 0.001, 0.002, 0.003, 0.004] })
    expect(niceAxis(4.2e-6).max).toBe(6e-6)
    expect(shortValue(0.009088034)).toBe('0,00909')
    expect(shortValue(4.38e-4)).toBe('4,38e-4')
    expect(shortValue(8e-4)).toBe('8e-4')
    expect(shortValue(2.5e-5)).toBe('2,5e-5')
    expect(shortValue(0)).toBe('0')
  })
})

describe('PFD-Diagramm im Ergebnisbereich (#140)', () => {
  it('zeigt Sägezahn, Vergleichskurve, PFDavg und die sichtbare SIL-Grenze, Annahmen als Tooltip', async () => {
    render(<ResultsPanel project={sharedSensorProject()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Berechnen' }))
    const average = curve().pfd.average
    const chart = screen.getByRole('img', { name: /Verlauf von PFD\(t\) über 3 Prüfintervalle/ })
    expect(chart.querySelectorAll('path.chart-line')).toHaveLength(2)
    expect(chart.querySelectorAll('path.chart-dashed')).toHaveLength(1)
    expect(within(chart).getByText(`PFDavg = ${shortValue(average)}`)).toBeInTheDocument()
    // Achse bis 0,03 (runde Grenze über dem Dreifachen des höchsten Zahns): nur die Grenze bei 0,01 hebt sich ab.
    expect(within(chart).getByText('Grenze SIL 1/2')).toBeInTheDocument()
    expect(within(chart).queryByText('Grenze SIL 2/3')).toBeNull()
    expect(chart.querySelectorAll('text.chart-tick')[0]!.parentElement!.parentElement!.textContent).toContain('0,03')
    // Die Vergleichskurve läuft oben aus dem Bild: Endwert mit Pfeil am oberen Rand, kein Punkt.
    const untestedEnd = curve().pfd.points.at(-1)!.untested
    expect(within(chart).getByText(`↑ ohne Prüfung = ${shortValue(untestedEnd)}`)).toBeInTheDocument()
    expect(chart.querySelectorAll('circle.chart-dot')).toHaveLength(1)
    expect([...chart.querySelectorAll('text.time-tick')].map(t => t.textContent)).toEqual(['0 h', '4.380 h', '8.760 h', '13.140 h'])
    const summary = screen.getByText('Verlauf PFD(t) über drei Prüfintervalle')
    expect(summary).toHaveAttribute('title', expect.stringMatching(/findet jeden Ausfall.*Reparatur erfolgt sofort.*kein Bedarf.*keine Ausfälle.*Gestrichelt: dasselbe System ohne Prüfung/))
  })

  it('ohne starke Redundanz bleibt die Vergleichskurve ganz im Bild', async () => {
    const p = sharedSensorProject()
    // Nur der Sensor: PFD ~ t, ohne Prüfung nach 3τ genau das Dreifache des Zahns, die Achsengrenze.
    const tree = p.diagrams.fehlerbaum!
    const keep = new Set(['n-top', 'n-sensor-1'])
    p.diagrams.fehlerbaum = { ...tree, nodes: Object.fromEntries(Object.entries(tree.nodes).filter(([id]) => keep.has(id))),
      edges: [{ id: 'e-only' as never, from: 'n-top' as never, to: 'n-sensor-1' as never }] }
    const single = calculateResults(p).pfdCurve
    expect(single.error).toBeUndefined()
    render(<ResultsPanel project={p} />)
    await userEvent.click(screen.getByRole('button', { name: 'Berechnen' }))
    const chart = screen.getByRole('img', { name: /Verlauf von PFD\(t\)/ })
    expect(within(chart).queryByText(/^↑/)).toBeNull()
    expect(chart.querySelectorAll('circle.chart-dot')).toHaveLength(2)
  })

  it('Fadenkreuz zeigt zum Prüfzeitpunkt den Wert davor, die Tabelle Viertel des Intervalls', async () => {
    render(<ResultsPanel project={sharedSensorProject()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Berechnen' }))
    const cursor = screen.getByRole('slider', { name: 'Zeitpunkt im Verlauf PFD(t)' })
    fireEvent.keyDown(cursor, { key: 'Home' })
    expect(cursor).toHaveAttribute('aria-valuetext', 't = 0 h: PFD = 0, ohne Prüfung = 0')
    for (let i = 0; i < 4; i++) fireEvent.keyDown(cursor, { key: 'ArrowRight', shiftKey: true })
    expect(cursor).toHaveAttribute('aria-valuenow', String(tau))
    expect(cursor.getAttribute('aria-valuetext')).toBe(`t = 4.380 h: PFD = ${formatValue(exact(tau))}, ohne Prüfung = ${formatValue(exact(tau))}`)
    const section = screen.getByText('Verlauf PFD(t) über drei Prüfintervalle').closest('details')!
    await userEvent.click(within(section).getByText('Werte als Tabelle'))
    const table = within(section).getByRole('table', { name: /Vierteln des Prüfintervalls/ })
    expect(within(table).getAllByRole('row')).toHaveLength(1 + 4 * PFD_INTERVALS + 1)
  })
})
