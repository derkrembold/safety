import { useState, type KeyboardEvent } from 'react'
import { formatValue, type CurvePoint } from './results'
import { decimalsFor, formatTime, timeScale, timeTicks, visibleTicks } from './chartTicks'

/**
 * #46: Verlauf von R(t) und F(t) des Systems von 0 bis zur Missionsdauer.
 * Eigenes SVG ohne Bibliothek. Eine y-Achse (0 bis 1), beide Kurven direkt am Ende beschriftet,
 * Fadenkreuz mit Werten bei Maus oder Pfeiltasten, Wertetabelle zum Aufklappen.
 */
const WIDTH = 640, HEIGHT = 230
const PLOT = { left: 48, right: 470, top: 14, bottom: 196 }
const Y_TICKS = [0, 0.25, 0.5, 0.75, 1]
const SERIES = [
  { key: 'reliability', label: 'R(t)', className: 'curve-reliability' },
  { key: 'failure', label: 'F(t)', className: 'curve-failure' },
] as const


/** Beschriftungen am Kurvenende mindestens `gap` Pixel auseinanderschieben, im Plot bleibend. */
function spread(a: number, b: number, gap = 16): [number, number] {
  if (Math.abs(a - b) >= gap) return [a, b]
  const middle = Math.min(Math.max((a + b) / 2, PLOT.top + gap / 2), PLOT.bottom - gap / 2)
  return a <= b ? [middle - gap / 2, middle + gap / 2] : [middle + gap / 2, middle - gap / 2]
}

export function ReliabilityChart({ points }: { points: CurvePoint[] }) {
  const [active, setActive] = useState<number>()
  const [tableOpen, setTableOpen] = useState(false)
  const end = points[points.length - 1]!.t
  // Einheit und Genauigkeit nach dem Abstand der Kurvenpunkte, damit Fadenkreuz, Tabelle und
  // Endwert verschiedene Zeitpunkte nie gleich beschriften (auch bei Missionsdauern unter 1 h).
  const scale = timeScale(end)
  const pointDecimals = decimalsFor((end * scale.factor) / (points.length - 1))
  const hours = (t: number) => formatTime(t, scale, pointDecimals)
  const axis = timeTicks(end * scale.factor)
  const x = (t: number) => PLOT.left + (t / end) * (PLOT.right - PLOT.left)
  const y = (value: number) => PLOT.bottom - value * (PLOT.bottom - PLOT.top)
  const path = (key: 'reliability' | 'failure') => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(2)},${y(p[key]).toFixed(2)}`).join(' ')
  const last = points[points.length - 1]!
  const [labelR, labelF] = spread(y(last.reliability), y(last.failure))
  const point = active === undefined ? undefined : points[active]

  function pick(clientX: number, target: SVGRectElement) {
    const box = target.getBoundingClientRect()
    if (!box.width) return
    const fraction = Math.min(Math.max((clientX - box.left) / box.width, 0), 1)
    setActive(Math.round(fraction * (points.length - 1)))
  }
  function key(event: KeyboardEvent) {
    const step = event.shiftKey ? 10 : 1
    const current = active ?? points.length - 1
    const next = event.key === 'ArrowLeft' ? current - step : event.key === 'ArrowRight' ? current + step
      : event.key === 'Home' ? 0 : event.key === 'End' ? points.length - 1 : undefined
    if (next === undefined) return
    event.preventDefault()
    setActive(Math.min(Math.max(next, 0), points.length - 1))
  }

  return <div className="reliability-chart">
    <ul className="chart-legend" aria-label="Legende">
      {SERIES.map(s => <li key={s.key}><svg width="18" height="8" aria-hidden="true"><line x1="1" y1="4" x2="17" y2="4" className={s.className} /></svg>{s.label === 'R(t)' ? 'R(t)' : 'F(t) = 1 − R(t)'}</li>)}
    </ul>
    <div className="chart-frame">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img"
        aria-label={`Verlauf von R(t) und F(t) von 0 bis ${hours(end)}. Bei ${hours(end)}: R = ${formatValue(last.reliability)}, F = ${formatValue(last.failure)}.`}>
        {Y_TICKS.map(v => <g key={v}>
          <line className="chart-grid" x1={PLOT.left} x2={PLOT.right} y1={y(v)} y2={y(v)} />
          <text className="chart-tick" x={PLOT.left - 6} y={y(v)} textAnchor="end" dominantBaseline="middle">{v.toLocaleString('de-DE')}</text>
        </g>)}
        {visibleTicks(axis.ticks.map((value, i) => {
          const last = i === axis.ticks.length - 1, t = last ? end : value / scale.factor
          return { x: x(t), label: last ? hours(end) : formatTime(t, scale, decimalsFor(axis.step)), anchor: (last ? 'end' : i === 0 ? 'start' : 'middle') as 'end' | 'start' | 'middle' }
        })).map(tick => <text key={tick.label} className="chart-tick time-tick" x={tick.x} y={PLOT.bottom + 16} textAnchor={tick.anchor}>{tick.label}</text>)}
        <text className="chart-tick" x={(PLOT.left + PLOT.right) / 2} y={HEIGHT - 2} textAnchor="middle">Zeit t</text>
        {SERIES.map(s => <path key={s.key} className={`chart-line ${s.className}`} d={path(s.key)} />)}
        {SERIES.map(s => <circle key={s.key} className={`chart-dot ${s.className}`} cx={x(end)} cy={y(last[s.key])} r="4" />)}
        <text className="chart-label" x={PLOT.right + 10} y={labelR} dominantBaseline="middle">R({hours(end)}) = {formatValue(last.reliability)}</text>
        <text className="chart-label" x={PLOT.right + 10} y={labelF} dominantBaseline="middle">F({hours(end)}) = {formatValue(last.failure)}</text>
        {point && <g className="chart-crosshair">
          <line x1={x(point.t)} x2={x(point.t)} y1={PLOT.top} y2={PLOT.bottom} />
          {SERIES.map(s => <circle key={s.key} className={`chart-dot ${s.className}`} cx={x(point.t)} cy={y(point[s.key])} r="4" />)}
        </g>}
        <rect className="chart-hit" x={PLOT.left} y={PLOT.top} width={PLOT.right - PLOT.left} height={PLOT.bottom - PLOT.top}
          tabIndex={0} role="slider" aria-label="Zeitpunkt im Verlauf" aria-valuemin={0} aria-valuemax={end}
          aria-valuenow={point?.t ?? end} aria-valuetext={point ? `t = ${hours(point.t)}: R = ${formatValue(point.reliability)}, F = ${formatValue(point.failure)}` : undefined}
          onPointerMove={e => pick(e.clientX, e.currentTarget)} onPointerLeave={() => setActive(undefined)}
          onKeyDown={key} onBlur={() => setActive(undefined)} />
      </svg>
      {point && <div role="status" className="chart-tooltip" style={{ left: `${(x(point.t) / WIDTH) * 100}%`, transform: x(point.t) > (PLOT.left + PLOT.right) / 2 ? 'translateX(calc(-100% - 10px))' : 'translateX(10px)' }}>
        <strong>t = {hours(point.t)}</strong>
        {SERIES.map(s => <span key={s.key}><svg width="14" height="8" aria-hidden="true"><line x1="1" y1="4" x2="13" y2="4" className={s.className} /></svg>{s.label} = {formatValue(point[s.key])}</span>)}
      </div>}
    </div>
    <details onToggle={e => setTableOpen(e.currentTarget.open)}>
      <summary>Werte als Tabelle</summary>
      {tableOpen && <div className="component-table-scroll"><table>
        <caption>Verlauf in Zehntelschritten der Missionsdauer</caption>
        <thead><tr><th scope="col">t</th><th scope="col">R(t)</th><th scope="col">F(t)</th></tr></thead>
        <tbody>{points.filter((_, i) => i % ((points.length - 1) / 10) === 0).map(p => <tr key={p.t}><th scope="row">{hours(p.t)}</th><td>{formatValue(p.reliability)}</td><td>{formatValue(p.failure)}</td></tr>)}</tbody>
      </table></div>}
    </details>
  </div>
}
