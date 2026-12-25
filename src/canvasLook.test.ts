import { describe, expect, it } from 'vitest'
import faultTreeCss from './fehlerbaum/FehlerbaumEditor.css?inline'
import rbdCss from './tabs/Zuverlaessigkeitsdiagramm.css?inline'

/**
 * #136: Das Elementfeld sieht in allen drei Editoren gleich aus. RBD und BDD teilen sich
 * `.rbd-scroll`/`.rbd-canvas`, der Fehlerbaum hat eigene Regeln (`.ft-canvas-frame`,
 * `.ft-canvas`, `.ft-surface`), die hier gegen die des RBD geprüft werden.
 */
function rule(css: string, selector: string): string {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const match = new RegExp(`(?:^|})\\s*${selector.replace(/[.]/g, '\\.')}\\s*\\{([^}]*)\\}`).exec(plain)
  if (!match) throw new Error(`Regel ${selector} nicht gefunden`)
  return match[1]!
}
const value = (css: string, selector: string, property: string) =>
  new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+);`).exec(rule(css, selector))?.[1]?.trim()

describe('Elementfeld wie RBD und BDD (#136)', () => {
  it('gleiche Höhe', () => {
    expect(value(faultTreeCss, '.ft-canvas-frame', 'height')).toBe(value(rbdCss, '.rbd-scroll', 'height'))
  })

  it('gleicher dunkler Hintergrund, gleiches Punktraster, gleicher Rahmen', () => {
    const rbdBackground = value(rbdCss, '.rbd-canvas', 'background')!
    expect(rbdBackground).toContain('var(--bg-sunken)')
    expect(value(faultTreeCss, '.ft-canvas', 'background-color')).toBe('var(--bg-sunken)')
    expect(rbdBackground).toContain('20px 20px')
    expect(value(faultTreeCss, '.ft-surface', 'background-size')).toBe('20px 20px')
    expect(value(faultTreeCss, '.ft-canvas', 'border-radius')).toBe(/border-radius:\s*([^;]+);/.exec(rule(rbdCss, '.rbd-scroll'))![1]!.trim())
  })
})
