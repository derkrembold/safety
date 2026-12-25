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
