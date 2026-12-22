import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import App from '../App'
import { createEmptyProject, type Project } from '../core'

/**
 * Linienführung im Editor (#94, Codex-Review PR #97): Eine lange Verbindung bleibt die
 * bisherige S-Kurve. Nur wenn diese einen fremden Block schneidet und die waagerechte
 * Führung mit Abbiegen vor dem Ziel nicht, wird umgeleitet. Selbst gezeichnete Diagramme
 * werden so nie schlechter.
 */

function project(foreign: { x: number; y: number }): Project {
  const result = createEmptyProject('Linien')
  result.components = Object.fromEntries(['Quelle', 'Fremd', 'Ziel'].map(name =>
    [name.toLowerCase(), { id: name.toLowerCase() as never, name, failureRate: 1e-4 }]))
  result.diagrams.zuverlaessigkeitsdiagramm = {
    nodes: Object.fromEntries(['quelle', 'fremd', 'ziel'].map(id => [id, { id: id as never, kind: 'BLOCK', componentRef: id as never }])),
    edges: [{ id: 'e1' as never, from: 'quelle' as never, to: 'ziel' as never }],
    layout: { quelle: { x: 0, y: 0 }, fremd: foreign, ziel: { x: 600, y: 180 } },
    provenance: { origin: 'authored', stale: false },
  }
  return result
}

async function open(value: Project) {
  const { container } = render(<App />)
  const text = JSON.stringify(value)
  const file = new File([text], 'linien.safety.json', { type: 'application/json' })
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) })
  fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
  await screen.findByRole('button', { name: 'Zuverlässigkeitsdiagramm' })
  fireEvent.click(screen.getByRole('button', { name: 'Zuverlässigkeitsdiagramm' }))
  const line = await screen.findByRole('button', { name: 'Quelle nach Ziel' })
  return line.querySelector('.rbd-line')!.getAttribute('d')!
}

describe('Linienführung langer Verbindungen im Editor (#94)', () => {
  it('bleibt die S-Kurve, wenn sie an einem fremden Block vorbeiführt (Codex-Fall)', async () => {
    expect(await open(project({ x: 350, y: 0 }))).not.toContain(' L ')
  })

  it('führt waagerecht und biegt vor dem Ziel ab, wenn die S-Kurve einen fremden Block schneidet', async () => {
    expect(await open(project({ x: 300, y: 80 }))).toContain(' L ')
  })
})
