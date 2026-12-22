import type { DiagramDocument, Point } from '../diagram'
import type { NodeId } from '../ids'
import { findCycle } from '../validation'

/**
 * Elemente des BDD-Editors (#4). Ein Knoten (Kreis) steht für eine Komponente und hat zwei
 * Ausgänge: „funktioniert“ (`low`, Richtung 0) und „ausgefallen“ (`high`, Richtung 1). Die
 * Endknoten 0 (Erfolg) und 1 (Ausfall) gibt es je höchstens einmal. Es gibt kein NOT: der
 * Editor kennt nur diese drei Elemente (monotone Funktionen, Konzept.md).
 */
export const BDD_NODE = 'BDD_NODE'
export const BDD_ZERO = 'BDD_ZERO'
export const BDD_ONE = 'BDD_ONE'
export const isBddTerminal = (kind: string) => kind === BDD_ZERO || kind === BDD_ONE

export type BddBranch = 'low' | 'high'
export const BDD_BRANCH_LABEL: Record<BddBranch, string> = { low: 'funktioniert', high: 'ausgefallen' }

export const BDD_NODE_SIZE = { w: 64, h: 64 }
export const BDD_TERMINAL_SIZE = { w: 56, h: 40 }
export const bddSizeOf = (kind: string) => isBddTerminal(kind) ? BDD_TERMINAL_SIZE : BDD_NODE_SIZE

/** Eingang: oben in der Mitte. */
export function bddInput(kind: string, position: Point): Point {
  return { x: position.x + bddSizeOf(kind).w / 2, y: position.y }
}

/** Ausgänge eines Knotens: unten links (funktioniert) und unten rechts (ausgefallen), auf dem Kreis. */
export function bddOutput(branch: BddBranch, position: Point): Point {
  const r = BDD_NODE_SIZE.w / 2
  const offset = r * Math.SQRT1_2
  return { x: position.x + r + (branch === 'low' ? -offset : offset), y: position.y + r + offset }
}

/** Kurve von einem Ausgang nach unten zum Eingang des Nachfolgers. */
export function bddEdgePoints(from: Point, to: Point): [Point, Point, Point, Point] {
  const bend = Math.max(28, Math.abs(to.y - from.y) / 2)
  return [from, { x: from.x, y: from.y + bend }, { x: to.x, y: to.y - bend }, to]
}

/**
 * Warum sich `from` (Ausgang `branch`) nicht mit `to` verbinden lässt, oder `undefined`.
 * Jeder Ausgang hat genau einen Nachfolger; Kreise sind nicht erlaubt.
 */
export function bddConnectError(diagram: DiagramDocument, from: NodeId, branch: BddBranch, to: NodeId): string | undefined {
  const source = diagram.nodes[from], target = diagram.nodes[to]
  if (!source || !target) return 'Unbekanntes Element.'
  if (source.kind !== BDD_NODE) return 'Endknoten haben keinen Ausgang.'
  if (from === to) return 'Ein Knoten kann nicht mit sich selbst verbunden werden.'
  if (diagram.edges.some(edge => edge.from === from && edge.fromPort === branch)) {
    return `Der Ausgang „${BDD_BRANCH_LABEL[branch]}“ ist schon verbunden. Lösche zuerst die bestehende Verbindung.`
  }
  const next = { ...diagram, edges: [...diagram.edges, { id: 'probe' as never, from, to, fromPort: branch }] }
  if (findCycle(next)) return 'Diese Verbindung würde einen Kreis erzeugen.'
  return undefined
}
