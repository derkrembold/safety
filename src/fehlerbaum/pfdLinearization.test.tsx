import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { addEdge, addNode, asComponentId, asEdgeId, asNodeId, createEmptyProject, emptyDiagram, putProjectComponent, setDiagram, type Project } from '../core'
import { component, sharedSensorProject } from '../core/fixtures'
import { calculateResults } from './results'
import { ResultsPanel } from './ResultsPanel'

/**
 * #143: Anlass war ein Projekt von Derk. TOP = (E1 ODER E2) UND (E3 UND E4), λ1 = λ2 = 1e-6/h,
 * λ3 = λ4 = 1e-4/h, τ = 5000 h. F(5000 h) ≈ 0,00154 (exakt), PFD(5000 h) ≈ 0,00249 (linear).
 */
function anlass(): Project {
  const ids = ['e1', 'e2', 'e3', 'e4'].map(asComponentId)
  let d = emptyDiagram()
  d = addNode(d, { id: asNodeId('top'), kind: 'and' }, { x: 0, y: 0 })
  d = addNode(d, { id: asNodeId('or'), kind: 'or' }, { x: -100, y: 100 })
  d = addNode(d, { id: asNodeId('and'), kind: 'and' }, { x: 100, y: 100 })
  ids.forEach((id, i) => { d = addNode(d, { id: asNodeId(`n${i + 1}`), kind: 'basicEvent', componentRef: id }) })
  const edges: [string, string][] = [['top', 'or'], ['top', 'and'], ['or', 'n1'], ['or', 'n2'], ['and', 'n3'], ['and', 'n4']]
  edges.forEach(([from, to], i) => { d = addEdge(d, { id: asEdgeId(`e-${i}`), from: asNodeId(from), to: asNodeId(to) }) })
  let p = createEmptyProject('Anlass #143', { missionTimeHours: 10000, testIntervalHours: 5000 })
  ids.forEach((id, i) => { p = putProjectComponent(p, component(id, `Eingang ${i + 1}`, i < 2 ? 1e-6 : 1e-4)) })
  return setDiagram(p, 'fehlerbaum', d)
}

describe('Warnung zur linearen PFD-Näherung (#143)', () => {
  it('liefert PFD(τ) linear und den exakten Wert wie F(t)', () => {
    const results = calculateResults(anlass())
    const pfd = results.pfdCurve as Extract<typeof results.pfdCurve, { points: unknown }>
    const q = (l: number) => -Math.expm1(-l * 5000)
    expect(pfd.linearization!.atTau).toBeCloseTo((1 - (1 - 0.005) ** 2) * 0.25, 15)
    expect(pfd.linearization!.exact).toBeCloseTo((1 - (1 - q(1e-6)) ** 2) * q(1e-4) ** 2, 15)
    // Dieselben Zahlen wie im Anlass und wie in Kurve bzw. F(t) bei t = τ.
    expect(pfd.linearization!.atTau).toBeCloseTo(0.0024938, 7)
    expect(pfd.linearization!.exact).toBeCloseTo(0.0015405, 7)
    expect(pfd.points.find(p => p.t === 5000 && !p.restart)!.pfd).toBe(pfd.linearization!.atTau)
    const atTau = results.curve.points!.reduce((best, p) => Math.abs(p.t - 5000) < Math.abs(best.t - 5000) ? p : best)
    expect(atTau.t).toBe(5000)
    expect(atTau.failure).toBeCloseTo(pfd.linearization!.exact, 15)
    expect(results.warnings).toEqual([])
  })

  it('zeigt die Warnung mit Zahlen unter der PFD-Grafik, auch eingeklappt, und nur einmal', async () => {
    render(<ResultsPanel project={anlass()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Berechnen' }))
    const note = screen.getByRole('note')
    expect(note).toHaveTextContent('λ · τ ≥ 0,1: PFD(t), PFDavg und die SIL-Einordnung sind linear genähert (q ≈ λ · t wie in der IEC 61508, höchstens 1) und liegen über dem exakten Wert. Bei t = τ: PFD = 0,00249, exakt (wie F(t)) 0,00154. Die Kurve ohne Prüfung übertreibt bei großem λ · t noch stärker.')
    const section = screen.getByText('Verlauf PFD(t) über drei Prüfintervalle').closest('details')!
    expect(section.nextElementSibling).toBe(note)
    await userEvent.click(within(section).getByText('Verlauf PFD(t) über drei Prüfintervalle'))
    expect(section).not.toHaveAttribute('open')
    expect(screen.getByRole('note')).toBeVisible()
    expect(screen.getAllByText(/λ · τ ≥ 0,1/)).toHaveLength(1)
  })

  it('keine Warnung, solange λ · τ < 0,1 für alle Komponenten', async () => {
    const p = sharedSensorProject()
    p.parameters = { ...p.parameters, testIntervalHours: 3000 } // größtes λ·τ = 3e-5 · 3000 = 0,09
    expect((calculateResults(p).pfdCurve as { linearization?: unknown }).linearization).toBeUndefined()
    render(<ResultsPanel project={p} />)
    await userEvent.click(screen.getByRole('button', { name: 'Berechnen' }))
    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.queryByText(/λ · τ ≥ 0,1/)).toBeNull()
  })

  it('SIL-Linien heißen „SIL k“ mit Tooltip, keine Linie bei 1e-5', async () => {
    render(<ResultsPanel project={anlass()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Berechnen' }))
    const chart = screen.getByRole('img', { name: /Verlauf von PFD\(t\)/ })
    const labels = [...chart.querySelectorAll('text.chart-label')].map(t => ({ text: t.textContent!.replace(/^Unter dieser Linie.*?\)/, ''), title: t.querySelector('title')?.textContent }))
    const sil = labels.filter(l => l.text.startsWith('SIL'))
    expect(sil.length).toBeGreaterThan(0)
    for (const l of sil) expect(l.title).toBe(`Unter dieser Linie: ${l.text} (PFDavg < 10⁻${'⁰¹²³⁴'[Number(l.text.at(-1))]})`)
    expect(labels.some(l => /Grenze/.test(l.text))).toBe(false)
  })
})

/** Codex zu PR #144. */
describe('Schwelle und Hinweis auf der SIL-Linie (#143)', () => {
  function shared(rate: number, testIntervalHours: number) {
    const p = sharedSensorProject()
    p.components = Object.fromEntries(Object.entries(p.components).map(([id, c]) => [id, { ...c, failureRate: rate }])) as never
    p.parameters = { ...p.parameters, testIntervalHours }
    return calculateResults(p).pfdCurve as { linearization?: unknown }
  }

  it('warnt genau auf der Schwelle, obwohl 3,2e-5 · 3125 in Gleitkomma knapp darunter liegt', () => {
    expect(3.2e-5 * 3125).toBeLessThan(0.1)
    expect(shared(3.2e-5, 3125).linearization).toBeDefined()
    expect(shared(3.2e-5, 3124).linearization).toBeUndefined()
    expect(shared(1e-5, 9999.99).linearization).toBeUndefined()
  })

  it('der Fadenkreuz-Tooltip nennt die SIL-Linie unter der Maus, abseits davon nicht', async () => {
    render(<ResultsPanel project={anlass()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Berechnen' }))
    const cursor = screen.getByRole('slider', { name: 'Zeitpunkt im Verlauf PFD(t)' })
    const chart = screen.getByRole('img', { name: /Verlauf von PFD\(t\)/ })
    const line = [...chart.querySelectorAll('line.reference-sil')].find(l => l.querySelector('title')?.textContent?.includes('SIL 3'))!
    const lineY = Number(line.getAttribute('y1'))
    // Die Trefferfläche ist im viewBox genauso groß wie in Pixeln: Plot 56…462 × 14…196.
    cursor.getBoundingClientRect = () => ({ left: 56, top: 14, width: 406, height: 182, right: 462, bottom: 196, x: 56, y: 14, toJSON: () => ({}) })
    const tooltip = () => chart.closest('.chart-frame')!.querySelector('.chart-tooltip')!
    fireEvent.pointerMove(cursor, { clientX: 200, clientY: lineY + 2 })
    expect(tooltip()).toHaveTextContent('Unter dieser Linie: SIL 3 (PFDavg < 10⁻³)')
    fireEvent.pointerMove(cursor, { clientX: 200, clientY: lineY + 30 })
    expect(tooltip()).not.toHaveTextContent('Unter dieser Linie')
    expect(tooltip()).toHaveTextContent(/^t = /)
  })
})
