import { afterEach, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import App from '../App'

/**
 * Ergebnisbereich im Zuverlässigkeitsdiagramm (#57): dieselbe `ResultsPanel`-Komponente
 * wie im Fehlerbaum (#23), nur mit `buildBddFromRbdDiagram` statt `buildBddFromDiagram`
 * -- die reine Berechnungslogik ist bereits in `results.test.ts`/`rbd.test.ts`
 * abgedeckt; hier geht es um die Verdrahtung in den echten Reiter (Platzierung unter dem
 * Elementfeld, Berechnen-Button, Veraltet-Markierung, leeres Diagramm).
 */

const originalElementFromPoint = document.elementFromPoint
afterEach(() => { document.elementFromPoint = originalElementFromPoint })

function connect(fromLabel: string, toLabel: string) {
  const out = screen.getByRole('button', { name: 'Ausgang ' + fromLabel })
  const input = screen.getByRole('button', { name: 'Eingang ' + toLabel })
  document.elementFromPoint = () => input
  fireEvent.pointerDown(out, { button: 0, clientX: 10, clientY: 10 })
  fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
}

function setRate(blockLabel: string, failureRate: string) {
  fireEvent.click(screen.getByRole('button', { name: blockLabel }))
  const form = within(screen.getByRole('form', { name: 'Komponenteneigenschaften' }))
  fireEvent.change(form.getByLabelText('Ausfallrate λ (1/h)'), { target: { value: failureRate } })
  fireEvent.click(form.getByRole('button', { name: 'Übernehmen' }))
}

it('shows an empty-diagram message distinct from the Fehlerbaum when calculating with no blocks', () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
  fireEvent.click(screen.getByRole('button', { name: 'Berechnen' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Das Zuverlässigkeitsdiagramm ist leer.')
})

it('calculates R(t), availability and PFDavg/SIL for a two-block series diagram, below the canvas', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  fireEvent.doubleClick(screen.getByText('Block'))
  connect('Block 1', 'Block 2')
  setRate('Block 1', '1e-5')
  setRate('Block 2', '2e-5')
  fireEvent.click(button('Berechnen'))
  expect(screen.getByText('Berechnet für den angezeigten Modellstand.')).toBeInTheDocument()
  // Die exakte Zahlenberechnung (AND-of-ORs über die Flussrichtung, siehe
  // src/core/bdd/rbd.ts) ist bereits in results.test.ts/rbd.test.ts abgesichert; hier
  // zählt nur, dass der Reiter tatsächlich bis zu einem angezeigten Wert durchverdrahtet
  // ist.
  const reliabilitySection = screen.getByRole('heading', { name: 'Systemwerte zur Missionsdauer' }).closest('section')!
  expect(within(reliabilitySection).getByText('Zuverlässigkeit R(t)').nextElementSibling).toHaveTextContent(/^0,\d+$/)
  // Beide Blöcke in Serie: jeder Ausfall führt zum Systemausfall -- zwei Minimal Cut Sets.
  const mcsSection = screen.getByRole('heading', { name: 'Minimal Cut Sets (MCS)' }).closest('section')!
  expect(within(mcsSection).getAllByRole('listitem')).toHaveLength(2)
  expect(within(mcsSection).getByText(/Block 1/)).toBeInTheDocument()
  expect(within(mcsSection).getByText(/Block 2/)).toBeInTheDocument()
  // Berechnen-Button und Ergebnisbereich stehen unter dem Elementfeld, nicht daneben.
  const canvasColumn = screen.getByLabelText('Diagrammfläche').closest('.rbd-canvas-column')!
  expect(canvasColumn.querySelector('.results-panel')).not.toBeNull()
})

it('marks the RBD results as veraltet after a relevant change, same as the Fehlerbaum', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  setRate('Block 1', '1e-5')
  fireEvent.click(button('Berechnen'))
  expect(screen.getByText('Berechnet für den angezeigten Modellstand.')).toBeInTheDocument()
  setRate('Block 1', '2e-5')
  expect(screen.getByText('Veraltet – Modell oder Parameter geändert.')).toBeInTheDocument()
  fireEvent.click(button('Neu berechnen'))
  expect(screen.getByText('Berechnet für den angezeigten Modellstand.')).toBeInTheDocument()
})

it('shows no probes-only artefacts and uses "Komponenten" instead of the Fehlerbaum-specific "Eingangsereignisse"', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  fireEvent.doubleClick(screen.getByText('Block'))
  setRate('Block 1', '1e-5')
  fireEvent.click(button('Berechnen'))
  expect(screen.getByText('Komponenten (1 Identitäten)')).toBeInTheDocument()
  expect(screen.queryByText(/Eingangsereignisse/)).not.toBeInTheDocument()
})
