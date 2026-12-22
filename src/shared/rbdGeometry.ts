import type { Point } from '../core/diagram'

/** Size of a block (and of Anfang/Ende) in the reliability block diagram editor. */
export const RBD_BLOCK_WIDTH = 144
export const RBD_BLOCK_HEIGHT = 52

/**
 * Horizontal length over which a long connection changes its height, right before its
 * target (#94). A layout keeps every connection clear of foreign blocks if the gap
 * between two columns is at least this wide.
 */
export const RBD_TURN = 64

/**
 * A connection: a cubic Bézier curve, optionally preceded by a straight horizontal lead
 * from `lead` to the curve's first point.
 */
export interface EdgeCurve {
  readonly lead?: Point
  readonly points: readonly [Point, Point, Point, Point]
}

/**
 * Path of a connection from an output (right side of a block) to an input (left side).
 *
 * Short connections are an S-curve over their whole length, as before. A long forward
 * connection would change its height halfway and cross whatever blocks stand in the
 * columns in between, so it runs straight in its own row and only turns within the last
 * `RBD_TURN` before the target (#94).
 */
export function edgeCurve(from: Point, to: Point): EdgeCurve {
  const dx = to.x - from.x
  if (dx > 2 * RBD_TURN && from.y !== to.y) {
    const start = { x: to.x - RBD_TURN, y: from.y }
    const half = RBD_TURN / 2
    return { lead: from, points: [start, { x: start.x + half, y: from.y }, { x: to.x - half, y: to.y }, to] }
  }
  const bend = Math.max(28, Math.abs(dx) / 2)
  return { points: [from, { x: from.x + bend, y: from.y }, { x: to.x - bend, y: to.y }, to] }
}

export function edgePath({ lead, points: [p0, p1, p2, p3] }: EdgeCurve, dx = 0, dy = 0): string {
  const at = (p: Point) => `${p.x + dx} ${p.y + dy}`
  return `M ${at(lead ?? p0)}${lead ? ` L ${at(p0)}` : ''} C ${at(p1)}, ${at(p2)}, ${at(p3)}`
}

/**
 * Bounding box of a connection. A Bézier curve lies within the convex hull of its control
 * points, so their rectangle covers it. Backward connections (target left of the source)
 * swing out beyond both blocks and would otherwise be clipped (Codex review PR #81).
 */
export function edgeBounds({ lead, points }: EdgeCurve): { box: { w: number; h: number }; position: Point } {
  const all = lead ? [lead, ...points] : points
  const xs = all.map(p => p.x), ys = all.map(p => p.y)
  const x = Math.min(...xs), y = Math.min(...ys)
  return { box: { w: Math.max(...xs) - x, h: Math.max(...ys) - y }, position: { x, y } }
}

/** Points along a connection, for geometric checks. */
export function sampleEdge({ lead, points: [p0, p1, p2, p3] }: EdgeCurve, steps = 64): Point[] {
  const result: Point[] = []
  if (lead) {
    for (let i = 0; i < steps; i++) result.push({ x: lead.x + (p0.x - lead.x) * i / steps, y: lead.y })
  }
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t
    result.push({ x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y })
  }
  return result
}
