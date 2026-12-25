import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { addEdge, addNode, emptyDiagram, removeEdge, removeNode, setNodePosition, type DiagramDocument, type Point } from '../core/diagram'
import { newComponentId, newEdgeId, newNodeId, type ComponentId, type NodeId } from '../core/ids'
import { putProjectComponent, saveComponentAcrossTabs, setDiagram, type Project, type ProjectParameters } from '../core/project'
import { getComponent } from '../core/registry'
import {
  BDD_BRANCH_LABEL, BDD_NODE, BDD_ONE, BDD_ZERO, bddConnectError, BDD_TOO_LARGE_MESSAGE, bddMonotonicity, bddMonotonicityMessage, bddEdgeCurve, bddInput, bddOutput, bddSizeOf,
  isBddTerminal, type BddBranch,
} from '../core/bdd/editor'
import { appLogger } from '../debug/appLogger'
import { CANVAS_PADDING, canvasOrigin, canvasPoint, canvasSize, type CanvasItem } from '../fehlerbaum/geometry'
import { edgeBounds, edgePath } from '../shared/rbdGeometry'
import { ComponentParameters, ProjectParameterPanel } from '../fehlerbaum/ParameterPanels'
import '../fehlerbaum/FehlerbaumEditor.css'
import { ResultsPanel } from '../fehlerbaum/ResultsPanel'
import '../fehlerbaum/ResultsPanel.css'
import { track } from '../shared/pointerTracking'
import { reduceBddDiagram, reductionSummary } from '../sync/bddReduce'
import type { ComponentDefinition } from '../core/component'
import './Zuverlaessigkeitsdiagramm.css'
import './Bdd.css'

/**
 * BDD-Editor (#4): Knoten (Kreise, je eine Komponente) und die Endknoten 0 und 1 aus der
 * Palette ziehen und von oben nach unten verbinden. Aufbau, Palette, Verschieben, Verbinden,
 * Löschen und wachsende Fläche wie im Zuverlässigkeitsdiagramm (#56, #61, #68, #90); dessen
 * Kommentare erklären die einzelnen Entscheidungen. Berechnung (#99), Ableitung (#84, #100)
 * und Reduktion zum ROBDD (#101) stehen in eigenen Modulen.
 */
const tab = 'bdd'
const nodeName = 'Ereignis'
const terminalName: Record<string, string> = { [BDD_ZERO]: '0', [BDD_ONE]: '1' }
const paletteKinds = [BDD_NODE, BDD_ZERO, BDD_ONE]
const dragType = 'application/x-safety-bdd'
const branches: BddBranch[] = ['low', 'high']

type Pending = { nodeId: NodeId; stub: 'in' } | { nodeId: NodeId; stub: BddBranch }
type PendingAt = Pending & { pointer: Point }

function PaletteGlyph({ kind }: { kind: string }) {
  if (kind === BDD_NODE) {
    return <>
      <circle className="glyph" cx={22} cy={20} r={13} />
      <line className="bdd-palette-branch low" x1={13} y1={29} x2={7} y2={40} />
      <line className="bdd-palette-branch" x1={31} y1={29} x2={37} y2={40} />
    </>
  }
  return <>
    <rect className="glyph" x={8} y={12} width={28} height={20} rx={3} />
    <text className="bdd-palette-text" x={22} y={26} textAnchor="middle">{terminalName[kind]}</text>
  </>
}

export function BddTab({ project, onChange, onParametersSave }: {
  project: Project
  onChange: (project: Project) => void
  onParametersSave?: (parameters: ProjectParameters) => void
}) {
  const diagram = project.diagrams[tab] ?? emptyDiagram()
  const nodes = Object.values(diagram.nodes)
  const [pending, setPending] = useState<PendingAt>()
  const [message, setMessage] = useState('')
  const [selection, select] = useState<string>()
  /** Letzte Reduktion (#101): Rückgängig und Meldung, solange das BDD seitdem unverändert ist. */
  const [reduction, setReduction] = useState<{ before: DiagramDocument; after: DiagramDocument; summary: string }>()
  const scrollRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const cancelTracking = useRef<(() => void) | null>(null)
  const [viewport, setViewport] = useState({ w: 0, h: 0 })
  const [scrollbarSize, setScrollbarSize] = useState({ w: 0, h: 0 })
  useEffect(() => () => {
    cancelTracking.current?.()
    cancelTracking.current = null
  }, [])
  const position = (id: NodeId) => diagram.layout[id] ?? { x: 32, y: 32 }
  const name = (id: NodeId) => {
    const node = diagram.nodes[id]
    if (isBddTerminal(node.kind)) return terminalName[node.kind]!
    return node.label ?? (node.componentRef && project.components[node.componentRef]?.name) ?? node.kind
  }
  const present = (kind: string) => nodes.some(node => node.kind === kind)
  const selectedNode = selection ? diagram.nodes[selection as NodeId] : undefined
  const selectedComponent = selectedNode?.componentRef
    ? getComponent(project.components, selectedNode.componentRef)
    : undefined
  const edgeCurves = diagram.edges.flatMap(edge => {
    const target = diagram.nodes[edge.to]
    if (!diagram.nodes[edge.from] || !target) return []
    const branch: BddBranch = edge.fromPort === 'high' ? 'high' : 'low'
    const points = bddEdgeCurve(bddOutput(branch, position(edge.from)), bddInput(target.kind, position(edge.to)), diagram.routing === 'lanes')
    return [{ edge, branch, points }]
  })
  const items: CanvasItem[] = [
    ...nodes.map(node => ({ box: bddSizeOf(node.kind), position: position(node.id) })),
    ...edgeCurves.map(({ points }) => edgeBounds(points)),
  ]
  const origin = canvasOrigin(items)
  const originRef = useRef(origin)
  const dx = CANVAS_PADDING - origin.x
  const dy = CANVAS_PADDING - origin.y
  function save(next: DiagramDocument, base = project) {
    onChange(setDiagram(base, tab, { ...next, provenance: { origin: 'authored', stale: false } }))
  }
  function componentIdsOf(nodeIds: readonly NodeId[]): ComponentId[] {
    return [...new Set(nodeIds.flatMap(id => {
      const ref = diagram.nodes[id]?.componentRef
      return ref === undefined ? [] : [ref]
    }))]
  }
  function logBdd(action: string, nodeIds: readonly NodeId[], details?: Record<string, unknown>) {
    appLogger.logAction(action, {
      nodeIds: [...new Set(nodeIds)],
      componentIds: componentIdsOf(nodeIds),
      ...(details === undefined ? {} : { details }),
    })
  }
  /** #101: das gezeichnete BDD zum ROBDD reduzieren und neu anordnen. */
  function reduce() {
    const result = reduceBddDiagram(diagram, project.components)
    if (result.kind === 'error') {
      setMessage(`Reduzieren nicht möglich: ${result.message}`)
      return
    }
    if (result.kind === 'unchanged') {
      setMessage('Das BDD ist bereits reduziert.')
      return
    }
    const after: DiagramDocument = { ...result.diagram, provenance: { origin: 'authored', stale: false } }
    const summary = reductionSummary(result, component => project.components[component]?.name ?? component)
    onChange(setDiagram(project, tab, after))
    setReduction({ before: diagram, after, summary })
    select(undefined)
    setMessage('')
    appLogger.logAction('bdd-reduced', {
      nodeIds: [], componentIds: [],
      details: { merged: result.merged, removed: result.removed, before: result.before, after: result.after, reordered: result.reordered !== undefined },
    })
  }
  function undoReduce() {
    if (!reduction || project.diagrams[tab] !== reduction.after) return
    onChange(setDiagram(project, tab, reduction.before))
    setReduction(undefined)
    appLogger.logAction('bdd-reduction-undone', { nodeIds: [], componentIds: [] })
  }
  const reductionShown = reduction !== undefined && project.diagrams[tab] === reduction.after
  function saveComponent(component: ComponentDefinition) {
    onChange(saveComponentAcrossTabs(project, component))
  }
  /** Ein Knoten bekommt eine andere Komponente, etwa dieselbe wie ein anderer Knoten. */
  function assignComponent(nodeId: NodeId, componentRef: ComponentId) {
    const node = diagram.nodes[nodeId]
    if (!node || node.componentRef === componentRef) return
    save({ ...diagram, nodes: { ...diagram.nodes, [nodeId]: { ...node, componentRef } } })
    appLogger.logAction('bdd-component-assigned', { nodeIds: [nodeId], componentIds: [componentRef] })
  }
  function create(point: Point, kind: string = BDD_NODE) {
    if (isBddTerminal(kind)) {
      if (present(kind)) return
      const id = newNodeId()
      save(addNode(diagram, { id, kind }, point))
      select(id)
      appLogger.logAction('bdd-element-created', { nodeIds: [id], componentIds: [], details: { kind, position: point } })
      return
    }
    const componentRef = newComponentId()
    const id = newNodeId()
    const names = new Set(Object.values(project.components).map(component => component.name))
    let number = 1
    while (names.has(nodeName + ' ' + number)) number++
    const base = putProjectComponent(project, { id: componentRef, name: nodeName + ' ' + number, failureRate: 0 })
    save(addNode(diagram, { id, kind: BDD_NODE, componentRef }, point), base)
    select(id)
    appLogger.logAction('bdd-element-created', {
      nodeIds: [id], componentIds: [componentRef], details: { kind: BDD_NODE, position: point },
    })
  }
  function connect(from: NodeId, branch: BddBranch, to: NodeId) {
    const error = bddConnectError(diagram, from, branch, to)
    if (error) {
      setMessage(error)
      return
    }
    const edge = { id: newEdgeId(), from, to, fromPort: branch, toPort: 'top' }
    const next = addEdge(diagram, edge)
    // Kein NOT: eine Verbindung, die eine vollständige Wurzel nicht monoton macht, wird
    // abgelehnt (Codex-Review PR #98).
    const check = bddMonotonicity(next)
    if (check.kind === 'violation') {
      setMessage(bddMonotonicityMessage(project.components[check.component]?.name ?? check.component))
      return
    }
    // Zu groß zum Prüfen: weiterzeichnen ist möglich, verlassen erst nach einer Prüfung.
    if (check.kind === 'tooLarge') setMessage(BDD_TOO_LARGE_MESSAGE + ' Der Reiter lässt sich so nicht verlassen.')
    save(next)
    select(edge.id)
    if (check.kind === 'monotone') setMessage('')
    logBdd('bdd-connected', [from, to], { from, to, branch })
  }
  function toCanvas(clientX: number, clientY: number): Point {
    const rect = canvasRef.current!.getBoundingClientRect()
    return canvasPoint({ x: clientX, y: clientY }, { x: rect.left, y: rect.top }, originRef.current)
  }
  function startMove(event: ReactPointerEvent, nodeId: NodeId) {
    if (event.button !== 0) return
    select(nodeId)
    const startPosition = position(nodeId)
    const start = toCanvas(event.clientX, event.clientY)
    const positionAt = (clientX: number, clientY: number) => {
      const point = toCanvas(clientX, clientY)
      return { x: startPosition.x + point.x - start.x, y: startPosition.y + point.y - start.y }
    }
    let lastPosition = startPosition
    function finish() {
      if (lastPosition.x !== startPosition.x || lastPosition.y !== startPosition.y) {
        logBdd('bdd-element-moved', [nodeId], { position: lastPosition })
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
    cancelTracking.current = () => { stop(); cancelTracking.current = null; finish() }
  }
  function startConnect(event: ReactPointerEvent, start: Pending) {
    if (event.button !== 0) return
    event.stopPropagation()
    select(undefined)
    setPending({ ...start, pointer: toCanvas(event.clientX, event.clientY) })
    cancelTracking.current?.()
    cancelTracking.current = track(
      (move) => setPending({ ...start, pointer: toCanvas(move.clientX, move.clientY) }),
      (end) => {
        cancelTracking.current = null
        setPending(undefined)
        const target = document.elementFromPoint(end.clientX, end.clientY)?.closest<HTMLElement>('[data-stub]')
        if (!target) return
        const targetStub = target.dataset.stub as Pending['stub']
        const targetId = target.dataset.nodeId as NodeId
        if ((targetStub === 'in') === (start.stub === 'in')) {
          if (targetId !== start.nodeId) setMessage('Ein Ausgang kann nur mit einem Eingang verbunden werden.')
          return
        }
        if (start.stub === 'in') connect(targetId, targetStub as BddBranch, start.nodeId)
        else connect(start.nodeId, start.stub, targetId)
      },
      () => { cancelTracking.current = null; setPending(undefined) },
    )
  }
  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    const kind = event.dataTransfer.getData(dragType)
    if (!paletteKinds.includes(kind)) return
    const point = toCanvas(event.clientX, event.clientY)
    const size = bddSizeOf(kind)
    create({ x: point.x - size.w / 2, y: point.y - size.h / 2 }, kind)
  }
  function erase() {
    if (!selection) return
    cancelTracking.current?.()
    cancelTracking.current = null
    const node = diagram.nodes[selection]
    const edge = diagram.edges.find(item => item.id === selection)
    if (node) {
      const severed = diagram.edges.filter(e => e.from === node.id || e.to === node.id).flatMap(e => [e.from, e.to])
      save(removeNode(diagram, node.id))
      logBdd('bdd-element-deleted', [node.id, ...severed])
    } else if (edge) {
      save(removeEdge(diagram, edge.id))
      logBdd('bdd-disconnected', [edge.from, edge.to], { from: edge.from, to: edge.to })
    }
    select(undefined)
    setMessage('')
  }
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(''), 4000)
    return () => window.clearTimeout(timer)
  }, [message])
  const eraseRef = useRef(erase)
  useEffect(() => { eraseRef.current = erase })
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
  useLayoutEffect(() => {
    const scroll = scrollRef.current
    if (!scroll) return
    const measure = () => {
      const rect = scroll.getBoundingClientRect()
      const next = { w: Math.floor(rect.width) - 2, h: Math.floor(rect.height) - 2 }
      setViewport((previous) => previous.w === next.w && previous.h === next.h ? previous : next)
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(scroll, { box: 'border-box' })
    window.addEventListener('resize', measure)
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure) }
  }, [])
  useLayoutEffect(() => {
    const scroll = scrollRef.current
    if (scroll) {
      scroll.scrollLeft += originRef.current.x - origin.x
      scroll.scrollTop += originRef.current.y - origin.y
    }
    originRef.current = { x: origin.x, y: origin.y }
  }, [origin.x, origin.y])
  const surfaceSize = canvasSize(items, viewport, undefined, undefined, origin, scrollbarSize)
  useLayoutEffect(() => {
    const scroll = scrollRef.current
    if (!scroll) return
    const w = Math.max(scrollbarSize.w, viewport.w - scroll.clientWidth)
    const h = Math.max(scrollbarSize.h, viewport.h - scroll.clientHeight)
    if (w !== scrollbarSize.w || h !== scrollbarSize.h) setScrollbarSize({ w, h })
  }, [surfaceSize.w, surfaceSize.h, viewport.w, viewport.h, scrollbarSize])
  /**
   * Doppelklick in der Palette: im sichtbaren Ausschnitt einfügen. Endknoten unter allem
   * Vorhandenen (0 links, 1 rechts), Knoten nebeneinander in Reihen.
   */
  function insertFromPalette(kind: string) {
    const scroll = scrollRef.current
    const base = scroll ? { x: scroll.scrollLeft + origin.x, y: scroll.scrollTop + origin.y } : { x: 0, y: 0 }
    if (isBddTerminal(kind)) {
      const bottom = nodes.length ? Math.max(...nodes.map(node => position(node.id).y + bddSizeOf(node.kind).h)) : base.y
      return create({ x: base.x + 32 + (kind === BDD_ZERO ? 0 : 160), y: bottom + 80 }, kind)
    }
    // Erster freier Platz im Raster, nicht die Anzahl der Knoten: nach dem Löschen läge
    // ein neuer Knoten sonst genau auf einem vorhandenen (Codex-Review PR #98).
    const occupied = (x: number, y: number) => nodes.some(node => {
      const at = position(node.id), size = bddSizeOf(node.kind)
      return at.x < x + 64 + 16 && at.x + size.w + 16 > x && at.y < y + 64 + 16 && at.y + size.h + 16 > y
    })
    for (let slot = 0; ; slot++) {
      const x = base.x + 32 + slot % 4 * 120, y = base.y + 32 + Math.floor(slot / 4) * 120
      if (!occupied(x, y)) return create({ x, y })
    }
  }
  const paletteItems = [
    { kind: BDD_NODE, label: 'Knoten' },
    { kind: BDD_ZERO, label: '0 (funktioniert)' },
    { kind: BDD_ONE, label: '1 (ausgefallen)' },
  ]
  const components = Object.values(project.components).sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return (
    <section className="rbd bdd">
      <h2 className="visually-hidden">Binary Decision Diagram</h2>
      <div className="rbd-workspace">
        <div className="rbd-canvas-column">
          <div className="rbd-canvas-frame">
            <div ref={scrollRef} className="rbd-scroll">
              <div ref={canvasRef} className="rbd-canvas" aria-label="Diagrammfläche"
                style={{ width: surfaceSize.w, height: surfaceSize.h }}
                onDragOver={event => event.preventDefault()} onDrop={drop}>
                <svg className="rbd-lines" aria-label="Transitionen">
                  {edgeCurves.map(({ edge, branch, points }) => {
                    const path = edgePath(points, dx, dy)
                    return <g key={edge.id} role="button" tabIndex={0}
                      aria-label={`${name(edge.from)} ${BDD_BRANCH_LABEL[branch]} nach ${name(edge.to)}`}
                      aria-pressed={selection === edge.id} onClick={() => select(edge.id)}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(edge.id) } }}>
                      <path d={path} className="rbd-hit" /><path d={path} className={'rbd-line bdd-' + branch} />
                    </g>
                  })}
                  {pending && (() => {
                    const node = diagram.nodes[pending.nodeId]
                    if (!node) return null
                    const anchor = pending.stub === 'in'
                      ? bddInput(node.kind, position(node.id))
                      : bddOutput(pending.stub, position(node.id))
                    const [from, to] = pending.stub === 'in' ? [pending.pointer, anchor] : [anchor, pending.pointer]
                    return <path className="rbd-line pending" d={edgePath(bddEdgeCurve(from, to, diagram.routing === 'lanes'), dx, dy)} />
                  })()}
                </svg>
                {nodes.map(node => {
                  const { x, y } = position(node.id)
                  const size = bddSizeOf(node.kind)
                  const terminal = isBddTerminal(node.kind)
                  const candidate = pending !== undefined && pending.nodeId !== node.id
                  const port = (stub: Pending['stub'], at: Point, label: string, wanted: boolean) =>
                    <button key={stub} className={'rbd-port bdd-port' + (candidate && wanted ? ' candidate' : '')}
                      style={{ left: at.x - x, top: at.y - y }}
                      aria-label={`${label} ${name(node.id)}`} data-stub={stub} data-node-id={node.id}
                      aria-pressed={pending?.nodeId === node.id && pending.stub === stub}
                      onPointerDown={event => startConnect(event, { nodeId: node.id, stub } as Pending)} />
                  return <div key={node.id} className={'rbd-node ' + (terminal ? 'bdd-terminal' : 'bdd-node')}
                    style={{ left: x + dx, top: y + dy, width: size.w, height: size.h }}>
                    <button className="rbd-block" aria-pressed={selection === node.id}
                      title={terminal ? undefined : name(node.id)}
                      onClick={() => select(node.id)} onPointerDown={event => startMove(event, node.id)}>
                      {name(node.id)}
                    </button>
                    {port('in', bddInput(node.kind, { x, y }), 'Eingang', pending !== undefined && pending.stub !== 'in')}
                    {!terminal && branches.map(branch =>
                      port(branch, bddOutput(branch, { x, y }), `Ausgang ${BDD_BRANCH_LABEL[branch]}`, pending?.stub === 'in'))}
                  </div>
                })}
              </div>
            </div>
            {nodes.length === 0 && <p className="ft-empty">Knoten und Endknoten aus der Seitenleiste in dieses Feld ziehen.</p>}
            {message && <div className="ft-notice" role="status">{message}</div>}
          </div>
          {/* #99: derselbe Ergebnisbereich wie in Fehlerbaum und Zuverlässigkeitsdiagramm. */}
          <ResultsPanel project={project} tab={tab} />
        </div>
        <div className="ft-side-column">
          <aside className="ft-sidebar" aria-label="BDD-Palette">
            <h3>Elemente</h3>
            {paletteItems.map(({ kind, label }) => {
              const unavailable = isBddTerminal(kind) && present(kind)
              return (
                <div key={kind} className={unavailable ? 'ft-sidebar-item unavailable' : 'ft-sidebar-item'}
                  draggable={!unavailable} aria-disabled={unavailable || undefined}
                  title={unavailable
                    ? `Den Endknoten ${terminalName[kind]} gibt es höchstens einmal, er ist schon auf der Fläche.`
                    : 'In das Feld ziehen oder doppelklicken'}
                  onDragStart={(event) => {
                    event.dataTransfer.setData(dragType, kind)
                    event.dataTransfer.effectAllowed = 'copy'
                  }}
                  onDoubleClick={() => { if (!unavailable) insertFromPalette(kind) }}>
                  <svg viewBox="0 0 44 44" width={44} height={44}><PaletteGlyph kind={kind} /></svg>
                  <span>{label}</span>
                </div>
              )
            })}
          </aside>
          {selectedNode && selectedNode.kind === BDD_NODE && (
            <section className="ft-parameters" aria-label="Knoten">
              <h3>Knoten</h3>
              <label className="bdd-component-select">
                <span>Komponente</span>
                <select value={selectedNode.componentRef ?? ''} title="Dieselbe Komponente kann an mehreren Knoten stehen."
                  onChange={event => assignComponent(selectedNode.id, event.target.value as ComponentId)}>
                  {components.map(component => <option key={component.id} value={component.id}>{component.name}</option>)}
                </select>
              </label>
            </section>
          )}
          {selectedComponent && selectedNode && (
            <ComponentParameters key={selectedNode.id + selectedComponent.id} component={selectedComponent}
              occurrenceLabel={name(selectedNode.id)} onSave={saveComponent} />
          )}
          {onParametersSave && (
            <ProjectParameterPanel parameters={project.parameters} onSave={onParametersSave} />
          )}
          {/* #134: Reihenfolge wie RBD und Fehlerbaum, die BDD-eigene Reduktion zuletzt. */}
          <section className="ft-parameters bdd-reduce" aria-label="Reduktion">
            <h3>Reduktion</h3>
            {/* #134: Erklärung als Tooltip statt Dauertext, wie #51. */}
            <button type="button" disabled={!nodes.some(node => node.kind === BDD_NODE)} onClick={reduce}
              title="Gleiche Teilbäume zusammenlegen und Knoten entfernen, deren beide Ausgänge zum selben Nachfolger führen (ROBDD).">Reduzieren</button>
            {reductionShown && <>
              <p role="status">{reduction.summary}</p>
              <button type="button" onClick={undoReduce}>Rückgängig</button>
            </>}
          </section>
        </div>
      </div>
    </section>
  )
}
