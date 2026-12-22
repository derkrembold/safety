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

/** A block's rectangle on the canvas (top left corner and size). */
export interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/**
 * Path of a connection from an output (right side of a block) to an input (left side).
 *
 * The connection is an S-curve over its whole length, as it always was. A long forward
 * S-curve changes its height halfway and can cross blocks standing in between. Only if
 * it crosses one of `obstacles` (the blocks other than its two ends) and the alternative
 * does not, the connection runs straight in its own row and turns within the last
 * `RBD_TURN` before the target instead (#94). So a drawing never gets worse than before,
 * and in a layout like the derived one the alternative is always free. `obstacles` may be
 * a function, so that it is only computed for the few connections that need it.
 */
export function edgeCurve(from: Point, to: Point, obstacles: readonly Rect[] | (() => readonly Rect[]) = []): EdgeCurve {
  const dx = to.x - from.x
  const bend = Math.max(28, Math.abs(dx) / 2)
  const sCurve: EdgeCurve = { points: [from, { x: from.x + bend, y: from.y }, { x: to.x - bend, y: to.y }, to] }
  if (dx <= 2 * RBD_TURN || from.y === to.y) return sCurve
  const rects = typeof obstacles === 'function' ? obstacles() : obstacles
  if (!crosses(sCurve, rects)) return sCurve
  const start = { x: to.x - RBD_TURN, y: from.y }
  const half = RBD_TURN / 2
  const straight: EdgeCurve = { lead: from, points: [start, { x: start.x + half, y: from.y }, { x: to.x - half, y: to.y }, to] }
  return crosses(straight, rects) ? sCurve : straight
}

/**
 * Whether a connection comes closer than `margin` to the inside of any of the rectangles.
 * Sampled about every 2 px, so a curve grazing a corner is caught as well.
 */
export function crosses(curve: EdgeCurve, rects: readonly Rect[], margin = 4): boolean {
  const { box, position } = edgeBounds(curve)
  const near = rects.filter(r => r.x - margin < position.x + box.w && r.x + r.w + margin > position.x &&
    r.y - margin < position.y + box.h && r.y + r.h + margin > position.y)
  if (!near.length) return false
  const all = curve.lead ? [curve.lead, ...curve.points] : curve.points
  const length = all.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - all[i]!.x, p.y - all[i]!.y), 0)
  const points = sampleEdge(curve, Math.max(16, Math.ceil(length / 2)))
  return near.some(r => points.some(p =>
    p.x > r.x - margin && p.x < r.x + r.w + margin && p.y > r.y - margin && p.y < r.y + r.h + margin))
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
