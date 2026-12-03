import { afterEach, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import App from '../App'
import { createEmptyProject } from '../core'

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
  click('Block')
  click('Block')
  click('Block')
  click('Block')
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
  click('Auswahl löschen')
  expect(screen.getAllByRole('button', { name: / nach / })).toHaveLength(2)
})

it('shows a dashed preview line while dragging and rejects connecting two outputs to each other', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.click(button('Block'))
  fireEvent.click(button('Block'))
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
  fireEvent.click(button('Block'))
  fireEvent.click(button('Block'))
  // Verbindung beginnen, aber nicht loslassen -- dann den Reiter wechseln, was den
  // RBD-Editor unmountet (App.tsx rendert Reiter-Inhalte bedingt, kein display:none).
  fireEvent.pointerDown(button('Ausgang Block 1'), { button: 0, clientX: 10, clientY: 10 })
  fireEvent.click(button('Fehlerbaumanalyse'))
  // Die alten window-Listener aus track() dürfen den Unmount nicht überleben; ohne
  // Cleanup griffe der Move-Callback auf das inzwischen null gewordene canvasRef zu.
  expect(() => fireEvent.pointerMove(window, { clientX: 50, clientY: 50 })).not.toThrow()
  expect(() => fireEvent.pointerUp(window, { clientX: 60, clientY: 60 })).not.toThrow()
})

it('accepts palette and move drags on their respective targets', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  const payload = new Map<string, string>()
  const dataTransfer = {
    setData: (key: string, value: string) => payload.set(key, value),
    getData: (key: string) => payload.get(key) ?? '',
  }
  fireEvent.dragStart(button('Block'), { dataTransfer })
  const drop = new MouseEvent('drop', { bubbles: true, clientX: 250, clientY: 130 })
  Object.defineProperty(drop, 'dataTransfer', { value: dataTransfer })
  fireEvent(screen.getByLabelText('Diagrammfläche'), drop)
  expect(button('Block 1').parentElement).toHaveStyle({ left: '178px', top: '104px' })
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
  fireEvent.click(screen.getByRole('button', { name: 'Block' }))
  connect('Block 1', 'Serienblock 1')
  expect(screen.getByRole('button', { name: 'Block 1 nach Serienblock 1' })).toBeInTheDocument()
  // Löschen funktioniert auch für Altknoten.
  fireEvent.click(screen.getByRole('button', { name: 'Parallelblock 1' }))
  fireEvent.click(screen.getByRole('button', { name: 'Auswahl löschen' }))
  expect(screen.queryByRole('button', { name: 'Parallelblock 1' })).not.toBeInTheDocument()
})
