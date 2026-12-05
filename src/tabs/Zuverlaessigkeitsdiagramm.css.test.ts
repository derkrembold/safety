import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

// jsdom in diesem Projekt wendet importierte Stylesheets nicht an (getComputedStyle
// liefert selbst für die bestehende 1px-border nur den Initialwert) -- ein Test auf den
// berechneten Stil wäre daher wirkungslos. Stattdessen wird der tatsächliche CSS-Quelltext
// geprüft, um die Grundfarbe von Blockrahmen und Verbindungslinien gegen eine Regression
// abzusichern (#69). Echte visuelle Verifikation erfolgt wie bei #42 durch Codex/Chromium.
const css = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'Zuverlaessigkeitsdiagramm.css'),
  'utf-8',
)

it('gives the block the same base border color as a Fehlerbaum element (#69)', () => {
  expect(css).toMatch(/\.rbd \.rbd-block\s*\{[^}]*border-color:\s*var\(--text-h\)/)
})

it('gives connection lines the same base stroke color as a Fehlerbaum connection (#69)', () => {
  expect(css).toMatch(/\.rbd-line\s*\{[^}]*stroke:\s*var\(--text-h\)/)
})

it('keeps the accent-colored selection/candidate highlight unchanged', () => {
  expect(css).toMatch(/\.rbd button\[aria-pressed=true]\s*\{[^}]*border-color:\s*var\(--accent-strong\)/)
  expect(css).toMatch(/\.rbd-lines g\[aria-pressed=true] \.rbd-line,\s*\.rbd-lines g:focus \.rbd-line\s*\{[^}]*stroke:\s*var\(--accent-strong\)/)
})
