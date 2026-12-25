import { beforeAll, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import App from './App'

/**
 * #138 über die Oberfläche, mit dem echten CSS aller Dateien: In allen drei Editoren gibt es
 * die Überschrift nur für Screenreader, und ausgegraute Knöpfe haben denselben gestrichelten
 * Rahmen.
 */
const files = import.meta.glob('./**/*.css', { query: '?inline', import: 'default', eager: true }) as Record<string, string>
beforeAll(() => {
  // Reihenfolge wie in der App: index.css zuerst (main.tsx), danach die Dateien der Editoren.
  const style = document.createElement('style')
  style.textContent = [files['./index.css']!, ...Object.entries(files).filter(([path]) => path !== './index.css').map(([, css]) => css)].join('\n')
  document.head.append(style)
})

const editors = [
  { tab: 'Fehlerbaumanalyse', heading: 'Fehlerbaumanalyse' },
  { tab: 'Zuverlässigkeitsdiagramm', heading: 'Zuverlässigkeitsdiagramm' },
  { tab: 'Binary Decision Diagram', heading: 'Binary Decision Diagram' },
]

const props = ['border-top-style', 'border-top-width', 'border-top-color', 'border-radius', 'background-color', 'color', 'padding-top', 'padding-left', 'opacity', 'cursor'] as const
function buttonLook(tab: string) {
  const { unmount } = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: tab }))
  const style = getComputedStyle(screen.getByRole('button', { name: 'Übernehmen' }))
  const look = Object.fromEntries(props.map(prop => [prop, style.getPropertyValue(prop)]))
  unmount()
  return look
}

describe('Look and Feel in allen drei Editoren gleich (#138)', () => {
  it('ausgegraute Knöpfe der Projektparameter sehen überall gleich aus, nicht wie der Browser-Standard', () => {
    const [faultTree, rbd, bdd] = editors.map(({ tab }) => buttonLook(tab))
    expect(faultTree!['border-top-style']).toBe('dashed')
    expect(faultTree!['background-color']).not.toBe('')
    expect(rbd).toEqual(faultTree)
    expect(bdd).toEqual(faultTree)
  })

  it.each(editors)('$tab: Überschrift nur für Screenreader, ausgegraute Knöpfe gestrichelt', ({ tab, heading }) => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: tab }))
    const title = screen.getByRole('heading', { level: 2, name: heading })
    expect(title).toHaveClass('visually-hidden')
    expect(getComputedStyle(title).position).toBe('absolute')
    expect(getComputedStyle(title).overflow).toBe('hidden')
    const apply = screen.getByRole('button', { name: 'Übernehmen' })
    expect(apply).toBeDisabled()
    expect(getComputedStyle(apply).borderTopStyle).toBe('dashed')
  })
})
