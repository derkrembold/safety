import { afterEach, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import App from '../App'
import { createEmptyProject } from '../core'

// Seit #72 zeigt die Seitenleiste neben den Komponentenparametern auch das
// Projektparameter-Panel, das ebenfalls einen "Übernehmen"-Button hat -- Abfragen nach
// dem Komponenten-Übernehmen-Button müssen deshalb auf dessen Formular eingeschränkt
// werden, sonst ist die Abfrage mehrdeutig.
const komponentenPanel = () => within(screen.getByRole('form', { name: 'Komponenteneigenschaften' }))

function importText(container: HTMLElement, text: string) {
  const file = new File([text], 'project.safety.json', { type: 'application/json' })
  // jsdom's File does not implement text(); the real file input and importer are used.
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) })
  fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
}

const originalElementFromPoint = document.elementFromPoint
afterEach(() => { document.elementFromPoint = originalElementFromPoint })

/**
 * Verbinden per durchgehendem Ziehen, genau wie im Fehlerbaum (#61): Zeiger auf dem
 * Ausgangsanschluss drücken, über dem Zielanschluss loslassen. `document.elementFromPoint`
 * wird dafür gemockt, da jsdom kein echtes Layout kennt -- derselbe Ansatz wie beim
 * entsprechenden Fehlerbaum-Test in `App.integration.test.tsx`.
 */
function connect(fromLabel: string, toLabel: string) {
  const out = screen.getByRole('button', { name: 'Ausgang ' + fromLabel })
  const input = screen.getByRole('button', { name: 'Eingang ' + toLabel })
  document.elementFromPoint = () => input
  fireEvent.pointerDown(out, { button: 0, clientX: 10, clientY: 10 })
  fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
}

it('creates, branches and merges transitions and preserves them across tabs', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  const click = (name: string) => fireEvent.click(button(name))
  click('Zuverlässigkeitsdiagramm')
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.doubleClick(screen.getByText('Block'))
  for (const branch of ['Block 2', 'Block 3']) {
    connect('Block 1', branch)
    connect(branch, 'Block 4')
  }
  connect('Block 4', 'Block 1')
  expect(screen.getByText('Diese Verbindung würde einen Kreis erzeugen.')).toBeVisible()
  connect('Block 1', 'Block 2')
  expect(screen.getByText('Diese Verbindung besteht bereits.')).toBeVisible()
  click('Fehlerbaumanalyse')
  click('Zuverlässigkeitsdiagramm')
  expect(screen.getAllByRole('button', { name: / nach / })).toHaveLength(4)
  click('Block 3')
  fireEvent.keyDown(window, { key: 'Delete' })
  expect(screen.getAllByRole('button', { name: / nach / })).toHaveLength(2)
})

it('shows a dashed preview line while dragging and rejects connecting two outputs to each other', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.doubleClick(screen.getByText('Block'))
  const out1 = button('Ausgang Block 1')
  fireEvent.pointerDown(out1, { button: 0, clientX: 10, clientY: 10 })
  fireEvent.pointerMove(window, { clientX: 50, clientY: 40 })
  expect(document.querySelector('.rbd-line.pending')).toBeInTheDocument()
  document.elementFromPoint = () => button('Ausgang Block 2')
  fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
  expect(screen.getByText('Ein Ausgang kann nur mit einem Eingang verbunden werden.')).toBeVisible()
  expect(document.querySelector('.rbd-line.pending')).not.toBeInTheDocument()
  expect(screen.queryAllByRole('button', { name: / nach / })).toHaveLength(0)
})

it('cancels pointer tracking on unmount, so a leftover drag cannot crash after switching tabs (Codex-Regression PR #63)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.doubleClick(screen.getByText('Block'))
  // Seit #58 lässt sich der Reiter nur mit vollständigem Diagramm verlassen.
  connect('Block 1', 'Block 2')
  // Verbindung beginnen, aber nicht loslassen -- dann den Reiter wechseln, was den
  // RBD-Editor unmountet (App.tsx rendert Reiter-Inhalte bedingt, kein display:none).
  fireEvent.pointerDown(button('Ausgang Block 1'), { button: 0, clientX: 10, clientY: 10 })
  fireEvent.click(button('Fehlerbaumanalyse'))
  expect(screen.queryByLabelText('Diagrammfläche')).not.toBeInTheDocument()
  // Die alten window-Listener aus track() dürfen den Unmount nicht überleben; ohne
  // Cleanup griffe der Move-Callback auf das inzwischen null gewordene canvasRef zu.
  expect(() => fireEvent.pointerMove(window, { clientX: 50, clientY: 50 })).not.toThrow()
  expect(() => fireEvent.pointerUp(window, { clientX: 60, clientY: 60 })).not.toThrow()
})

it('accepts a palette drag on the canvas to create a block (#64 untouched by #68)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  const payload = new Map<string, string>()
  const dataTransfer = {
    setData: (key: string, value: string) => payload.set(key, value),
    getData: (key: string) => payload.get(key) ?? '',
  }
  fireEvent.dragStart(screen.getByText('Block'), { dataTransfer })
  const drop = new MouseEvent('drop', { bubbles: true, clientX: 250, clientY: 130 })
  Object.defineProperty(drop, 'dataTransfer', { value: dataTransfer })
  fireEvent(screen.getByLabelText('Diagrammfläche'), drop)
  // #56: unverändert -- die Zeigerposition läuft beim Erzeugen einmal durch `toCanvas()`
  // (zieht die Polsterung ab) und beim Rendern wieder zurück (addiert sie dazu); bei
  // Ursprung 0 hebt sich das exakt auf.
  expect(button('Block 1').parentElement).toHaveStyle({ left: '178px', top: '104px' })
})

it('preserves the grab offset while moving an existing block, not jumping to the cursor (#68)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  // Block 1 entsteht bei (32, 32); hier bewusst nicht an der Blockmitte gegriffen, um
  // den früheren Sprung zur Zeigerposition (Blockmitte unter dem Zeiger) auszuschließen.
  fireEvent.pointerDown(button('Block 1'), { button: 0, clientX: 82, clientY: 52 })
  fireEvent.pointerMove(window, { clientX: 182, clientY: 152 })
  fireEvent.pointerUp(window, { clientX: 182, clientY: 152 })
  // #56: Modellposition bleibt 132/132, aber die Darstellung trägt die 24px Polsterung mit.
  expect(button('Block 1').parentElement).toHaveStyle({ left: '156px', top: '156px' })
})

it('follows the pointer continuously while moving, not only on release (#68)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.pointerDown(button('Block 1'), { button: 0, clientX: 32, clientY: 32 })
  fireEvent.pointerMove(window, { clientX: 82, clientY: 42 })
  expect(button('Block 1').parentElement).toHaveStyle({ left: '106px', top: '66px' })
  fireEvent.pointerMove(window, { clientX: 132, clientY: 52 })
  expect(button('Block 1').parentElement).toHaveStyle({ left: '156px', top: '76px' })
  fireEvent.pointerUp(window, { clientX: 132, clientY: 52 })
})

it('moves a connection along with the block it is attached to (#68)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.doubleClick(screen.getByText('Block'))
  connect('Block 1', 'Block 2')
  const path = () => document.querySelector('.rbd-line:not(.pending)')!.getAttribute('d')
  const before = path()
  fireEvent.pointerDown(button('Block 1'), { button: 0, clientX: 32, clientY: 32 })
  fireEvent.pointerMove(window, { clientX: 232, clientY: 232 })
  expect(path()).not.toBe(before)
  fireEvent.pointerUp(window, { clientX: 232, clientY: 232 })
})

it('keeps the dragged position after switching tabs and does not move the other block (#68)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.doubleClick(screen.getByText('Block'))
  connect('Block 1', 'Block 2') // seit #58 nötig, um den Reiter verlassen zu können
  fireEvent.pointerDown(button('Block 1'), { button: 0, clientX: 32, clientY: 32 })
  fireEvent.pointerMove(window, { clientX: 232, clientY: 232 })
  fireEvent.pointerUp(window, { clientX: 232, clientY: 232 })
  fireEvent.click(button('Fehlerbaumanalyse'))
  expect(screen.queryByLabelText('Diagrammfläche')).not.toBeInTheDocument()
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  expect(button('Block 1').parentElement).toHaveStyle({ left: '256px', top: '256px' })
  expect(button('Block 2').parentElement).toHaveStyle({ left: '246px', top: '56px' })
})

it('still selects a block on a simple click without moving it (#68)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.pointerDown(button('Block 1'), { button: 0, clientX: 32, clientY: 32 })
  fireEvent.pointerUp(window, { clientX: 32, clientY: 32 })
  expect(button('Block 1')).toHaveAttribute('aria-pressed', 'true')
  expect(button('Block 1').parentElement).toHaveStyle({ left: '56px', top: '56px' })
})

it('cancels an in-progress block move on tab switch without crashing (Codex-Regression PR #63 pattern)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.pointerDown(button('Block 1'), { button: 0, clientX: 32, clientY: 32 })
  fireEvent.click(button('Fehlerbaumanalyse'))
  expect(() => fireEvent.pointerMove(window, { clientX: 100, clientY: 100 })).not.toThrow()
  expect(() => fireEvent.pointerUp(window, { clientX: 100, clientY: 100 })).not.toThrow()
})

it('does not resurrect a block deleted mid-drag on the next pointer move (Codex-Regression PR #76)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.doubleClick(screen.getByText('Block'))
  connect('Block 1', 'Block 2')
  // Block 1 erneut greifen (startMove fängt den Diagrammstand zu diesem Zeitpunkt ein,
  // noch mit Block 1 und seiner Kante drin), dann mitten im Zug löschen.
  fireEvent.pointerDown(button('Block 1'), { button: 0, clientX: 32, clientY: 32 })
  fireEvent.keyDown(window, { key: 'Delete' })
  expect(screen.queryByRole('button', { name: 'Block 1' })).not.toBeInTheDocument()
  // Ohne den Abbruch in erase() würde diese Bewegung den eingefangenen (veralteten)
  // Diagrammstand zurückschreiben und Block 1 samt Kante wiederherstellen.
  fireEvent.pointerMove(window, { clientX: 200, clientY: 200 })
  fireEvent.pointerUp(window, { clientX: 200, clientY: 200 })
  expect(screen.queryByRole('button', { name: 'Block 1' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Block 1 nach Block 2' })).not.toBeInTheDocument()
  expect(button('Block 2')).toBeInTheDocument()
})

it('shows and edits λ/μ for the selected block, with identity and units visible, reusing the Fehlerbaum panel (#55)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  // Ein frisch angelegter Block ist bereits ausgewählt -- das Panel erscheint sofort.
  expect(screen.getByRole('heading', { name: 'Komponente' })).toBeInTheDocument()
  expect(document.querySelector('.ft-parameters code')).toBeInTheDocument() // Identität der Komponente
  expect(screen.getByText('Ausfallrate λ (1/h)')).toHaveAttribute('title', expect.stringContaining('PFDavg'))
  expect(screen.getByLabelText('Reparaturrate μ (1/h, optional)')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Komponentenname'), { target: { value: 'Pumpe' } })
  fireEvent.change(screen.getByLabelText('Ausfallrate λ (1/h)'), { target: { value: '0.00002' } })
  fireEvent.click(komponentenPanel().getByRole('button', { name: 'Übernehmen' }))
  // Der Block zeigt ab jetzt den neuen Komponentennamen -- dieselbe Registry, sofort
  // sichtbar, ohne eigenes `node.label` (anders als im Fehlerbaum).
  expect(button('Pumpe')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Block 1' })).not.toBeInTheDocument()
})

it('rejects an invalid Ausfallrate with the same validation as #25', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.change(screen.getByLabelText('Ausfallrate λ (1/h)'), { target: { value: 'abc' } })
  fireEvent.click(komponentenPanel().getByRole('button', { name: 'Übernehmen' }))
  expect(screen.getByRole('alert')).toHaveTextContent(/endliche Zahl/)
})

it('shows no component panel while a connection, not a block, is selected', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.doubleClick(screen.getByText('Block'))
  connect('Block 1', 'Block 2')
  fireEvent.click(button('Block 1 nach Block 2'))
  expect(screen.queryByRole('heading', { name: 'Komponente' })).not.toBeInTheDocument()
})

it('shows and edits project parameters (t, τ) in the RBD sidebar, reusing the Fehlerbaum panel (#72)', () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
  expect(screen.getByRole('heading', { name: 'Projektparameter' })).toBeInTheDocument()
  const form = within(screen.getByRole('form', { name: 'Projektparameter' }))
  fireEvent.change(form.getByLabelText('Missionsdauer t (h)'), { target: { value: '4380' } })
  fireEvent.click(form.getByRole('button', { name: 'Übernehmen' }))
  expect(form.getByLabelText('Missionsdauer t (h)')).toHaveValue('4380')
})

it('rejects an invalid Prüfintervall in the RBD sidebar with the same validation as #25 (#72)', () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
  const form = within(screen.getByRole('form', { name: 'Projektparameter' }))
  fireEvent.change(form.getByLabelText('Prüfintervall τ (h)'), { target: { value: 'abc' } })
  fireEvent.click(form.getByRole('button', { name: 'Übernehmen' }))
  expect(form.getByRole('alert')).toHaveTextContent(/endliche Zahl/)
})

it('shares the project parameters between both tabs immediately in either direction (#72)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  const rbdForm = within(screen.getByRole('form', { name: 'Projektparameter' }))
  fireEvent.change(rbdForm.getByLabelText('Missionsdauer t (h)'), { target: { value: '4380' } })
  fireEvent.click(rbdForm.getByRole('button', { name: 'Übernehmen' }))
  fireEvent.click(button('Fehlerbaumanalyse'))
  const ftForm = within(screen.getByRole('form', { name: 'Projektparameter' }))
  expect(ftForm.getByLabelText('Missionsdauer t (h)')).toHaveValue('4380')
  fireEvent.change(ftForm.getByLabelText('Prüfintervall τ (h)'), { target: { value: '720' } })
  fireEvent.click(ftForm.getByRole('button', { name: 'Übernehmen' }))
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  expect(within(screen.getByRole('form', { name: 'Projektparameter' })).getByLabelText('Prüfintervall τ (h)')).toHaveValue('720')
})

it('deletes a selected connection with Entf, leaving both blocks in place (#67)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.doubleClick(screen.getByText('Block'))
  connect('Block 1', 'Block 2')
  fireEvent.click(button('Block 1 nach Block 2'))
  fireEvent.keyDown(window, { key: 'Delete' })
  expect(screen.queryByRole('button', { name: 'Block 1 nach Block 2' })).not.toBeInTheDocument()
  expect(button('Block 1')).toBeInTheDocument()
  expect(button('Block 2')).toBeInTheDocument()
})

it('deletes a selected block with Backspace, taking its connections with it (#67)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.doubleClick(screen.getByText('Block'))
  connect('Block 1', 'Block 2')
  fireEvent.click(button('Block 1'))
  fireEvent.keyDown(window, { key: 'Backspace' })
  expect(screen.queryByRole('button', { name: 'Block 1' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Block 1 nach Block 2' })).not.toBeInTheDocument()
  expect(button('Block 2')).toBeInTheDocument()
})

it('has no separate delete button, same as the Fehlerbaum (#70)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  expect(screen.queryByRole('button', { name: 'Auswahl löschen' })).not.toBeInTheDocument()
})

it('does nothing on Entf without a selection (#67)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  expect(() => fireEvent.keyDown(window, { key: 'Delete' })).not.toThrow()
  fireEvent.doubleClick(screen.getByText('Block'))
  expect(button('Block 1')).toBeInTheDocument()
})

it('leaves Entf as normal text editing while focus is in the component name field (#67)', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  // Der frisch erzeugte Block ist bereits ausgewählt -- das Eigenschaften-Panel ist offen.
  fireEvent.keyDown(screen.getByLabelText('Komponentenname'), { key: 'Delete' })
  expect(button('Block 1')).toBeInTheDocument()
})

it('applies a rate change immediately in the Fehlerbaum tab for a component shared across tabs (#55)', async () => {
  const project = createEmptyProject('Geteilt')
  project.components = { c1: { id: 'c1' as never, name: 'Sensor', failureRate: 0 } }
  project.diagrams.fehlerbaum = {
    nodes: { n1: { id: 'n1' as never, kind: 'basicEvent', componentRef: 'c1' as never } },
    edges: [],
    layout: { n1: { x: 40, y: 40 } },
    provenance: { origin: 'authored', stale: false },
  }
  project.diagrams.zuverlaessigkeitsdiagramm = {
    nodes: { n2: { id: 'n2' as never, kind: 'BLOCK', componentRef: 'c1' as never } },
    edges: [],
    layout: { n2: { x: 32, y: 32 } },
    provenance: { origin: 'authored', stale: false },
  }
  const { container } = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
  importText(container, JSON.stringify(project))
  // Der Import ist asynchron (App.tsx liest die Datei über file.text()); abwarten statt
  // sofort auf dem noch alten (leeren) Stand zu prüfen.
  fireEvent.click(await screen.findByRole('button', { name: 'Sensor' }))
  fireEvent.change(screen.getByLabelText('Ausfallrate λ (1/h)'), { target: { value: '0.00002' } })
  fireEvent.click(komponentenPanel().getByRole('button', { name: 'Übernehmen' }))
  fireEvent.click(screen.getByRole('button', { name: 'Fehlerbaumanalyse' }))
  // Auswahl im Fehlerbaum erfolgt per pointerDown (startMove), nicht per Klick.
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Element Sensor auswählen' }), { button: 0 })
  expect(screen.getByLabelText('Ausfallrate λ (1/h)')).toHaveValue('0.00002')
})

it('syncs a Fehlerbaum node\'s saved default label when renaming its shared component from the RBD tab (Codex-Review PR #65)', async () => {
  const project = createEmptyProject('Geteilt')
  // Ausfallrate ungleich 0, damit das λ-Feld beim Laden nicht leer ist -- sonst würde
  // das reine Umbenennen die Validierung blockieren, ohne dass das hier geprüft wird.
  project.components = { c1: { id: 'c1' as never, name: 'Sensor', failureRate: 1e-5 } }
  project.diagrams.fehlerbaum = {
    // `label: 'Sensor'` ist die von FaultTree.toProject() persistierte Standardbe-
    // schriftung -- identisch zum Komponentennamen, weil sie nie manuell geändert wurde.
    nodes: { n1: { id: 'n1' as never, kind: 'basicEvent', componentRef: 'c1' as never, label: 'Sensor' } },
    edges: [],
    layout: { n1: { x: 40, y: 40 } },
    provenance: { origin: 'authored', stale: false },
  }
  project.diagrams.zuverlaessigkeitsdiagramm = {
    nodes: { n2: { id: 'n2' as never, kind: 'BLOCK', componentRef: 'c1' as never } },
    edges: [],
    layout: { n2: { x: 32, y: 32 } },
    provenance: { origin: 'authored', stale: false },
  }
  const { container } = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
  importText(container, JSON.stringify(project))
  fireEvent.click(await screen.findByRole('button', { name: 'Sensor' }))
  fireEvent.change(screen.getByLabelText('Komponentenname'), { target: { value: 'Pumpe' } })
  fireEvent.click(komponentenPanel().getByRole('button', { name: 'Übernehmen' }))
  fireEvent.click(screen.getByRole('button', { name: 'Fehlerbaumanalyse' }))
  expect(screen.getByRole('button', { name: 'Element Pumpe auswählen' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Element Sensor auswählen' })).not.toBeInTheDocument()
})

it('leaves an intentionally customized Fehlerbaum label unchanged when renaming its shared component from the RBD tab (Codex-Review PR #65)', async () => {
  const project = createEmptyProject('Geteilt')
  project.components = { c1: { id: 'c1' as never, name: 'Sensor', failureRate: 1e-5 } }
  project.diagrams.fehlerbaum = {
    // Eine individuelle Beschriftung, bewusst abweichend vom Komponentennamen.
    nodes: { n1: { id: 'n1' as never, kind: 'basicEvent', componentRef: 'c1' as never, label: 'Mein Sensor' } },
    edges: [],
    layout: { n1: { x: 40, y: 40 } },
    provenance: { origin: 'authored', stale: false },
  }
  project.diagrams.zuverlaessigkeitsdiagramm = {
    nodes: { n2: { id: 'n2' as never, kind: 'BLOCK', componentRef: 'c1' as never } },
    edges: [],
    layout: { n2: { x: 32, y: 32 } },
    provenance: { origin: 'authored', stale: false },
  }
  const { container } = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
  importText(container, JSON.stringify(project))
  fireEvent.click(await screen.findByRole('button', { name: 'Sensor' }))
  fireEvent.change(screen.getByLabelText('Komponentenname'), { target: { value: 'Pumpe' } })
  fireEvent.click(komponentenPanel().getByRole('button', { name: 'Übernehmen' }))
  fireEvent.click(screen.getByRole('button', { name: 'Fehlerbaumanalyse' }))
  expect(screen.getByRole('button', { name: 'Element Mein Sensor auswählen' })).toBeInTheDocument()
})

it('keeps older projects with the retired SEQBLOCK/PARBLOCK kinds importable and connectable (#60)', async () => {
  const project = createEmptyProject('Alt')
  project.components = {
    s1: { id: 's1' as never, name: 'Serienblock 1', failureRate: 0 },
    p1: { id: 'p1' as never, name: 'Parallelblock 1', failureRate: 0 },
  }
  project.diagrams.zuverlaessigkeitsdiagramm = {
    nodes: {
      s1: { id: 's1' as never, kind: 'SEQBLOCK', componentRef: 's1' as never },
      p1: { id: 'p1' as never, kind: 'PARBLOCK', componentRef: 'p1' as never },
    },
    edges: [{ id: 'e1' as never, from: 's1' as never, to: 'p1' as never, fromPort: 'right', toPort: 'left' }],
    layout: { s1: { x: 32, y: 32 }, p1: { x: 220, y: 32 } },
    provenance: { origin: 'authored', stale: false },
  }
  const { container } = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
  importText(container, JSON.stringify(project))
  // Der Import ist asynchron (App.tsx liest die Datei über file.text()); abwarten statt
  // sofort auf dem noch alten (leeren) Stand zu prüfen.
  await screen.findByRole('button', { name: 'Serienblock 1' })
  expect(screen.getByRole('button', { name: 'Serienblock 1 nach Parallelblock 1' })).toBeInTheDocument()
  // Verbinden per Ziehen funktioniert auch zwischen einem Alt- und einem Neu-Block.
  fireEvent.doubleClick(screen.getByText('Block'))
  connect('Block 1', 'Serienblock 1')
  expect(screen.getByRole('button', { name: 'Block 1 nach Serienblock 1' })).toBeInTheDocument()
  // Löschen funktioniert auch für Altknoten.
  fireEvent.click(screen.getByRole('button', { name: 'Parallelblock 1' }))
  fireEvent.keyDown(window, { key: 'Delete' })
  expect(screen.queryByRole('button', { name: 'Parallelblock 1' })).not.toBeInTheDocument()
})
