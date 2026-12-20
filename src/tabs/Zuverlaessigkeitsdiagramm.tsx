import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { addEdge, addNode, emptyDiagram, removeEdge, removeNode, setNodePosition, type DiagramDocument, type Point } from '../core/diagram'
import { newComponentId, newEdgeId, newNodeId, type ComponentId, type NodeId } from '../core/ids'
import { putProjectComponent, saveComponentAcrossTabs, setDiagram, type Project, type ProjectParameters } from '../core/project'
import { getComponent } from '../core/registry'
import { findCycle } from '../core/validation'
import { appLogger } from '../debug/appLogger'
import { isRbdTerminal, RBD_END, RBD_START } from '../core/bdd'
import { CANVAS_PADDING, canvasOrigin, canvasPoint, canvasSize, type CanvasItem } from '../fehlerbaum/geometry'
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
/** Anfang/Ende (#88): wie ein Block dargestellt, aber ohne Komponente und Parameter. */
const terminalName: Record<string, string> = { [RBD_START]: 'Anfang', [RBD_END]: 'Ende' }
const paletteKinds = [RBD_START, blockKind, RBD_END]
const width = 144
const height = 52
const blockType = 'application/x-safety-block'

type StubKind = 'in' | 'out'
type Curve = [Point, Point, Point, Point]

/** Kontrollpunkte einer Verbindungskurve, von einem Ausgang (rechts) zu einem Eingang (links). */
function curve(from: Point, to: Point): Curve {
  const bend = Math.max(28, Math.abs(to.x - from.x) / 2)
  return [from, { x: from.x + bend, y: from.y }, { x: to.x - bend, y: to.y }, to]
}

function pathOf([p0, p1, p2, p3]: Curve, dx: number, dy: number): string {
  const at = (p: Point) => `${p.x + dx} ${p.y + dy}`
  return `M ${at(p0)} C ${at(p1)}, ${at(p2)}, ${at(p3)}`
}

/**
 * Eine Bézierkurve liegt immer innerhalb der konvexen Hülle ihrer Kontrollpunkte -- deren
 * Rechteck deckt die Kurve also sicher ab. Rückwärts laufende Verbindungen (Ziel links
 * der Quelle) schwingen sonst über beide Blöcke hinaus und würden abgeschnitten
 * (Codex-Review PR #81).
 */
function curveBounds(points: Curve): CanvasItem {
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  const x = Math.min(...xs), y = Math.min(...ys)
  return { box: { w: Math.max(...xs) - x, h: Math.max(...ys) - y }, position: { x, y } }
}

interface Pending {
  nodeId: NodeId
  stub: StubKind
  pointer: Point
}

/** Kleines Symbol für die Palette, im Stil von `ElementGlyph` im Fehlerbaum (#90). */
function PaletteGlyph({ kind }: { kind: string }) {
  return (
    <>
      <rect className="glyph" x={5} y={14} width={34} height={16} rx={3} />
      {kind !== RBD_START && <circle className="rbd-palette-port" cx={5} cy={22} r={3.5} />}
      {kind !== RBD_END && <circle className="rbd-palette-port" cx={39} cy={22} r={3.5} />}
    </>
  )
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
  /** Rollender Außenrahmen (`overflow: auto`), getrennt von der eigentlichen, gewachsenen
   * Zeichenfläche -- derselbe Aufbau wie `.ft-canvas`/`.ft-surface` im Fehlerbaum (#56). */
  const scrollRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const cancelTracking = useRef<(() => void) | null>(null)
  const [viewport, setViewport] = useState({ w: 0, h: 0 })
  /**
   * Scrollbalken-Platzbedarf dieses Systems, nur je beobachtet, nie wieder verkleinert --
   * exakt dieselbe Begründung wie `scrollbarSize` in FehlerbaumEditor.tsx (#48/#49):
   * `viewport` bleibt dadurch unabhängig vom eigenen Scrollbalken, was die Rückkopplungs-
   * schleife verhindert, während trotzdem bei Bedarf auf der jeweils anderen Achse Platz
   * für ihn reserviert werden kann.
   */
  const [scrollbarSize, setScrollbarSize] = useState({ w: 0, h: 0 })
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
    if (isRbdTerminal(node.kind)) return terminalName[node.kind]!
    return node.label ?? (node.componentRef && project.components[node.componentRef]?.name) ?? node.kind
  }
  const present = (kind: string) => nodes.some(node => node.kind === kind)
  const selectedNode = selection ? diagram.nodes[selection as NodeId] : undefined
  const selectedComponent = selectedNode?.componentRef
    ? getComponent(project.components, selectedNode.componentRef)
    : undefined
  const edgeCurves = diagram.edges.flatMap(edge => {
    if (!diagram.nodes[edge.from] || !diagram.nodes[edge.to]) return []
    const a = position(edge.from), b = position(edge.to)
    return [{ edge, points: curve({ x: a.x + width, y: a.y + height / 2 }, { x: b.x, y: b.y + height / 2 }) }]
  })
  const items: CanvasItem[] = [
    ...nodes.map((node) => ({ box: { w: width, h: height }, position: position(node.id) })),
    ...edgeCurves.map(({ points }) => curveBounds(points)),
  ]
  /** Kleinste x/y über alle Blöcke -- Inhalt oberhalb/links von (0,0) verschiebt die
   * Zeichnung um denselben Betrag, um den die Fläche wächst (#56, dieselbe, im
   * Fehlerbaum bereits gehärtete Lösung aus `geometry.ts`). */
  const origin = canvasOrigin(items)
  const originRef = useRef(origin)
  const dx = CANVAS_PADDING - origin.x
  const dy = CANVAS_PADDING - origin.y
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
  function create(point: Point, kind: string = blockKind) {
    if (isRbdTerminal(kind)) {
      // Höchstens ein Anfang und ein Ende; die Palette ist dann ausgegraut (#88).
      if (present(kind)) return
      const id = newNodeId()
      save(addNode(diagram, { id, kind }, point))
      select(id)
      appLogger.logAction('rbd-block-created', { nodeIds: [id], componentIds: [], details: { kind, position: point } })
      return
    }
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
    if (diagram.nodes[from]?.kind === RBD_START && diagram.nodes[to]?.kind === RBD_END) {
      setMessage('Anfang und Ende können nicht direkt verbunden werden, dazwischen gehört mindestens ein Block.')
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
  /**
   * Zeiger- in Modellkoordinaten, genau wie `toCanvas` in `FehlerbaumEditor.tsx`: über die
   * tatsächlich gewachsene (und ggf. gescrollte) Fläche selbst gemessen, nicht über den
   * rollenden Außenrahmen, dessen Scrollversatz bereits in `getBoundingClientRect()`
   * steckt. `originRef`, nicht `origin`: ein laufender Zug registriert seine Callbacks
   * einmalig bei Zugbeginn und liefe sonst mit einem seit dem veralteten Ursprung weiter,
   * sobald der Zug selbst den Ursprung verschiebt (wie Codex-Review PR #35 im Fehlerbaum).
   */
  function toCanvas(clientX: number, clientY: number): Point {
    const rect = canvasRef.current!.getBoundingClientRect()
    return canvasPoint({ x: clientX, y: clientY }, { x: rect.left, y: rect.top }, originRef.current)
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
    // Keine untere Grenze mehr (#56): Ziehen über den linken/oberen Rand hinaus lässt die
    // Fläche in diese Richtung mitwachsen, genau wie das bereits unbegrenzte Wachstum nach
    // rechts/unten -- dieselbe Entscheidung wie `startMove` im Fehlerbaum.
    const positionAt = (clientX: number, clientY: number) => {
      const point = toCanvas(clientX, clientY)
      return { x: startPosition.x + point.x - start.x, y: startPosition.y + point.y - start.y }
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
  /** Platz für einen per Klick eingefügten Anfang (links von allem) bzw. ein Ende (rechts davon). */
  function besideNodes(side: 'left' | 'right'): Point {
    if (!nodes.length) {
      const scroll = scrollRef.current
      const base = scroll ? { x: scroll.scrollLeft + origin.x, y: scroll.scrollTop + origin.y } : { x: 0, y: 0 }
      return { x: base.x + 32 + (side === 'left' ? 0 : 2 * 190), y: base.y + 32 }
    }
    const placed = nodes.map(node => position(node.id))
    const outer = placed.reduce((best, point) => (side === 'left' ? point.x < best.x : point.x > best.x) ? point : best)
    return { x: outer.x + (side === 'left' ? -190 : 190), y: outer.y }
  }
  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    const kind = event.dataTransfer.getData(blockType)
    if (!paletteKinds.includes(kind)) return
    const point = toCanvas(event.clientX, event.clientY)
    create({ x: point.x - width / 2, y: point.y - height / 2 }, kind)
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
  // Meldungen verschwinden wie `notice` im Fehlerbaum nach 4 Sekunden (#90).
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(''), 4000)
    return () => window.clearTimeout(timer)
  }, [message])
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
  /**
   * Viewport der Zeichenfläche messen -- exakt dieselbe Begründung wie `measure()` in
   * `FehlerbaumEditor.tsx` (#48): `getBoundingClientRect()` statt `clientWidth`/
   * `clientHeight`, weil Letztere mit dem eigenen Scrollbalken schrumpfen und sonst eine
   * endlose Rückkopplungsschleife entstünde (Fläche schrumpft → Scrollbalken verschwindet →
   * Viewport wächst → Fläche wächst → Scrollbalken kommt wieder). -2 für den 1px-Rahmen auf
   * jeder Seite von `.rbd-scroll`.
   */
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
  // Inhalt, das oberhalb/links wächst, verschiebt die Zeichnung um denselben Betrag, um
  // den die Fläche wächst -- ohne Ausgleich würde der sichtbare Ausschnitt sonst springen.
  useLayoutEffect(() => {
    const scroll = scrollRef.current
    if (scroll) {
      scroll.scrollLeft += originRef.current.x - origin.x
      scroll.scrollTop += originRef.current.y - origin.y
    }
    originRef.current = { x: origin.x, y: origin.y }
  }, [origin.x, origin.y])
  const surfaceSize = canvasSize(items, viewport, undefined, undefined, origin, scrollbarSize)
  // Nach dem Anwenden der (ggf. neuen) Surface-Größe prüfen, ob `.rbd-scroll` dadurch
  // tatsächlich einen eigenen Scrollbalken zeigt, und dessen Breite lernen -- siehe
  // Kommentar an `scrollbarSize` oben. `viewport` selbst bleibt dabei unberührt.
  useLayoutEffect(() => {
    const scroll = scrollRef.current
    if (!scroll) return
    const w = Math.max(scrollbarSize.w, viewport.w - scroll.clientWidth)
    const h = Math.max(scrollbarSize.h, viewport.h - scroll.clientHeight)
    if (w !== scrollbarSize.w || h !== scrollbarSize.h) setScrollbarSize({ w, h })
  }, [surfaceSize.w, surfaceSize.h, viewport.w, viewport.h, scrollbarSize])
  /** Doppelklick in der Palette, wie `onAdd` der `Sidebar` im Fehlerbaum. */
  function insertFromPalette(kind: string) {
    if (kind === RBD_START) return create(besideNodes('left'), RBD_START)
    if (kind === RBD_END) return create(besideNodes('right'), RBD_END)
    // Neue Blöcke erscheinen im aktuell sichtbaren Ausschnitt, nicht am Modellursprung --
    // derselbe Bezug wie `addElement` im Fehlerbaum, sobald die Fläche gescrollt oder nach
    // links/oben gewachsen ist (#56).
    const scroll = scrollRef.current
    const base = scroll ? { x: scroll.scrollLeft + origin.x, y: scroll.scrollTop + origin.y } : { x: 0, y: 0 }
    create({ x: base.x + 32 + nodes.length % 3 * 190, y: base.y + 32 + Math.floor(nodes.length / 3) * 90 })
  }
  const paletteItems = [
    { kind: RBD_START, label: terminalName[RBD_START]! },
    { kind: blockKind, label: blockName },
    { kind: RBD_END, label: terminalName[RBD_END]! },
  ]
  return (
    <section className="rbd">
      <h2>Zuverlässigkeitsdiagramm</h2>
      <div className="rbd-workspace">
        <div className="rbd-canvas-column">
          <div className="rbd-canvas-frame">
          <div ref={scrollRef} className="rbd-scroll">
            <div ref={canvasRef} className="rbd-canvas" aria-label="Diagrammfläche"
              style={{ width: surfaceSize.w, height: surfaceSize.h }}
              onDragOver={event => event.preventDefault()} onDrop={drop}>
              <svg className="rbd-lines" aria-label="Transitionen">
                {edgeCurves.map(({ edge, points }) => {
                  const path = pathOf(points, dx, dy)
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
                  return <path className="rbd-line pending" d={pathOf(curve(from, to), dx, dy)} />
                })()}
              </svg>
              {nodes.map(node => {
                const { x, y } = position(node.id)
                const candidate = pending !== undefined && pending.nodeId !== node.id
                return <div key={node.id} className="rbd-node" style={{ left: x + dx, top: y + dy, width, height }}>
                  {node.kind !== RBD_START && <button className={'rbd-port input' + (candidate && pending?.stub === 'out' ? ' candidate' : '')}
                    aria-label={`Eingang ${name(node.id)}`} data-stub="in" data-node-id={node.id}
                    onPointerDown={event => startConnect(event, node.id, 'in')} />}
                  <button className="rbd-block" aria-pressed={selection === node.id}
                    onClick={() => select(node.id)} onPointerDown={event => startMove(event, node.id)}>
                    {name(node.id)}
                  </button>
                  {node.kind !== RBD_END && <button className={'rbd-port output' + (candidate && pending?.stub === 'in' ? ' candidate' : '')}
                    aria-label={`Ausgang ${name(node.id)}`} data-stub="out" data-node-id={node.id}
                    aria-pressed={pending?.nodeId === node.id && pending.stub === 'out'}
                    onPointerDown={event => startConnect(event, node.id, 'out')} />}
                </div>
              })}
            </div>
          </div>
          {nodes.length === 0 && <p className="ft-empty">Blöcke aus der Seitenleiste in dieses Feld ziehen.</p>}
          {message && <div className="ft-notice" role="status">{message}</div>}
          </div>
          <ResultsPanel project={project} tab={tab} />
        </div>
        {/* #90: dieselbe rechte Spalte wie im Fehlerbaum (`.ft-side-column` mit `Sidebar`). */}
        <div className="ft-side-column">
          <aside className="ft-sidebar" aria-label="Blockpalette">
            <h3>Blöcke</h3>
            {paletteItems.map(({ kind, label }) => {
              const unavailable = isRbdTerminal(kind) && present(kind)
              return (
                <div key={kind} className={unavailable ? 'ft-sidebar-item unavailable' : 'ft-sidebar-item'}
                  draggable={!unavailable} aria-disabled={unavailable || undefined}
                  title={unavailable
                    ? `${label} ist schon auf der Fläche. Es gibt höchstens ${kind === RBD_START ? 'einen Anfang' : 'ein Ende'}.`
                    : kind === blockKind
                      ? 'In das Feld ziehen oder doppelklicken'
                      : 'In das Feld ziehen oder doppelklicken. Optional, kann nicht ausfallen: nötig, wenn das Diagramm mit einer Parallelschaltung beginnt oder endet.'}
                  onDragStart={(event) => {
                    event.dataTransfer.setData(blockType, kind)
                    event.dataTransfer.effectAllowed = 'copy'
                  }}
                  onDoubleClick={() => { if (!unavailable) insertFromPalette(kind) }}>
                  <svg viewBox="0 0 44 44" width={44} height={44}><PaletteGlyph kind={kind} /></svg>
                  <span>{label}</span>
                </div>
              )
            })}
          </aside>
          {selectedComponent && selectedNode && (
            <ComponentParameters key={selectedNode.id} component={selectedComponent}
              occurrenceLabel={name(selectedNode.id)} onSave={saveComponent} />
          )}
          {onParametersSave && (
            <ProjectParameterPanel parameters={project.parameters} onSave={onParametersSave} />
          )}
        </div>
      </div>
    </section>
  )
}
