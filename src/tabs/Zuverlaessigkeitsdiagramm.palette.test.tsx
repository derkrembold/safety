import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import App from '../App'

/**
 * Blockpalette wie die Elementauswahl im Fehlerbaum (#90): dieselben Klassen
 * (`.ft-side-column`, `.ft-sidebar`, `.ft-sidebar-item`), Einfügen per Doppelklick oder
 * Ziehen, Hinweise als Tooltip, Meldungen als `.ft-notice`. jsdom wendet keine Stylesheets
 * an; geprüft wird deshalb der Aufbau, das Aussehen selbst im echten Browser.
 */

const originalElementFromPoint = document.elementFromPoint
afterEach(() => {
  document.elementFromPoint = originalElementFromPoint
  vi.useRealTimers()
})

const button = (name: string) => screen.getByRole('button', { name })
const palette = () => screen.getByRole('complementary', { name: 'Blockpalette' })
const item = (label: string) => within(palette()).getByText(label).closest('.ft-sidebar-item') as HTMLElement

function open() {
  render(<App />)
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
}

describe('Blockpalette wie im Fehlerbaum (#90)', () => {
  it('hat denselben Aufbau wie die Fehlerbaum-Seitenleiste', () => {
    open()
    expect(palette()).toHaveClass('ft-sidebar')
    expect(palette().parentElement).toHaveClass('ft-side-column')
    for (const label of ['Anfang', 'Block', 'Ende']) {
      expect(item(label)).toHaveAttribute('draggable', 'true')
      expect(item(label).querySelector('svg .glyph')).toBeInTheDocument()
      expect(item(label).title).toMatch(/^In das Feld ziehen oder doppelklicken/)
    }
    // Keine Schaltflächen und keine Hinweistexte mehr in der Palette, wie im Fehlerbaum.
    expect(within(palette()).queryAllByRole('button')).toHaveLength(0)
    expect(palette().querySelectorAll('p')).toHaveLength(0)
  })

  it('fügt erst per Doppelklick ein, nicht schon per Klick', () => {
    open()
    fireEvent.click(item('Block'))
    expect(screen.queryByRole('button', { name: 'Block 1' })).not.toBeInTheDocument()
    fireEvent.doubleClick(item('Block'))
    expect(button('Block 1')).toBeInTheDocument()
  })

  it('stellt die Parameter-Panels unter die Palette, nicht hinein', () => {
    open()
    fireEvent.doubleClick(item('Block'))
    const komponente = screen.getByRole('form', { name: 'Komponenteneigenschaften' })
    expect(palette()).not.toContainElement(komponente)
    expect(palette().parentElement).toContainElement(komponente)
  })

  it('zeigt bei leerer Fläche denselben Hinweis wie der Fehlerbaum', () => {
    open()
    expect(screen.getByText('Blöcke aus der Seitenleiste in dieses Feld ziehen.')).toHaveClass('ft-empty')
    fireEvent.doubleClick(item('Block'))
    expect(screen.queryByText('Blöcke aus der Seitenleiste in dieses Feld ziehen.')).not.toBeInTheDocument()
  })

  it('zeigt Meldungen als ft-notice, die nach 4 Sekunden verschwinden', () => {
    vi.useFakeTimers()
    open()
    fireEvent.doubleClick(item('Block'))
    fireEvent.doubleClick(item('Block'))
    const out = button('Ausgang Block 1')
    fireEvent.pointerDown(out, { button: 0, clientX: 10, clientY: 10 })
    document.elementFromPoint = () => button('Ausgang Block 2')
    fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
    const notice = screen.getByText('Ein Ausgang kann nur mit einem Eingang verbunden werden.')
    expect(notice).toHaveClass('ft-notice')
    expect(notice).toHaveAttribute('role', 'status')
    expect(notice).toHaveTextContent('Ein Ausgang kann nur mit einem Eingang verbunden werden.')
    act(() => { vi.advanceTimersByTime(4000) })
    expect(screen.queryByText('Ein Ausgang kann nur mit einem Eingang verbunden werden.')).not.toBeInTheDocument()
  })
})
