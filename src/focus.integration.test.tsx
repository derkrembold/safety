import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import App from './App'
import { createEmptyProject, type Project } from './core'
import { deriveFromBdd } from './sync/bddToDiagrams'

/**
 * #128 über die Oberfläche, mit dem echten CSS aller Dateien: In jedem Editor wählt ein Klick
 * aus, ohne Rahmen; mit der Tastatur fokussiert erscheint der Rahmen aus #20, ohne dass eine
 * Editorregel ihn überschreibt.
 */
const css = Object.values(import.meta.glob('./**/*.css', { query: '?inline', import: 'default', eager: true }) as Record<string, string>)
beforeAll(() => {
  // Chromiums Standardrahmen für fokussierte SVG-Elemente (UA-Stylesheet), die Ursache von #128.
  // jsdom kennt ihn nicht. Er steht vor dem App-CSS und hat minimale Spezifität, damit jede
  // App-Regel ihn überstimmt, wie im Browser jede Autorenregel das UA-Stylesheet.
  const userAgent = document.createElement('style')
  userAgent.textContent = ':focus { outline: 5px auto rgb(238, 238, 238); }'
  document.head.append(userAgent)
  const style = document.createElement('style')
  // Variablen sind in jsdom nicht auflösbar; für den Test genügt eine feste Farbe.
  style.textContent = css.join('\n').replaceAll('var(--accent)', 'rgb(122, 162, 247)')
  document.head.append(style)
})
afterEach(() => { (document.activeElement as HTMLElement | null)?.blur() })

function project(): Project {
  const result = createEmptyProject('Fokus')
  result.components = {
    v: { id: 'v' as never, name: 'Ventil', failureRate: 2e-5 },
    p1: { id: 'p1' as never, name: 'Pumpe 1', failureRate: 1e-4 },
    p2: { id: 'p2' as never, name: 'Pumpe 2', failureRate: 3e-4 },
  } as never
  const edges: [string, string, string][] = [['a', 'low', 'b'], ['a', 'high', 'o'], ['b', 'low', 'z'], ['b', 'high', 'c'], ['c', 'low', 'z'], ['c', 'high', 'o']]
  result.diagrams.bdd = {
    nodes: {
      a: { id: 'a' as never, kind: 'BDD_NODE', componentRef: 'v' as never },
      b: { id: 'b' as never, kind: 'BDD_NODE', componentRef: 'p1' as never },
      c: { id: 'c' as never, kind: 'BDD_NODE', componentRef: 'p2' as never },
      z: { id: 'z' as never, kind: 'BDD_ZERO' },
      o: { id: 'o' as never, kind: 'BDD_ONE' },
    },
    edges: edges.map(([from, fromPort, to], i) => ({ id: ('e' + i) as never, from: from as never, to: to as never, fromPort, toPort: 'top' })),
    layout: { a: { x: 200, y: 0 }, b: { x: 100, y: 130 }, c: { x: 200, y: 260 }, z: { x: 50, y: 390 }, o: { x: 300, y: 390 } },
    provenance: { origin: 'authored', stale: false },
  }
  Object.assign(result.diagrams, deriveFromBdd(result.diagrams.bdd, result.components, {}))
  return result
}

async function openTab(tab: string) {
  const { container } = render(<App />)
  const text = JSON.stringify(project())
  const file = new File([text], 'fokus.safety.json', { type: 'application/json' })
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) })
  fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
  await screen.findAllByText('Pumpe 1')
  fireEvent.click(screen.getByRole('button', { name: tab }))
}

/**
 * Klick: ausgewählt, fokussiert, aber kein Rahmen. Danach Tastatur (Tab): sichtbarer Rahmen.
 * jsdom folgt dabei der Browser-Heuristik für `:focus-visible` (nach Zeigereingabe nicht,
 * nach Tastatureingabe schon). Geprüft wird die Kurzform `outline`, die jsdom nicht in
 * Einzelwerte auflöst.
 */
function expectClickWithoutFrameAndKeyboardWithFrame(element: Element, click: (element: Element) => void) {
  click(element)
  ;(element as HTMLElement).focus()
  expect(element).toHaveAttribute('aria-pressed', 'true')
  expect(document.activeElement).toBe(element)
  expect(element.matches(':focus-visible')).toBe(false)
  expect(getComputedStyle(element).outline).toBe('none')

  ;(element as HTMLElement).blur()
  fireEvent.keyDown(document.body, { key: 'Tab' })
  ;(element as HTMLElement).focus()
  expect(element.matches(':focus-visible')).toBe(true)
  expect(getComputedStyle(element).outline).toBe('2px solid rgb(122, 162, 247)')
}

const mouseClick = (element: Element) => {
  fireEvent.pointerDown(element, { button: 0, clientX: 1, clientY: 1 })
  fireEvent.mouseDown(element, { button: 0 })
  fireEvent.pointerUp(window, { clientX: 1, clientY: 1 })
  fireEvent.mouseUp(element, { button: 0 })
  fireEvent.click(element)
}

describe('Auswahl und Tastaturfokus in allen Editoren (#128)', () => {
  it('Fehlerbaum: Element', async () => {
    await openTab('Fehlerbaumanalyse')
    expectClickWithoutFrameAndKeyboardWithFrame(screen.getByRole('button', { name: 'Element UND 1 auswählen' }), mouseClick)
  })

  it('Zuverlässigkeitsdiagramm: Verbindung', async () => {
    await openTab('Zuverlässigkeitsdiagramm')
    expectClickWithoutFrameAndKeyboardWithFrame(screen.getByRole('button', { name: 'Anfang nach Ventil' }), mouseClick)
  })

  it('BDD: Verbindung', async () => {
    await openTab('Binary Decision Diagram')
    expectClickWithoutFrameAndKeyboardWithFrame(screen.getByRole('button', { name: 'Ventil ausgefallen nach 1' }), mouseClick)
  })
})
