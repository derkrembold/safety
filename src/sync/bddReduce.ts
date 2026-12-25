import { BDD_NODE, BDD_ONE, buildBddFromBddDiagram, isBddTerminal } from '../core/bdd/editor'
import type { ComponentDefinition } from '../core/component'
import type { DiagramDocument } from '../core/diagram'
import type { ComponentId, NodeId } from '../core/ids'
import { deriveBddDiagram } from './bddFunction'

/**
 * Reduktion eines gezeichneten BDD zum ROBDD (#101).
 *
 * Gezählt wird mit den beiden klassischen Regeln, angewandt von unten nach oben auf die
 * Zeichnung: Ein Knoten, dessen beide Ausgänge (nach der Reduktion darunter) zum selben
 * Nachfolger führen, ist überflüssig und wird entfernt. Ein Knoten mit derselben Komponente
 * und denselben Nachfolgern wie ein schon gesehener wird mit diesem zusammengelegt.
 *
 * Das Ergebnis selbst ist das ROBDD aus `buildBddFromBddDiagram`, dieselbe Form, mit der auch
 * gerechnet wird. Variablenreihenfolge (Heuristik, kann später verbessert werden): die
 * gezeichnete Reihenfolge, topologisch sortiert; bei Widersprüchen zwischen Pfaden entscheidet,
 * welche Komponente von der Wurzel aus zuerst erreicht wird (`drawnOrder`). Ist die Zeichnung
 * nicht auf allen Pfaden gleich geordnet, wird sie dabei umgeordnet (`reordered`).
 */
export type BddReduction =
  | { readonly kind: 'reduced'; readonly diagram: DiagramDocument; readonly merged: number; readonly removed: number; readonly before: number; readonly after: number; readonly reordered?: readonly ComponentId[] }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'error'; readonly message: string }

export function reduceBddDiagram(diagram: DiagramDocument, registry: Readonly<Record<string, ComponentDefinition>>): BddReduction {
  let bdd
  try {
    bdd = buildBddFromBddDiagram(diagram, registry)
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : String(error) }
  }

  const branch = new Map<string, NodeId>()
  for (const edge of diagram.edges) branch.set(`${edge.from}:${edge.fromPort}`, edge.to)
  const hasParent = new Set(diagram.edges.map(edge => edge.to))
  const root = Object.values(diagram.nodes).find(node => node.kind === BDD_NODE && !hasParent.has(node.id))!.id

  // Klassische Reduktion von unten nach oben, nur zum Zählen (die Zeichnung ist kreisfrei).
  // Jeder reduzierte Knoten bekommt eine kurze Nummer (0 und 1 für die Endknoten); interniert
  // wird nur das Tripel aus Komponente und den Nummern der Nachfolger. Ganze Teilgraphen im
  // Schlüssel wüchsen bei geteilten Knoten exponentiell (Codex-Review PR #132).
  const canonical = new Map<NodeId, number>()
  const unique = new Map<string, number>()
  const terminals = new Set<number>()
  let merged = 0, removed = 0, before = 0
  const reduce = (id: NodeId): number => {
    const known = canonical.get(id)
    if (known !== undefined) return known
    const node = diagram.nodes[id]!
    let result: number
    if (isBddTerminal(node.kind)) {
      result = node.kind === BDD_ONE ? 1 : 0
      if (terminals.has(result)) merged++
      terminals.add(result)
    } else {
      before++
      const low = reduce(branch.get(`${id}:low`)!), high = reduce(branch.get(`${id}:high`)!)
      if (low === high) {
        removed++
        result = low
      } else {
        const key = `${node.componentRef}|${low}|${high}`
        const existing = unique.get(key)
        if (existing !== undefined) {
          merged++
          result = existing
        } else {
          result = unique.size + 2
          unique.set(key, result)
        }
      }
    }
    canonical.set(id, result)
    return result
  }
  reduce(root)

  // Geordnet gezeichnet heißt: Jede Verbindung zwischen zwei Knoten führt in der Reihenfolge nach unten.
  const rank = new Map(bdd.variableOrder.map((component, i) => [component, i]))
  const reordered = [...canonical.keys()].some(id => {
    const node = diagram.nodes[id]!
    if (node.kind !== BDD_NODE) return false
    return (['low', 'high'] as const).some(port => {
      const next = diagram.nodes[branch.get(`${id}:${port}`)!]!
      return next.kind === BDD_NODE && rank.get(next.componentRef!)! <= rank.get(node.componentRef!)!
    })
  })
  const extraTerminals = Object.values(diagram.nodes).some(node => isBddTerminal(node.kind) && !canonical.has(node.id))
  const after = bdd.nodes.filter(node => node.kind === 'decision').length
  if (!reordered && merged === 0 && removed === 0 && !extraTerminals) return { kind: 'unchanged' }

  // Konstante Funktion: Übrig bliebe nur ein Endknoten, den Berechnung und Ableitung nicht als
  // BDD annehmen. Deshalb vorher mit Erklärung abweisen (Codex-Review PR #132), wie `leaveBdd`.
  if (bdd.root < 2) {
    return {
      kind: 'error',
      message: `Das BDD hängt von keiner Komponente ab: Das System ${bdd.root === 1 ? 'fällt immer aus' : 'fällt nie aus'}. ` +
        `Reduziert bliebe nur der Endknoten ${bdd.root}, deshalb bleibt die Zeichnung unverändert.`,
    }
  }
  const reducedDiagram = deriveBddDiagram(bdd, 'bdd', diagram)
  return {
    kind: 'reduced',
    diagram: { ...reducedDiagram, provenance: diagram.provenance },
    merged, removed, before, after,
    ...(reordered ? { reordered: bdd.variableOrder.filter(component => bdd.nodes.some(node => node.kind === 'decision' && node.component === component)) } : {}),
  }
}

/**
 * Kurze Meldung nach dem Reduzieren (#134), z. B. „6 → 3 Knoten: 2 zusammengelegt, 1 entfernt.“
 * Nur Teile, die vorkamen. Beim Umordnen erklären die beiden Regeln auf der Zeichnung die neue
 * Größe nicht allein; dann folgt die neue Reihenfolge.
 */
export function reductionSummary(result: Extract<BddReduction, { kind: 'reduced' }>, name: (component: ComponentId) => string): string {
  const parts = [
    ...(result.merged ? [`${result.merged} zusammengelegt`] : []),
    ...(result.removed ? [`${result.removed} entfernt`] : []),
  ]
  let text = `${result.before} → ${result.after} Knoten${parts.length ? ': ' + parts.join(', ') : ''}.`
  if (result.reordered) text += ` Neu geordnet: ${result.reordered.map(name).join(', ')}.`
  return text
}
