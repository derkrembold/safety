import { describe, expect, it } from 'vitest'

/**
 * #128: Kein Rahmen beim Anklicken, sichtbarer Rahmen bei Tastaturfokus (#20).
 *
 * jsdom unterscheidet Maus- und Tastaturfokus nicht (`:focus-visible` trifft bei jedem Fokus
 * zu). Die Wirkung im Browser ist in docs/darstellung-127-128.md belegt. Hier wird geprüft,
 * dass die Regeln da sind und keine Editorregel sie überschreibt.
 */
const files = import.meta.glob('./**/*.css', { query: '?inline', import: 'default', eager: true }) as Record<string, string>

/** Alle Regeln aller CSS-Dateien als [Datei, Selektor, Deklarationen]. */
function rules(): [string, string, string][] {
  return Object.entries(files).flatMap(([file, css]) =>
    [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map(([, selector, body]) => [file, selector!.trim(), body!.trim()] as [string, string, string]))
}

describe('Fokusrahmen (#128)', () => {
  it('findet die CSS-Dateien', () => {
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['./index.css', './fehlerbaum/FehlerbaumEditor.css',
      './tabs/Zuverlaessigkeitsdiagramm.css', './tabs/Bdd.css']))
  })

  it('unterdrückt global den Rahmen bei Fokus per Mausklick', () => {
    expect(rules()).toContainEqual(['./index.css', ':focus:not(:focus-visible)', 'outline: none;'])
  })

  it('behält global den Rahmen bei Tastaturfokus (#20)', () => {
    const rule = rules().find(([file, selector]) => file === './index.css' && selector === ':focus-visible')
    expect(rule?.[2]).toMatch(/outline:\s*2px solid var\(--accent\)/)
  })

  it('keine Regel setzt bei bloßem Fokus einen Rahmen', () => {
    const offending = rules().filter(([, selector, body]) =>
      /outline(-style|-width|-color)?\s*:/.test(body) && !/outline:\s*none/.test(body) &&
      selector.split(',').some(part => /:focus(?!-visible|-within)/.test(part) && !/:not\(:focus-visible\)/.test(part)))
    expect(offending).toEqual([])
  })

  it('keine Regel schaltet den Tastaturrahmen ab', () => {
    const offending = rules().filter(([, selector, body]) =>
      /:focus-visible/.test(selector.replace(/:not\(:focus-visible\)/g, '')) && /outline(-style)?:\s*none/.test(body))
    expect(offending).toEqual([])
  })
})
