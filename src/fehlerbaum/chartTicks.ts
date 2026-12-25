/** Runde Teilstriche der Zeitachse. Die Missionsdauer selbst steht immer am Ende. */
export function timeTicks(end: number): number[] {
  const raw = end / 5
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map(f => f * magnitude).find(s => s >= raw)!
  const ticks: number[] = []
  for (let tick = 0; tick < end * 0.9; tick += step) ticks.push(tick)
  return [...ticks, end]
}
