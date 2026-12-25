import { useId, useState, type KeyboardEvent } from 'react'
import { formatValue } from './results'
import { decimalsFor, formatTime, spreadLabels, timeDecimals, timeScale, timeTicks, visibleTicks } from './chartTicks'

/**
 * Gemeinsames Zeitdiagramm für die Verläufe im Ergebnisbereich: R(t)/F(t) (#46) und PFD(t)
 * (#140). Eigenes SVG ohne Bibliothek: eine y-Achse, Legende und direkte Beschriftung am rechten
 * Rand, Fadenkreuz mit Werten per Maus oder Pfeiltasten, Wertetabelle zum Aufklappen.
 */
const WIDTH = 640, HEIGHT = 230
const PLOT = { left: 56, right: 462, top: 14, bottom: 196 }
/** So nah (viewBox-Einheiten) muss die Maus an einer Bezugslinie sein, damit ihr Hinweis erscheint. */
const REFERENCE_HOVER = 5

export interface ChartSeries {
  key: string
  /** Kurzname im Tooltip, im zugänglichen Wert und in der Tabelle, z. B. „R(t)“. */
  label: string
  /** Name in der Legende, z. B. „F(t) = 1 − R(t)“. */
  legend: string
  /** Kurzname im zugänglichen Wert, z. B. „R“. */
  short: string
  className: string
  dashed?: boolean
  /** Beschriftung am Kurvenende, z. B. „R(8.760 h) = 0,767“; ohne: keine Beschriftung am Ende. */
  endLabel?: (endTime: string, value: number) => string
  /** Zusätzliche Klasse der Linie, z. B. für eine zurückgenommene Vergleichskurve. */
  lineClassName?: string
}
export interface ChartPoint {
  t: number
  values: Record<string, number>
  /**
   * Beginnt nach einem Sprung zur selben Zeit neu (Prüfung, #140). Gehört zur Linie, aber nicht
   * zu Fadenkreuz und Tabelle, die zu diesem Zeitpunkt den Wert unmittelbar davor zeigen.
   */
  restart?: boolean
}
export interface ReferenceLine { value: number; label: string; className: string; /** Tooltip an Linie und Beschriftung. */ title?: string }

export interface TimeChartProps {
  name: string
  /** Name des Fadenkreuzes für Tastatur und Screenreader. */
  cursorLabel: string
  points: ChartPoint[]
  series: ChartSeries[]
  /** Oberes Ende der y-Achse und ihre Teilstriche. */
  yMax: number
  yTicks: number[]
  formatY: (value: number) => string
  references?: ReferenceLine[]
  /** Teilstriche der Zeitachse in Stunden; ohne: runde Werte, Ende immer dabei. */
  xTicks?: number[]
  /** Zeitpunkte der Tabellenzeilen in Stunden (je die nächstgelegene Stützstelle) und Beschriftung. */
  tableTimes: number[]
  tableCaption: string
}

export function TimeChart({ name, cursorLabel, points, series, yMax, yTicks, formatY, references = [], xTicks, tableTimes, tableCaption }: TimeChartProps) {
  const [active, setActive] = useState<number>()
  // Höhe des Mauszeigers im Plot (viewBox-Einheiten), für Hinweise zu Bezugslinien unter der Maus.
  const [pointerY, setPointerY] = useState<number>()
  const [tableOpen, setTableOpen] = useState(false)
  const clipId = `chart-clip-${useId().replace(/:/g, '')}`
  const samples = points.filter(p => !p.restart)
  const end = samples[samples.length - 1]!.t
  // Einheit und Genauigkeit nach dem Abstand der Stützstellen, damit Fadenkreuz, Tabelle und
  // Endwert verschiedene Zeitpunkte nie gleich beschriften (auch bei Dauern unter 1 h).
  const scale = timeScale(end)
  // Genug Stellen, dass jede Stützstelle und jede Marke auf 0,1 % ihres kleinsten Abstands genau
  // angezeigt wird (Codex zu PR #142: τ = 40,4 h erschien als „40 h“).
  const pointDecimals = timeDecimals([...samples.map(p => p.t), ...(xTicks ?? []), ...tableTimes].map(t => t * scale.factor))
  const time = (t: number) => formatTime(t, scale, pointDecimals)
  const x = (t: number) => PLOT.left + (t / end) * (PLOT.right - PLOT.left)
  const y = (value: number) => PLOT.bottom - (value / yMax) * (PLOT.bottom - PLOT.top)
  const path = (key: string) => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(2)},${y(p.values[key]!).toFixed(2)}`).join(' ')
  const last = samples[samples.length - 1]!
  const labelled = series.filter(s => s.endLabel)
  // Werte über dem Achsenende (#140: Vergleichskurve ohne Prüfung) laufen oben aus dem Bild; ihre
  // Beschriftung steht am oberen Rand mit Pfeil, Tooltip und Tabelle zeigen die echten Werte.
  const above = (value: number) => value > yMax * (1 + 1e-9)
  const yClamped = (value: number) => Math.max(y(value), PLOT.top)
  const rightLabels = [
    ...labelled.map(s => ({ key: s.key, y: yClamped(last.values[s.key]!), text: `${above(last.values[s.key]!) ? '↑ ' : ''}${s.endLabel!(time(end), last.values[s.key]!)}`, title: undefined as string | undefined })),
    ...references.map(r => ({ key: r.label, y: y(r.value), text: r.label, title: r.title })),
  ]
  const placed = spreadLabels(rightLabels.map(l => l.y), 17, PLOT.top, PLOT.bottom + 8)
  const point = active === undefined ? undefined : samples[active]
  // Die Trefferfläche des Fadenkreuzes liegt über den Bezugslinien und fängt deren eigenen Tooltip
  // ab (Codex zu PR #144). Deshalb nennt der Fadenkreuz-Tooltip die Linie, die die Maus berührt.
  const touched = pointerY === undefined ? [] : references.filter(r => r.title && Math.abs(y(r.value) - pointerY) <= REFERENCE_HOVER)
  const valueText = (p: ChartPoint) => `t = ${time(p.t)}: ${series.map(s => `${s.short} = ${formatValue(p.values[s.key]!)}`).join(', ')}`
  const ticks = (() => {
    if (xTicks) return xTicks.map((t, i) => ({ x: x(t), label: time(t), anchor: (i === xTicks.length - 1 ? 'end' : i === 0 ? 'start' : 'middle') as 'end' | 'start' | 'middle' }))
    const axis = timeTicks(end * scale.factor)
    return axis.ticks.map((value, i) => {
      const isEnd = i === axis.ticks.length - 1, t = isEnd ? end : value / scale.factor
      return { x: x(t), label: isEnd ? time(end) : formatTime(t, scale, decimalsFor(axis.step)), anchor: (isEnd ? 'end' : i === 0 ? 'start' : 'middle') as 'end' | 'start' | 'middle' }
    })
  })()

  function nearest(t: number): number {
    let best = 0
    for (let i = 1; i < samples.length; i++) if (Math.abs(samples[i]!.t - t) < Math.abs(samples[best]!.t - t)) best = i
    return best
  }
  function pick(clientX: number, clientY: number, target: SVGRectElement) {
    const box = target.getBoundingClientRect()
    if (!box.width) return
    setPointerY(box.height ? PLOT.top + ((clientY - box.top) / box.height) * (PLOT.bottom - PLOT.top) : undefined)
    const fraction = Math.min(Math.max((clientX - box.left) / box.width, 0), 1)
    // Stützstellen liegen nicht unbedingt gleichmäßig (Knicke bei 1/λ): die zeitlich nächste wählen.
    setActive(nearest(fraction * end))
  }
  function key(event: KeyboardEvent) {
    const step = event.shiftKey ? 10 : 1
    const current = active ?? samples.length - 1
    const next = event.key === 'ArrowLeft' ? current - step : event.key === 'ArrowRight' ? current + step
      : event.key === 'Home' ? 0 : event.key === 'End' ? samples.length - 1 : undefined
    if (next === undefined) return
    event.preventDefault()
    setActive(Math.min(Math.max(next, 0), samples.length - 1))
  }
  const key18 = (s: ChartSeries, width: number) => <svg width={width} height="8" aria-hidden="true"><line x1="1" y1="4" x2={width - 1} y2="4" className={`${s.className}${s.dashed ? ' chart-dashed' : ''}`} /></svg>

  return <div className="time-chart">
    <ul className="chart-legend" aria-label="Legende">
      {series.map(s => <li key={s.key}>{key18(s, 18)}{s.legend}</li>)}
    </ul>
    <div className="chart-frame">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={name}>
        <defs><clipPath id={clipId}><rect x={PLOT.left - 4} y={PLOT.top - 2} width={PLOT.right - PLOT.left + 8} height={PLOT.bottom - PLOT.top + 6} /></clipPath></defs>
        {yTicks.map(v => <g key={v}>
          <line className="chart-grid" x1={PLOT.left} x2={PLOT.right} y1={y(v)} y2={y(v)} />
          <text className="chart-tick" x={PLOT.left - 6} y={y(v)} textAnchor="end" dominantBaseline="middle">{formatY(v)}</text>
        </g>)}
        {visibleTicks(ticks).map(tick => <text key={tick.label} className="chart-tick time-tick" x={tick.x} y={PLOT.bottom + 16} textAnchor={tick.anchor}>{tick.label}</text>)}
        <text className="chart-tick" x={(PLOT.left + PLOT.right) / 2} y={HEIGHT - 2} textAnchor="middle">Zeit t</text>
        {references.map(r => <line key={r.label} className={`chart-reference ${r.className}`} x1={PLOT.left} x2={PLOT.right} y1={y(r.value)} y2={y(r.value)}>{r.title && <title>{r.title}</title>}</line>)}
        <g clipPath={`url(#${clipId})`}>{series.map(s => <path key={s.key} className={`chart-line ${s.className}${s.dashed ? ' chart-dashed' : ''}${s.lineClassName ? ` ${s.lineClassName}` : ''}`} d={path(s.key)} />)}</g>
        {labelled.filter(s => !above(last.values[s.key]!)).map(s => <circle key={s.key} className={`chart-dot ${s.className}`} cx={x(end)} cy={y(last.values[s.key]!)} r="4" />)}
        {rightLabels.map((l, i) => <text key={l.key} className="chart-label" x={PLOT.right + 10} y={placed[i]} dominantBaseline="middle">{l.title && <title>{l.title}</title>}{l.text}</text>)}
        {point && <g className="chart-crosshair">
          <line x1={x(point.t)} x2={x(point.t)} y1={PLOT.top} y2={PLOT.bottom} />
          {series.filter(s => !above(point.values[s.key]!)).map(s => <circle key={s.key} className={`chart-dot ${s.className}`} cx={x(point.t)} cy={y(point.values[s.key]!)} r="4" />)}
        </g>}
        <rect className="chart-hit" x={PLOT.left} y={PLOT.top} width={PLOT.right - PLOT.left} height={PLOT.bottom - PLOT.top}
          tabIndex={0} role="slider" aria-label={cursorLabel} aria-valuemin={0} aria-valuemax={end}
          aria-valuenow={point?.t ?? end} aria-valuetext={point ? valueText(point) : undefined}
          onPointerMove={e => pick(e.clientX, e.clientY, e.currentTarget)} onPointerLeave={() => { setActive(undefined); setPointerY(undefined) }}
          onKeyDown={e => { setPointerY(undefined); key(e) }} onBlur={() => setActive(undefined)} />
      </svg>
      {point && <div role="status" className="chart-tooltip" style={{ left: `${(x(point.t) / WIDTH) * 100}%`, transform: x(point.t) > (PLOT.left + PLOT.right) / 2 ? 'translateX(calc(-100% - 10px))' : 'translateX(10px)' }}>
        <strong>t = {time(point.t)}</strong>
        {series.map(s => <span key={s.key}>{key18(s, 14)}{s.label} = {formatValue(point.values[s.key]!)}</span>)}
        {touched.map(r => <span key={r.label} className="chart-tooltip-reference">{r.title}</span>)}
      </div>}
    </div>
    <details onToggle={e => setTableOpen(e.currentTarget.open)}>
      <summary>Werte als Tabelle</summary>
      {tableOpen && <div className="component-table-scroll"><table>
        <caption>{tableCaption}</caption>
        <thead><tr><th scope="col">t</th>{series.map(s => <th key={s.key} scope="col">{s.label}</th>)}</tr></thead>
        <tbody>{[...new Set(tableTimes.map(nearest))].map(i => samples[i]!).map(p => <tr key={p.t}><th scope="row">{time(p.t)}</th>{series.map(s => <td key={s.key}>{formatValue(p.values[s.key]!)}</td>)}</tr>)}</tbody>
      </table></div>}
    </details>
  </div>
}
