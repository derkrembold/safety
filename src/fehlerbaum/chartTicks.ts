/**
 * Zeitachse des Verlaufs R(t)/F(t) (#46): Einheit, Nachkommastellen und Teilstriche.
 * Die Rechnung bleibt in Stunden, nur die Anzeige wechselt bei kurzen Missionsdauern auf
 * Minuten oder Sekunden, damit verschiedene Zeitpunkte nie gleich beschriftet sind.
 */
export interface TimeScale {
  unit: 'h' | 'min' | 's'
  /** Anzeigewert = Stunden · factor */
  factor: number
}

export function timeScale(endHours: number): TimeScale {
  if (endHours >= 1) return { unit: 'h', factor: 1 }
  if (endHours * 60 >= 1) return { unit: 'min', factor: 60 }
  return { unit: 's', factor: 3600 }
}

/** So viele Nachkommastellen, dass Werte im Abstand `step` verschieden beschriftet sind. */
export function decimalsFor(step: number): number {
  if (!(step > 0) || step >= 1) return 0
  return Math.min(Math.max(Math.ceil(-Math.log10(step) - 1e-9), 0), 8)
}

export function formatTime(hours: number, scale: TimeScale, decimals: number): string {
  const value = hours * scale.factor
  return `${value.toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: decimals })} ${scale.unit}`
}

/** Runde Teilstriche in der Anzeigeeinheit, von 0 bis vor das Ende; das Ende kommt immer dazu. */
export function timeTicks(end: number): { ticks: number[]; step: number } {
  const raw = end / 5
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map(f => f * magnitude).find(s => s >= raw * (1 - 1e-9))!
  const ticks: number[] = []
  for (let i = 0; i * step < end * (1 - 1e-9); i++) ticks.push(i * step)
  return { ticks: [...ticks, end], step }
}

/** Geschätzte Breite einer Achsenbeschriftung im SVG; die App nutzt eine Monospace-Schrift. */
export const labelWidth = (text: string, fontSize = 11) => text.length * fontSize * 0.62

/**
 * Lässt Zwischenmarken weg, deren Beschriftung die rechtsbündige Endmarke berühren würde.
 * Die letzte Marke ist das Ende (rechtsbündig), die erste der Anfang (linksbündig), dazwischen
 * zentriert.
 */
export function visibleTicks<T extends { x: number; label: string }>(ticks: T[], gap = 8): T[] {
  if (ticks.length < 3) return ticks
  const end = ticks[ticks.length - 1]!
  const endLeft = end.x - labelWidth(end.label)
  const middle = ticks.slice(1, -1).filter(t => t.x + labelWidth(t.label) / 2 + gap <= endLeft)
  return [ticks[0]!, ...middle, end]
}

/** Kurzform kleiner Wahrscheinlichkeiten für Achse und Beschriftungen: drei gültige Stellen. */
export function shortValue(value: number): string {
  if (value === 0) return '0'
  // Wie formatValue mit „e-“, aber ohne Nullen am Ende der Mantisse (8e-4 statt 8,00e-4).
  if (Math.abs(value) < 1e-3) return value.toExponential(2).replace(/\.?0+e/, 'e').replace('.', ',')
  return value.toLocaleString('de-DE', { maximumSignificantDigits: 3 })
}

/** y-Achse von 0 bis knapp über `top`, mit runden Teilstrichen (#140). */
export function niceAxis(top: number): { max: number; ticks: number[] } {
  if (!(top > 0)) return { max: 1, ticks: [0, 0.25, 0.5, 0.75, 1] }
  const raw = top / 4
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map(f => f * magnitude).find(s => s >= raw * (1 - 1e-9))!
  const count = Math.ceil(top / step - 1e-9)
  const ticks = Array.from({ length: count + 1 }, (_, i) => Number((i * step).toPrecision(12)))
  return { max: ticks[ticks.length - 1]!, ticks }
}

/**
 * Schwellen der Low-Demand-SIL-Stufen (PFDavg), wie `silBand` in results.ts. Jede Linie ist die
 * Grenze, die PFDavg für diese Stufe unterschreiten muss (#143: „SIL 3“ statt „Grenze SIL 2/3“).
 * 10⁻⁵ ist nur das untere Ende des SIL-4-Bands, keine Schwelle, und wird nicht gezeichnet.
 */
export const SIL_LIMITS = [
  { value: 1e-1, label: 'SIL 1', title: 'Unter dieser Linie: SIL 1 (PFDavg < 10⁻¹)' },
  { value: 1e-2, label: 'SIL 2', title: 'Unter dieser Linie: SIL 2 (PFDavg < 10⁻²)' },
  { value: 1e-3, label: 'SIL 3', title: 'Unter dieser Linie: SIL 3 (PFDavg < 10⁻³)' },
  { value: 1e-4, label: 'SIL 4', title: 'Unter dieser Linie: SIL 4 (PFDavg < 10⁻⁴)' },
] as const

/** Beschriftungen am rechten Rand mindestens `gap` auseinanderschieben, im Plot bleibend. */
export function spreadLabels(ys: number[], gap: number, top: number, bottom: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y)
  const placed = order.map(o => o.y)
  for (let k = 1; k < placed.length; k++) placed[k] = Math.max(placed[k]!, placed[k - 1]! + gap)
  const overflow = placed.length ? placed[placed.length - 1]! - bottom : 0
  if (overflow > 0) for (let k = 0; k < placed.length; k++) placed[k] = placed[k]! - overflow
  for (let k = 0; k < placed.length; k++) placed[k] = Math.max(placed[k]!, top + k * gap)
  const result: number[] = []
  order.forEach((o, k) => { result[o.i] = placed[k]! })
  return result
}

/**
 * Nachkommastellen für Zeitangaben: mindestens so viele, dass benachbarte Zeitpunkte verschieden
 * beschriftet sind, und so viele, dass jeder Zeitpunkt auf 0,1 % des kleinsten Abstands genau ist.
 */
export function timeDecimals(values: number[]): number {
  const sorted = [...new Set(values)].sort((a, b) => a - b)
  let spacing = Infinity
  for (let i = 1; i < sorted.length; i++) spacing = Math.min(spacing, sorted[i]! - sorted[i - 1]!)
  if (!Number.isFinite(spacing)) return 0
  for (let d = decimalsFor(spacing); d < 8; d++) {
    const unit = 10 ** d
    if (sorted.every(v => Math.abs(Math.round(v * unit) / unit - v) <= spacing / 1000)) return d
  }
  return 8
}
