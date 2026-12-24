import { describe, expect, it } from 'vitest'
import css from './index.css?inline'

/**
 * #128: Kein Rahmen beim Anklicken. jsdom kennt `:focus-visible` nicht, die Wirkung ist deshalb
 * im echten Chromium geprüft (docs/fokusrahmen.md). Dieser Test hält die beiden Regeln fest.
 */
describe('Fokusrahmen (#128)', () => {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '')

  it('unterdrückt den Rahmen bei Fokus per Mausklick', () => {
    expect(rules).toMatch(/:focus:not\(:focus-visible\)\s*\{\s*outline:\s*none;?\s*\}/)
  })

  it('behält den Rahmen bei Tastaturfokus (#20)', () => {
    expect(rules).toMatch(/(^|\n):focus-visible\s*\{\s*outline:\s*2px solid var\(--accent\);/)
  })
})
