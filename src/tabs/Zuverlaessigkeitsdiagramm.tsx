import { useEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { addEdge, addNode, emptyDiagram, removeEdge, removeNode, setNodePosition, type DiagramDocument, type Point } from '../core/diagram'
import { newComponentId, newEdgeId, newNodeId, type ComponentId, type NodeId } from '../core/ids'
import { putProjectComponent, saveComponentAcrossTabs, setDiagram, type Project, type ProjectParameters } from '../core/project'
import { getComponent } from '../core/registry'
import { findCycle } from '../core/validation'
import { appLogger } from '../debug/appLogger'
import { ComponentParameters, ProjectParameterPanel } from '../fehlerbaum/ParameterPanels'
import '../fehlerbaum/FehlerbaumEditor.css'
import { ResultsPanel } from '../fehlerbaum/ResultsPanel'
import '../fehlerbaum/ResultsPanel.css'
import { track } from '../shared/pointerTracking'
import type { ComponentDefinition } from '../core/component'
import './Zuverlaessigkeitsdiagramm.css'

const tab = 'zuverlaessigkeitsdiagramm'
// Ein einziger, generischer Blocktyp (#60): Serie/Parallel ist keine Eigenschaft eines
// einzelnen Blocks, sondern ergibt sich aus der Verschaltung mehrerer Blöcke (hinterein-
// ander = Serie, mehrere Pfade zwischen denselben zwei Punkten = parallel). Ältere
// Projektdateien mit den vormaligen Kinds SEQBLOCK/PARBLOCK bleiben trotzdem importierbar:
// `name()` zeigt für sie weiterhin den gespeicherten Komponentennamen (z. B. "Serienblock
// 1"), unabhängig vom Blocktyp -- nur die Palette bietet jetzt nur noch einen Typ an.
const blockKind = 'BLOCK'
const blockName = 'Block'
const width = 144
const height = 52
const blockType = 'application/x-safety-block'

type StubKind = 'in' | 'out'

interface Pending {
  nodeId: NodeId
  stub: StubKind
  pointer: Point
}

export function ZuverlaessigkeitsdiagrammTab({ project, onChange, onParametersSave }: {
  project: Project
  onChange: (project: Project) => void
  onParametersSave?: (parameters: ProjectParameters) => void
}) {
  const diagram = project.diagrams[tab] ?? emptyDiagram()
  const nodes = Object.values(diagram.nodes)
  const [pending, setPending] = useState<Pending>()
  const [message, setMessage] = useState('')
  const [selection, select] = useState<string>()
  const canvasRef = useRef<HTMLDivElement>(null)
  const cancelTracking = useRef<(() => void) | null>(null)
  // Ohne das würden die fenster-weiten Listener aus track() den Reiterwechsel/Unmount
  // überleben; der nächste pointermove riefe dann toCanvas() auf, obwohl canvasRef.current
  // schon null ist (Codex-Review PR #63, im echten Chromium reproduziert).
  useEffect(() => () => {
    cancelTracking.current?.()
    cancelTracking.current = null
  }, [])
  const position = (id: NodeId) => diagram.layout[id] ?? { x: 32, y: 32 }
  const name = (id: NodeId) => {
    const node = diagram.nodes[id]
    return node.label ?? (node.componentRef && project.components[node.componentRef]?.name) ?? node.kind
  }
  const selectedNode = selection ? diagram.nodes[selection as NodeId] : undefined
  const selectedComponent = selectedNode?.componentRef
    ? getComponent(project.components, selectedNode.componentRef)
    : undefined
  function save(next: DiagramDocument, base = project) {
    onChange(setDiagram(base, tab, { ...next, provenance: { origin: 'authored', stale: false } }))
  }
  /**
   * Fachliche Protokollierung analog zu #16/#30 im Fehlerbaum (`editorAction`/
   * `logContext` in `FehlerbaumEditor.tsx`): nicht jede Zeigerbewegung, sondern nur
   * abgeschlossene Aktionen, mit Komponentenidentität statt nur der Knoten-ID. Löst
   * Komponentenbezüge über das aktuelle (Vor-Mutation-)Diagramm auf -- für `create()`
   * (neue Komponente, noch nicht im Diagramm) wird die Identität direkt übergeben,
   * ohne diesen Helfer (#54).
   */
  function componentIdsOf(nodeIds: readonly NodeId[]): ComponentId[] {
    return [...new Set(nodeIds.flatMap(id => {
      const ref = diagram.nodes[id]?.componentRef
      return ref === undefined ? [] : [ref]
    }))]
  }
  function logRbd(action: string, nodeIds: readonly NodeId[], details?: Record<string, unknown>) {
    appLogger.logAction(action, {
      nodeIds: [...new Set(nodeIds)],
      componentIds: componentIdsOf(nodeIds),
      ...(details === undefined ? {} : { details }),
    })
  }
  /**
   * Übernimmt Namens-/Raten-Änderungen in die projektweite Registry (#55). Blöcke setzen
   * nie ein eigenes `node.label`, daher zeigt `name()` hier nach einer Umbenennung
   * automatisch den neuen Komponentennamen. Eine Fehlerbaum-Komponente mit derselben
   * Identität kann aber eine eigene, persistierte Standardbeschriftung haben -- die muss
   * auch bei einer Umbenennung aus diesem Reiter mitgezogen werden, sonst bleibt sie
   * veraltet stehen (Codex-Review PR #65). `saveComponentAcrossTabs()` übernimmt das.
   */
  function saveComponent(component: ComponentDefinition) {
    onChange(saveComponentAcrossTabs(project, component))
  }
  function create(point: Point) {
    const componentRef = newComponentId()
    const id = newNodeId()
    const names = new Set(Object.values(project.components).map(component => component.name))
    let number = 1
    while (names.has(blockName + ' ' + number)) number++
    const base = putProjectComponent(project, { id: componentRef, name: blockName + ' ' + number, failureRate: 0 })
    save(addNode(diagram, { id, kind: blockKind, componentRef }, point), base)
    select(id)
    appLogger.logAction('rbd-block-created', {
      nodeIds: [id], componentIds: [componentRef], details: { kind: blockKind, position: point },
    })
  }
  /** Reine Verbindungslogik, ohne UI-Zustand -- Gegenstück zu `tree.connect()` im Fehlerbaum. */
  function connect(from: NodeId, to: NodeId) {
    if (!diagram.nodes[from]) return
    if (diagram.edges.some(edge => edge.from === from && edge.to === to)) {
      setMessage('Diese Verbindung besteht bereits.')
      return
    }
    const edge = { id: newEdgeId(), from, to, fromPort: 'right', toPort: 'left' }
    const next = addEdge(diagram, edge)
    if (findCycle(next)) {
      setMessage('Diese Verbindung würde einen Kreis erzeugen.')
      return
    }
    save(next)
    select(edge.id)
    setMessage('')
    logRbd('rbd-connected', [from, to], { from, to })
  }
  function toCanvas(clientX: number, clientY: number): Point {
    const rect = canvasRef.current!.getBoundingClientRect()
    return { x: clientX - rect.left, y: clientY - rect.top }
  }
  /**
   * Verschieben eines bestehenden Blocks per durchgehendem Ziehen, genau wie im
   * Fehlerbaum (`startMove` in `FehlerbaumEditor.tsx`) -- nicht mehr per nativem
   * HTML5-Drag-and-Drop, das beim Loslassen die Blockmitte unter den Zeiger setzte und
   * damit unabhängig vom ursprünglichen Greifpunkt einen Sprung verursachte (#68). Der
   * Versatz zwischen Zeiger und Block bleibt erhalten: jede Bewegung wird relativ zur
   * Zeiger-/Blockposition bei Zugbeginn berechnet, nicht relativ zur Blockmitte.
   */
  function startMove(event: ReactPointerEvent, nodeId: NodeId) {
    if (event.button !== 0) return
    select(nodeId)
    const startPosition = position(nodeId)
    const start = toCanvas(event.clientX, event.clientY)
    const positionAt = (clientX: number, clientY: number) => {
      const point = toCanvas(clientX, clientY)
      return { x: Math.max(0, startPosition.x + point.x - start.x), y: Math.max(0, startPosition.y + point.y - start.y) }
    }
    // Die zuletzt tatsächlich gespeicherte Position merken und genau die protokollieren
    // (Codex-Review PR #80) -- nicht beim Loslassen anhand der dortigen Zeigerposition neu
    // berechnen: ein Scroll der Zeichenfläche ohne weitere Zeigerbewegung verändert sonst
    // nur das, was `positionAt()` beim Loslassen liefert, nicht die tatsächlich im Modell
    // gespeicherte Position (die seit der letzten echten Bewegung unverändert ist) -- Log
    // und Projektstand liefen dadurch auseinander.
    let lastPosition = startPosition
    // Protokolliert das Ergebnis, nicht jede Zeigerbewegung (#54) -- unabhängig davon, ob
    // regulär losgelassen, per `pointercancel` abgebrochen oder von außen gestoppt wird
    // (Reiterwechsel/Unmount, oder `erase()` vor dem Löschen): `save()` oben hat die neue
    // Position in jedem dieser Fälle schon dauerhaft im Modell hinterlegt, das Protokoll
    // muss also auch in jedem Fall damit übereinstimmen (Codex-Review PR #80).
    function finish() {
      if (lastPosition.x !== startPosition.x || lastPosition.y !== startPosition.y) {
        logRbd('rbd-block-moved', [nodeId], { position: lastPosition })
      }
    }
    cancelTracking.current?.()
    const stop = track(
      (move) => {
        lastPosition = positionAt(move.clientX, move.clientY)
        save(setNodePosition(diagram, nodeId, lastPosition))
      },
      () => { cancelTracking.current = null; finish() },
      () => { cancelTracking.current = null; finish() },
    )
    // `track()`s zurückgegebene Stop-Funktion ruft bei einem direkten, externen Aufruf
    // bewusst weder `onEnd` noch `onCancel` auf (geteilter Vertrag mit dem Fehlerbaum übers
    // Verbinden, #61) -- dieser Wrapper schließt genau diese Lücke für das Verschieben, statt
    // den gemeinsamen `track()`-Vertrag selbst zu ändern.
    cancelTracking.current = () => { stop(); cancelTracking.current = null; finish() }
  }
  /**
   * Verbinden per durchgehendem Ziehen, genau wie im Fehlerbaum (`startConnection` in
   * `FehlerbaumEditor.tsx`): Zeiger auf einem Anschluss drücken, bei gedrückter Taste zum
   * Zielanschluss bewegen (mit sichtbarer Vorschaulinie), beim Loslassen über dem
   * Zielanschluss verbinden -- nicht mehr per Klick-Sequenz oder nativem HTML5-Drag (#61).
   */
  function startConnect(event: ReactPointerEvent, nodeId: NodeId, stub: StubKind) {
    if (event.button !== 0) return
    event.stopPropagation()
    select(undefined)
    setPending({ nodeId, stub, pointer: toCanvas(event.clientX, event.clientY) })
    cancelTracking.current?.()
    cancelTracking.current = track(
      (move) => setPending({ nodeId, stub, pointer: toCanvas(move.clientX, move.clientY) }),
      (end) => {
        cancelTracking.current = null
        setPending(undefined)
        const target = document
          .elementFromPoint(end.clientX, end.clientY)
          ?.closest<HTMLElement>('[data-stub]')
        if (!target) return
        const targetStub = target.dataset.stub as StubKind
        const targetId = target.dataset.nodeId as NodeId
        if (targetStub === stub) {
          if (targetId !== nodeId) setMessage('Ein Ausgang kann nur mit einem Eingang verbunden werden.')
          return
        }
        const [from, to] = stub === 'out' ? [nodeId, targetId] : [targetId, nodeId]
        connect(from, to)
      },
      () => { cancelTracking.current = null; setPending(undefined) },
    )
  }
  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    if (event.dataTransfer.getData(blockType) !== blockKind) return
    const rect = event.currentTarget.getBoundingClientRect()
    create({
      x: Math.max(12, event.clientX - rect.left - width / 2),
      y: Math.max(8, event.clientY - rect.top - height / 2),
    })
  }
  function erase() {
    if (!selection) return
    // Ein noch laufender Zug (startMove/startConnect) schreibt bei der nächsten
    // Zeigerbewegung den beim Zugbeginn eingefangenen Diagrammstand zurück -- ohne
    // Abbruch hier würde das den gerade gelöschten Block (samt Kanten) wiederherstellen,
    // sobald Entf während eines laufenden Zugs gedrückt wird (Codex-Review PR #76, im
    // echten Chromium reproduziert).
    cancelTracking.current?.()
    cancelTracking.current = null
    const node = diagram.nodes[selection]
    const edge = diagram.edges.find(item => item.id === selection)
    if (node) {
      // Wie im Fehlerbaum (`fault-tree-element-deleted`): auch die jeweils andere Seite
      // jeder mitgelöschten Verbindung protokollieren, nicht nur den Block selbst --
      // sonst fehlt einem aus dem Log rekonstruierten Regressionstest, was gerade
      // getrennt wurde. Keine `details`: die Identitäten sagen schon alles.
      const severed = diagram.edges.filter(e => e.from === node.id || e.to === node.id).flatMap(e => [e.from, e.to])
      save(removeNode(diagram, node.id))
      logRbd('rbd-block-deleted', [node.id, ...severed])
    } else if (edge) {
      save(removeEdge(diagram, edge.id))
      logRbd('rbd-disconnected', [edge.from, edge.to], { from: edge.from, to: edge.to })
    }
    select(undefined)
    setMessage('')
  }
  // "Neuester Stand per Ref" statt `erase` als Effekt-Abhängigkeit: `erase` ist wie jede
  // andere Funktion in dieser Komponente nicht gesondert memoisiert (ebenso wenig wie
  // `save`, `create`, `connect`, ...), würde also bei jedem Render neu abonniert. Der Ref
  // hält stattdessen die jeweils aktuelle Fassung, und der Effekt selbst läuft nur einmal.
  const eraseRef = useRef(erase)
  useEffect(() => { eraseRef.current = erase })
  /**
   * Entf/Rücktaste löscht die Auswahl, genau wie im Fehlerbaum (dort als `onKeyDown` in
   * `FehlerbaumEditor.tsx`): kein Zugriff, solange der Fokus in einem Eingabefeld liegt,
   * damit normale Textbearbeitung unberührt bleibt. Der `window`-Listener verschwindet
   * beim Reiterwechsel automatisch mit dem Unmount dieses Tabs (#67).
   */
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.target instanceof HTMLElement && (
        event.target.closest('input, textarea, select') || event.target.isContentEditable
      )) return
      if (event.key === 'Delete' || event.key === 'Backspace') eraseRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
  return (
    <section className="rbd">
      <h2>Zuverlässigkeitsdiagramm</h2>
      <div className="rbd-workspace">
        <div className="rbd-canvas-column">
          <div className="rbd-scroll">
            <div ref={canvasRef} className="rbd-canvas" aria-label="Diagrammfläche"
              style={{ minWidth: Math.max(320, ...nodes.map(n => position(n.id).x + width + 32)),
                minHeight: Math.max(420, ...nodes.map(n => position(n.id).y + height + 32)) }}
              onDragOver={event => event.preventDefault()} onDrop={drop}>
              <svg className="rbd-lines" aria-label="Transitionen">
                {diagram.edges.map(edge => {
                  if (!diagram.nodes[edge.from] || !diagram.nodes[edge.to]) return null
                  const a = position(edge.from), b = position(edge.to)
                  const x = a.x + width, y = a.y + height / 2, endY = b.y + height / 2
                  const bend = Math.max(28, Math.abs(b.x - x) / 2)
                  const path = `M ${x} ${y} C ${x + bend} ${y}, ${b.x - bend} ${endY}, ${b.x} ${endY}`
                  return <g key={edge.id} role="button" tabIndex={0} aria-label={`${name(edge.from)} nach ${name(edge.to)}`}
                    aria-pressed={selection === edge.id} onClick={() => select(edge.id)}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(edge.id) } }}>
                    <path d={path} className="rbd-hit" /><path d={path} className="rbd-line" />
                  </g>
                })}
                {pending && (() => {
                  const a = position(pending.nodeId)
                  const anchor = pending.stub === 'out'
                    ? { x: a.x + width, y: a.y + height / 2 }
                    : { x: a.x, y: a.y + height / 2 }
                  const from = pending.stub === 'out' ? anchor : pending.pointer
                  const to = pending.stub === 'out' ? pending.pointer : anchor
                  const bend = Math.max(28, Math.abs(to.x - from.x) / 2)
                  const path = `M ${from.x} ${from.y} C ${from.x + bend} ${from.y}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`
                  return <path className="rbd-line pending" d={path} />
                })()}
              </svg>
              {nodes.map(node => {
                const { x, y } = position(node.id)
                const candidate = pending !== undefined && pending.nodeId !== node.id
                return <div key={node.id} className="rbd-node" style={{ left: x, top: y, width, height }}>
                  <button className={'rbd-port input' + (candidate && pending?.stub === 'out' ? ' candidate' : '')}
                    aria-label={`Eingang ${name(node.id)}`} data-stub="in" data-node-id={node.id}
                    onPointerDown={event => startConnect(event, node.id, 'in')} />
                  <button className="rbd-block" aria-pressed={selection === node.id}
                    onClick={() => select(node.id)} onPointerDown={event => startMove(event, node.id)}>
                    {name(node.id)}
                  </button>
                  <button className={'rbd-port output' + (candidate && pending?.stub === 'in' ? ' candidate' : '')}
                    aria-label={`Ausgang ${name(node.id)}`} data-stub="out" data-node-id={node.id}
                    aria-pressed={pending?.nodeId === node.id && pending.stub === 'out'}
                    onPointerDown={event => startConnect(event, node.id, 'out')} />
                </div>
              })}
            </div>
          </div>
          <ResultsPanel project={project} tab={tab} />
        </div>
        <aside aria-label="Blockpalette">
          <h3>Blöcke</h3>
          <button draggable onDragStart={e => e.dataTransfer.setData(blockType, blockKind)}
            onClick={() => create({ x: 32 + nodes.length % 3 * 190, y: 32 + Math.floor(nodes.length / 3) * 90 })}>
            {blockName}
          </button>
          <p>Block auf die Fläche ziehen. Zum Verbinden vom rechten Anschluss zum linken Anschluss des Zielblocks ziehen. Mit Entf löschen.</p>
          <p role="status">{message}</p>
          {selectedComponent && selectedNode && (
            <ComponentParameters key={selectedNode.id} component={selectedComponent}
              occurrenceLabel={name(selectedNode.id)} onSave={saveComponent} />
          )}
          {onParametersSave && (
            <ProjectParameterPanel parameters={project.parameters} onSave={onParametersSave} />
          )}
        </aside>
      </div>
    </section>
  )
}
