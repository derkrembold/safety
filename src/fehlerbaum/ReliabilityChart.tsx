import { CURVE_STEPS, formatValue, type CurvePoint } from './results'
import { TimeChart, type ChartSeries } from './TimeChart'
import { formatTime, decimalsFor, timeScale } from './chartTicks'

/** #46: Verlauf von R(t) und F(t) des Systems von 0 bis zur Missionsdauer. */
const SERIES: ChartSeries[] = [
  { key: 'reliability', label: 'R(t)', legend: 'R(t)', short: 'R', className: 'curve-reliability', endLabel: (t, v) => `R(${t}) = ${formatValue(v)}` },
  { key: 'failure', label: 'F(t)', legend: 'F(t) = 1 − R(t)', short: 'F', className: 'curve-failure', endLabel: (t, v) => `F(${t}) = ${formatValue(v)}` },
]

export function ReliabilityChart({ points }: { points: CurvePoint[] }) {
  const end = points[points.length - 1]!
  const scale = timeScale(end.t)
  const endTime = formatTime(end.t, scale, decimalsFor((end.t * scale.factor) / (points.length - 1)))
  return <TimeChart
    name={`Verlauf von R(t) und F(t) von 0 bis ${endTime}. Bei ${endTime}: R = ${formatValue(end.reliability)}, F = ${formatValue(end.failure)}.`}
    cursorLabel="Zeitpunkt im Verlauf R(t)/F(t)"
    points={points.map(p => ({ t: p.t, values: { reliability: p.reliability, failure: p.failure } }))}
    series={SERIES} yMax={1} yTicks={[0, 0.25, 0.5, 0.75, 1]} formatY={v => v.toLocaleString('de-DE')}
    tableEvery={(points.length - 1) / 10 || CURVE_STEPS} tableCaption="Verlauf in Zehntelschritten der Missionsdauer" />
}
