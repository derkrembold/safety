import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import App from '../App'

/** #84 über die Oberfläche: Nach einer Änderung im Zuverlässigkeitsdiagramm zeigt der BDD-Reiter das abgeleitete BDD. */

const originalElementFromPoint = document.elementFromPoint
afterEach(() => {
  document.elementFromPoint = originalElementFromPoint
  vi.restoreAllMocks()
})

const button = (name: string) => screen.getByRole('button', { name })

function connect(fromLabel: string, toLabel: string) {
  document.elementFromPoint = () => button('Eingang ' + toLabel)
  fireEvent.pointerDown(button('Ausgang ' + fromLabel), { button: 0, clientX: 10, clientY: 10 })
  fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
}

describe('BDD aus dem Zuverlässigkeitsdiagramm über die Oberfläche (#84)', () => {
  it('Serie aus zwei Blöcken ergibt ein BDD mit beiden Komponenten, 0 und 1', () => {
    const confirm = vi.spyOn(window, 'confirm')
    render(<App />)
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    fireEvent.doubleClick(screen.getByText('Block'))
    fireEvent.doubleClick(screen.getByText('Block'))
    connect('Block 1', 'Block 2')
    fireEvent.click(button('Binary Decision Diagram'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
    expect(button('Block 1 funktioniert nach Block 2')).toBeInTheDocument()
    expect(button('Block 1 ausgefallen nach 1')).toBeInTheDocument()
    expect(button('Block 2 funktioniert nach 0')).toBeInTheDocument()
    expect(button('Block 2 ausgefallen nach 1')).toBeInTheDocument()
    // Das abgeleitete BDD ist gültig: Zurückwechseln geht ohne Sperre und ohne Rückfrage.
    fireEvent.click(button('Zuverlässigkeitsdiagramm'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
  })
})
