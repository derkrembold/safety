import { PFD_INTERVALS, type PfdPoint } from './results'

/** Die y-Achse reicht höchstens bis zum Dreifachen des höchsten Zahns. */
const PFD_AXIS_LIMIT = 3
import { TimeChart, type ChartSeries, type ReferenceLine } from './TimeChart'
import { niceAxis, shortValue, SIL_LIMITS } from './chartTicks'

/**
 * #140: PFD(t) des Systems über drei Prüfintervalle. Perfekte Prüfung alle τ setzt PFD(t) auf 0
 * zurück (Sägezahn); die gestrichelte Vergleichskurve zeigt dasselbe System ohne Prüfung.
 * PFDavg ist die mittlere Höhe eines Zahns, die SIL-Grenzen im sichtbaren Bereich als Hilfslinien.
 */
const SERIES: ChartSeries[] = [
  { key: 'pfd', label: 'PFD(t)', legend: 'PFD(t), Prüfung alle τ', short: 'PFD', className: 'curve-failure', endLabel: (_, v) => `PFD = ${shortValue(v)}` },
  { key: 'untested', label: 'ohne Prüfung', legend: 'ohne Prüfung', short: 'ohne Prüfung', className: 'curve-failure', dashed: true, lineClassName: 'curve-faded', endLabel: (_, v) => `ohne Prüfung = ${shortValue(v)}` },
]

export function PfdChart({ points, testInterval, average }: { points: PfdPoint[]; testInterval: number; average: number }) {
  // Achse nach dem Sägezahn: bis zur Vergleichskurve, höchstens das Dreifache des höchsten Zahns. Eine einzelne Komponente
  // (PFD ~ t) bleibt so ganz im Bild, ihre Vergleichskurve erreicht nach 3τ genau das Dreifache.
  // Sonst drückt eine stark redundante Struktur (ohne Prüfung ~ t^k) den Sägezahn an die Nulllinie.
  const tooth = Math.max(...points.map(p => p.pfd), average)
  const top = Math.min(Math.max(...points.map(p => p.untested), tooth), PFD_AXIS_LIMIT * tooth)
  const axis = niceAxis(top)
  const references: ReferenceLine[] = [
    { value: average, label: `PFDavg = ${shortValue(average)}`, className: 'reference-average' },
    // Nur Grenzen, die sich sichtbar von der Nulllinie abheben (mindestens 5 % der Achsenhöhe).
    ...SIL_LIMITS.filter(l => l.value <= axis.max && l.value >= axis.max * 0.05).map(l => ({ value: l.value, label: l.label, title: l.title, className: 'reference-sil' })),
  ]
  const ticks = Array.from({ length: PFD_INTERVALS + 1 }, (_, k) => k * testInterval)
  return <TimeChart
    name={`Verlauf von PFD(t) über ${PFD_INTERVALS} Prüfintervalle, mit Prüfung alle τ und ohne Prüfung. PFDavg = ${shortValue(average)}.`}
    cursorLabel="Zeitpunkt im Verlauf PFD(t)"
    points={points.map(p => ({ t: p.t, values: { pfd: p.pfd, untested: p.untested }, restart: p.restart }))}
    series={SERIES} yMax={axis.max} yTicks={axis.ticks} formatY={shortValue} references={references} xTicks={ticks}
    tableTimes={Array.from({ length: 4 * PFD_INTERVALS + 1 }, (_, i) => testInterval * i / 4)}
    tableCaption="Verlauf in Vierteln des Prüfintervalls. Zu den Prüfzeitpunkten der Wert unmittelbar vor der Prüfung." />
}
