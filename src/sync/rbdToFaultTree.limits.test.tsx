import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../App'
import { appLogger } from '../debug/appLogger'
import { GateTreeLimitError } from '../core/logic/factor'

/**
 * Codex-Review PR #87: Ein gültiges Zuverlässigkeitsdiagramm kann bei der Ableitung eine
 * Größengrenze erreichen. Die Grenze wird hier gezielt ausgelöst; der Wechsel muss dann
 * mit Meldung scheitern, der Fehler protokolliert werden (auch ohne Debug-Modus) und
 * beide Diagramme müssen unverändert bleiben.
 */
vi.mock('../core/logic/factor', async (importOriginal) => {
  const original = await importOriginal<typeof import('../core/logic/factor')>()
  return { ...original, factorExpression: vi.fn(original.factorExpression) }
})
const { factorExpression } = await import('../core/logic/factor')

const originalElementFromPoint = document.elementFromPoint
afterEach(() => {
  document.elementFromPoint = originalElementFromPoint
  vi.mocked(factorExpression).mockClear()
})

const button = (name: string) => screen.getByRole('button', { name })
const onRbdTab = () => screen.queryByLabelText('Diagrammfläche') !== null

function connect(fromLabel: string, toLabel: string) {
  document.elementFromPoint = () => button('Eingang ' + toLabel)
  fireEvent.pointerDown(button('Ausgang ' + fromLabel), { button: 0, clientX: 10, clientY: 10 })
  fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
}

function failNextDerivation() {
  vi.mocked(factorExpression).mockImplementationOnce(() => {
    throw new GateTreeLimitError('Der Fehlerbaum hätte mehr als 2000 Elemente.')
  })
}

describe('Ableitungsgrenze beim Reiterwechsel (Codex-Review PR #87)', () => {
  it('bleibt über die Reiterleiste im Reiter, zeigt eine Meldung und protokolliert den Fehler', () => {
    appLogger.setDebugEnabled(false)
    const before = appLogger.getEntries().length
    render(<App />)
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    fireEvent.doubleClick(screen.getByText('Block'))
    fireEvent.doubleClick(screen.getByText('Block'))
    connect('Block 1', 'Block 2')
    failNextDerivation()
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(onRbdTab()).toBe(true)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Der Fehlerbaum konnte nicht abgeleitet werden (Der Fehlerbaum hätte mehr als 2000 Elemente.)')
    expect(alert).not.toHaveTextContent('keinen Eingang')
    expect(appLogger.getEntries().slice(before)).toContainEqual(expect.objectContaining({
      level: 'error', action: 'diagram-derivation-failed',
    }))
    // Das Zuverlässigkeitsdiagramm ist unverändert, und ohne Grenze klappt der Wechsel.
    expect(button('Block 1 nach Block 2')).toBeInTheDocument()
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(onRbdTab()).toBe(false)
    expect(button('Element ODER 1 auswählen')).toBeInTheDocument()
  })

  it('lässt den bisherigen Fehlerbaum unverändert', () => {
    render(<App />)
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    fireEvent.doubleClick(screen.getByText('Block'))
    fireEvent.doubleClick(screen.getByText('Block'))
    connect('Block 1', 'Block 2')
    fireEvent.click(button('Fehlerbaumanalyse')) // abgeleitet: ODER(Block 1, Block 2)
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    fireEvent.doubleClick(screen.getByText('Block'))
    connect('Block 2', 'Block 3')
    failNextDerivation()
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(onRbdTab()).toBe(true)
    // Änderung zurücknehmen: Inhalt wieder wie beim Betreten, also Wechsel ohne Ableitung.
    fireEvent.click(button('Block 3'))
    fireEvent.keyDown(window, { key: 'Delete' })
    fireEvent.click(button('Fehlerbaumanalyse'))
    expect(onRbdTab()).toBe(false)
    expect(button('Element ODER 1 auswählen')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Element Block 3 auswählen' })).not.toBeInTheDocument()
  })

  it('bleibt auch über die Befehlspalette im Reiter', async () => {
    const user = userEvent.setup()
    render(<App />)
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    fireEvent.doubleClick(screen.getByText('Block'))
    failNextDerivation()
    await user.click(button('Befehle'))
    await user.click(screen.getByRole('option', { name: 'Zu „Fehlerbaumanalyse“ wechseln' }))
    expect(onRbdTab()).toBe(true)
    expect(screen.getByRole('alert')).toHaveTextContent('konnte nicht abgeleitet werden')
  })
})
