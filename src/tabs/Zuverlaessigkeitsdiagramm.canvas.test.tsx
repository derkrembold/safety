import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import App from '../App'

/**
 * Wachsende, scrollbare Zeichenfläche für das Zuverlässigkeitsdiagramm (#56) -- dieselbe,
 * im Fehlerbaum bereits gehärtete Lösung aus `geometry.ts` (#22/#34/#48/#49), hier über
 * die Blockpalette statt direkten Modellzugriff ausgelöst (`Zuverlaessigkeitsdiagramm.tsx`
 * hat anders als `FehlerbaumEditor.tsx` kein eigenständiges, von außen übergebenes
 * Modellobjekt). `screen.getByLabelText('Diagrammfläche')` ist die gewachsene Fläche
 * selbst (Gegenstück zu `.ft-surface`), ihr `.parentElement` der rollende Außenrahmen
 * (Gegenstück zum `region`-Element `.ft-canvas`).
 */
describe('Wachsende Zeichenfläche (#56)', () => {
  function mockCanvasSize(width: number, height: number) {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height)
    // getBoundingClientRect() statt clientWidth/clientHeight als Viewport-Quelle (siehe
    // Kommentar an der Messung in Zuverlaessigkeitsdiagramm.tsx) -- +2 für den 1px-Rahmen
    // auf jeder Seite von `.rbd-scroll`, den die Messung wieder abzieht.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: width + 2, height: height + 2, top: 0, left: 0,
      right: width + 2, bottom: height + 2, x: 0, y: 0, toJSON: () => ({}),
    })
  }
  afterEach(() => vi.restoreAllMocks())

  function open() {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
  }

  it('lässt sich von einem schwankenden clientWidth/clientHeight (Scrollbalken-An/Aus) nicht beeinflussen (wie Issue #48 im Fehlerbaum)', () => {
    mockCanvasSize(200, 200)
    open()
    const canvas = screen.getByLabelText('Diagrammfläche')
    const stable = { width: canvas.style.width, height: canvas.style.height }
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(184)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(185)
    fireEvent(window, new Event('resize'))
    expect(canvas.style.width).toBe(stable.width)
    expect(canvas.style.height).toBe(stable.height)
  })

  it('lernt die reale Scrollbalkenbreite und reserviert sie fortan auf der jeweils anderen Achse (wie Codex-Review PR #49 im Fehlerbaum)', () => {
    // Simuliert einen bereits vorhandenen horizontalen Scrollbalken: clientHeight ist um
    // dessen Breite (15px) kleiner als die stabile (scrollbalkenunabhängige) Höhe aus
    // getBoundingClientRect(). Ohne Lernen würde die Fläche trotzdem auf die volle Höhe
    // gesetzt, ein unnötiger zweiter (vertikaler) Scrollbalken entstünde.
    mockCanvasSize(800, 600)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(585)
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Block' })) // Block 1 @ (32,32)
    const block1 = screen.getByRole('button', { name: 'Block 1' })
    fireEvent.pointerDown(block1, { button: 0, clientX: 32, clientY: 32 })
    fireEvent.pointerMove(window, { clientX: 2032, clientY: 32 }) // weit nach rechts: nur die Breite läuft über.
    fireEvent.pointerUp(window, { clientX: 2032, clientY: 32 })
    const canvas = screen.getByLabelText('Diagrammfläche')
    expect(parseFloat(canvas.style.height)).toBe(600 - 15)
  })

  it('erweitert die Fläche statt einen Block am Viewportrand zu begrenzen', () => {
    mockCanvasSize(200, 200)
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Block' })) // Block 1 @ (32,32)
    const block1 = screen.getByRole('button', { name: 'Block 1' })
    fireEvent.pointerDown(block1, { button: 0, clientX: 50, clientY: 50 })
    fireEvent.pointerMove(window, { clientX: 900, clientY: 900 })
    fireEvent.pointerUp(window, { clientX: 900, clientY: 900 })
    // Greifpunkt-Delta 850/850 ab (32,32) -> Modell (882,882); Darstellung trägt
    // zusätzlich die 24px Polsterung (Ursprung bleibt (0,0), da nichts negativ wird).
    expect(block1.parentElement).toHaveStyle({ left: '906px', top: '906px' })
    const canvas = screen.getByLabelText('Diagrammfläche')
    expect(parseFloat(canvas.style.width)).toBeGreaterThan(882 + 144)
    expect(parseFloat(canvas.style.height)).toBeGreaterThan(882 + 52)
  })

  it('erweitert die Fläche auch für einen einzigen, weit negativ gezogenen Block (live gefundene Regression im Fehlerbaum, #34)', () => {
    // Mit nur einem Block ist er gleichzeitig linkes/oberes UND rechtes/unteres Extremum;
    // ohne Anker bei 0 auf der rechten/unteren Seite hebt sich seine eigene Verschiebung
    // gegen die Ursprungsverschiebung auf, und die Fläche wächst nie.
    mockCanvasSize(200, 200)
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Block' })) // Block 1 @ (32,32)
    const block1 = screen.getByRole('button', { name: 'Block 1' })
    fireEvent.pointerDown(block1, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(window, { clientX: -700, clientY: -700 })
    fireEvent.pointerUp(window, { clientX: -700, clientY: -700 })
    // Delta -800/-800 ab (32,32) -> Modell (-768,-768); der Block bleibt sichtbar, genau
    // an der Polsterungsgrenze (24px), statt negativ und damit unsichtbar zu werden.
    expect(block1.parentElement).toHaveStyle({ left: '24px', top: '24px' })
    const canvas = screen.getByLabelText('Diagrammfläche')
    expect(parseFloat(canvas.style.width)).toBeGreaterThan(400)
    expect(parseFloat(canvas.style.height)).toBeGreaterThan(400)
  })

  it('erweitert die Fläche über den linken/oberen Rand hinaus und gleicht den Scrollversatz aus', () => {
    mockCanvasSize(200, 200)
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Block' })) // Block 1 @ (32,32)
    fireEvent.click(screen.getByRole('button', { name: 'Block' })) // Block 2 @ (222,32), bleibt als Anker stehen.
    const block1 = screen.getByRole('button', { name: 'Block 1' })
    fireEvent.pointerDown(block1, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(window, { clientX: -700, clientY: -700 })
    fireEvent.pointerUp(window, { clientX: -700, clientY: -700 })
    // Delta -800/-800 -> Block 1 bei (-768,-768); Block 2 bleibt unverändert bei (222,32).
    const scroll = screen.getByLabelText('Diagrammfläche').parentElement!
    // Der Viewport bleibt visuell stabil: die Scrollposition gleicht den neuen Ursprung aus.
    expect(scroll.scrollLeft).toBe(768)
    expect(scroll.scrollTop).toBe(768)
    const canvas = screen.getByLabelText('Diagrammfläche')
    // right = max(0, -768+144, 222+144) = 366; contentW = 366 - (-768) + 48 = 1182.
    // bottom = max(0, -768+52, 32+52) = 84; contentH = 84 - (-768) + 48 = 900.
    expect(canvas.style.width).toBe('1182px')
    expect(canvas.style.height).toBe('900px')
  })

  it('nimmt rückwärts laufende Verbindungskurven vollständig in die Fläche auf (Codex-Review PR #81)', () => {
    mockCanvasSize(200, 200)
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Block' })) // Block 1 @ (32,32)
    fireEvent.click(screen.getByRole('button', { name: 'Block' })) // Block 2 @ (222,32)
    // Block 2 -> Block 1: vom rechten Ausgang (x=366) zum linken Eingang (x=32).
    const original = document.elementFromPoint
    document.elementFromPoint = () => screen.getByRole('button', { name: 'Eingang Block 1' })
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Ausgang Block 2' }), { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 20 })
    document.elementFromPoint = original
    const d = document.querySelector('.rbd-line:not(.pending)')!.getAttribute('d')!
    const numbers = d.match(/-?\d+(\.\d+)?/g)!.map(Number)
    const xs = numbers.filter((_, i) => i % 2 === 0), ys = numbers.filter((_, i) => i % 2 === 1)
    const canvas = screen.getByLabelText('Diagrammfläche')
    const w = parseFloat(canvas.style.width), h = parseFloat(canvas.style.height)
    // bend = 167 -> Kontrollpunkte von x=-135 bis x=533; Ursprung -135, Breite 533+135+48.
    expect(w).toBe(716)
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...xs)).toBeLessThanOrEqual(w)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...ys)).toBeLessThanOrEqual(h)
  })

  it('springt beim Weiterziehen nach einer Ursprungsverschiebung nicht zurück (wie Codex-Regression PR #35 im Fehlerbaum)', () => {
    mockCanvasSize(200, 200)
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Block' })) // Block 1 @ (32,32)
    fireEvent.click(screen.getByRole('button', { name: 'Block' })) // Block 2 @ (222,32)
    const canvas = screen.getByLabelText('Diagrammfläche')
    const scroll = canvas.parentElement!
    // Das Surface-Rechteck hängt im Browser vom aktuellen Scrollversatz ab.
    vi.spyOn(canvas, 'getBoundingClientRect').mockImplementation(() => ({
      left: -scroll.scrollLeft, top: -scroll.scrollTop,
      x: -scroll.scrollLeft, y: -scroll.scrollTop,
      width: 1000, height: 1000,
      right: 1000 - scroll.scrollLeft, bottom: 1000 - scroll.scrollTop,
      toJSON: () => ({}),
    }))
    const block1 = screen.getByRole('button', { name: 'Block 1' })
    fireEvent.pointerDown(block1, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(window, { clientX: 0, clientY: 0 })
    // Delta -100/-100 ab (32,32) -> Modell (-68,-68); Darstellung bei der Polsterungsgrenze.
    expect(block1.parentElement).toHaveStyle({ left: '24px', top: '24px' })
    expect(scroll.scrollLeft).toBe(68)
    // Gleiche Zeigerposition wie eben, aber nach der Ursprungsverschiebung: darf nicht
    // nochmals um denselben Betrag springen, weil das gescrollte Surface-Rechteck UND der
    // aktuelle Ursprung (nicht ein veralteter) gemeinsam genau das wieder ausgleichen.
    fireEvent.pointerMove(window, { clientX: 0, clientY: 0 })
    expect(block1.parentElement).toHaveStyle({ left: '24px', top: '24px' })
    fireEvent.pointerUp(window, { clientX: 0, clientY: 0 })
    expect(block1.parentElement).toHaveStyle({ left: '24px', top: '24px' })
  })
})
