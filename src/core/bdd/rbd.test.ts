import { describe, expect, it } from 'vitest'
import { addEdge, addNode, emptyDiagram } from '../diagram'
import { asComponentId, asEdgeId, asNodeId } from '../ids'
import { SENSOR, VALVE_A, VALVE_B, component } from '../fixtures'
import type { ComponentRegistry } from '../registry'
import { bddFailureProbability } from './probability'
import { buildBddFromRbdDiagram } from './rbd'

function block(id: string, componentId = id) {
  return { id: asNodeId(id), kind: 'BLOCK', componentRef: asComponentId(componentId) }
}

describe('buildBddFromRbdDiagram', () => {
  it('ORs failures of blocks in series, following the flow direction (start -> end)', () => {
    let diagram = emptyDiagram()
    diagram = addNode(diagram, block('a'), { x: 0, y: 0 })
    diagram = addNode(diagram, block('b'), { x: 0, y: 0 })
    diagram = addEdge(diagram, { id: asEdgeId('e1'), from: asNodeId('a'), to: asNodeId('b') })
    const registry: ComponentRegistry = {
      a: component(asComponentId('a'), 'A', 0),
      b: component(asComponentId('b'), 'B', 0),
    }
    const bdd = buildBddFromRbdDiagram(diagram, registry)
    const [pa, pb] = [0.1, 0.2]
    const probabilities = new Map([[asComponentId('a'), pa], [asComponentId('b'), pb]])
    expect(bddFailureProbability(bdd, probabilities)).toBeCloseTo(1 - (1 - pa) * (1 - pb), 14)
  })

  it('ANDs failures of a diamond (series -> parallel -> series), not naive independent branches', () => {
    // a -> b -> d
    // a -> c -> d
    let diagram = emptyDiagram()
    for (const id of ['a', 'b', 'c', 'd']) diagram = addNode(diagram, block(id), { x: 0, y: 0 })
    diagram = addEdge(diagram, { id: asEdgeId('ab'), from: asNodeId('a'), to: asNodeId('b') })
    diagram = addEdge(diagram, { id: asEdgeId('ac'), from: asNodeId('a'), to: asNodeId('c') })
    diagram = addEdge(diagram, { id: asEdgeId('bd'), from: asNodeId('b'), to: asNodeId('d') })
    diagram = addEdge(diagram, { id: asEdgeId('cd'), from: asNodeId('c'), to: asNodeId('d') })
    const registry: ComponentRegistry = Object.fromEntries(
      ['a', 'b', 'c', 'd'].map(id => [id, component(asComponentId(id), id.toUpperCase(), 0)]),
    )
    const bdd = buildBddFromRbdDiagram(diagram, registry)
    const [a, b, c, d] = [0.1, 0.2, 0.3, 0.4]
    const probabilities = new Map([
      [asComponentId('a'), a], [asComponentId('b'), b], [asComponentId('c'), c], [asComponentId('d'), d],
    ])
    // failed = (a-fails OR b-fails OR d-fails) AND (a-fails OR c-fails OR d-fails)
    //        = a-fails OR d-fails OR (b-fails AND c-fails)        [set identity]
    // a, d and (b AND c) depend on disjoint, independent components, so they combine
    // independently even though the two original clauses are not independent of one another.
    const expected = 1 - (1 - a) * (1 - d) * (1 - b * c)
    expect(bddFailureProbability(bdd, probabilities)).toBeCloseTo(expected, 14)
  })

  it('treats a shared component used on both parallel branches as one identity, not two independent copies', () => {
    // a -> x -> d
    // a -> x2 -> d   (x2 references the SAME component identity as x)
    let diagram = emptyDiagram()
    diagram = addNode(diagram, block('a'), { x: 0, y: 0 })
    diagram = addNode(diagram, block('x'), { x: 0, y: 0 })
    diagram = addNode(diagram, block('x2', 'x'), { x: 0, y: 0 })
    diagram = addNode(diagram, block('d'), { x: 0, y: 0 })
    diagram = addEdge(diagram, { id: asEdgeId('ax'), from: asNodeId('a'), to: asNodeId('x') })
    diagram = addEdge(diagram, { id: asEdgeId('ax2'), from: asNodeId('a'), to: asNodeId('x2') })
    diagram = addEdge(diagram, { id: asEdgeId('xd'), from: asNodeId('x'), to: asNodeId('d') })
    diagram = addEdge(diagram, { id: asEdgeId('x2d'), from: asNodeId('x2'), to: asNodeId('d') })
    const registry: ComponentRegistry = {
      a: component(asComponentId('a'), 'A', 0),
      x: component(asComponentId('x'), 'X', 0),
      d: component(asComponentId('d'), 'D', 0),
    }
    const bdd = buildBddFromRbdDiagram(diagram, registry)
    const [a, x, d] = [0.1, 0.3, 0.4]
    const probabilities = new Map([[asComponentId('a'), a], [asComponentId('x'), x], [asComponentId('d'), d]])
    // Both "parallel" legs are the same physical identity, so the structure is really
    // just a -> x -> d in series -- the redundancy is a no-op, not an independent 1oo2.
    expect(bddFailureProbability(bdd, probabilities)).toBeCloseTo(1 - (1 - a) * (1 - x) * (1 - d), 14)
  })

  it('reduces to a single component for a diagram with one unconnected block', () => {
    const diagram = addNode(emptyDiagram(), block('solo'), { x: 0, y: 0 })
    const registry: ComponentRegistry = { solo: component(asComponentId('solo'), 'Solo', 0) }
    const bdd = buildBddFromRbdDiagram(diagram, registry)
    expect(bddFailureProbability(bdd, new Map([[asComponentId('solo'), 0.42]]))).toBeCloseTo(0.42, 14)
  })

  it('rejects an empty diagram, multiple starts, a cycle, a dangling edge and an unknown component', () => {
    expect(() => buildBddFromRbdDiagram(emptyDiagram(), {})).toThrow(/leer/)

    let twoRoots = addNode(emptyDiagram(), block('a'), { x: 0, y: 0 })
    twoRoots = addNode(twoRoots, block('b'), { x: 0, y: 0 })
    expect(() => buildBddFromRbdDiagram(twoRoots, {
      a: component(asComponentId('a'), 'A', 0), b: component(asComponentId('b'), 'B', 0),
    })).toThrow(/root/)

    let cyclic = addNode(emptyDiagram(), block('a'), { x: 0, y: 0 })
    cyclic = addNode(cyclic, block('b'), { x: 0, y: 0 })
    cyclic = addEdge(cyclic, { id: asEdgeId('ab'), from: asNodeId('a'), to: asNodeId('b') })
    cyclic = addEdge(cyclic, { id: asEdgeId('ba'), from: asNodeId('b'), to: asNodeId('a') })
    expect(() => buildBddFromRbdDiagram(cyclic, {
      a: component(asComponentId('a'), 'A', 0), b: component(asComponentId('b'), 'B', 0),
    })).toThrow(/cycle/)

    let dangling = addNode(emptyDiagram(), block('a'), { x: 0, y: 0 })
    dangling = addEdge(dangling, { id: asEdgeId('ghost'), from: asNodeId('a'), to: asNodeId('nowhere') })
    expect(() => buildBddFromRbdDiagram(dangling, {
      a: component(asComponentId('a'), 'A', 0),
    })).toThrow(/do not exist/)

    const unknownRef = addNode(emptyDiagram(), block('a'), { x: 0, y: 0 })
    expect(() => buildBddFromRbdDiagram(unknownRef, {})).toThrow(/unknown component/)
  })

  it('rejects a diagram with more than one end block, instead of guessing a meaning for it', () => {
    // a -> b, a -> c; b and c never converge again, so there is no single end.
    let diagram = addNode(emptyDiagram(), block('a'), { x: 0, y: 0 })
    diagram = addNode(diagram, block('b'), { x: 0, y: 0 })
    diagram = addNode(diagram, block('c'), { x: 0, y: 0 })
    diagram = addEdge(diagram, { id: asEdgeId('ab'), from: asNodeId('a'), to: asNodeId('b') })
    diagram = addEdge(diagram, { id: asEdgeId('ac'), from: asNodeId('a'), to: asNodeId('c') })
    const registry: ComponentRegistry = {
      a: component(asComponentId('a'), 'A', 0), b: component(asComponentId('b'), 'B', 0), c: component(asComponentId('c'), 'C', 0),
    }
    expect(() => buildBddFromRbdDiagram(diagram, registry)).toThrow(/genau einen Endpunkt/)
  })

  it('stays fast and correct for many chained diamonds (Codex-Regression PR #78: was exponential in path count)', () => {
    // prev -> {b_i, c_i} -> next, chained k times, every block sharing one identity --
    // a naive full path enumeration produces 2^k paths from only 3k+1 blocks.
    const X = asComponentId('x')
    let diagram = addNode(emptyDiagram(), block('n0', 'x'), { x: 0, y: 0 })
    const k = 25
    for (let i = 1; i <= k; i++) {
      diagram = addNode(diagram, block(`b${i}`, 'x'), { x: 0, y: 0 })
      diagram = addNode(diagram, block(`c${i}`, 'x'), { x: 0, y: 0 })
      diagram = addNode(diagram, block(`n${i}`, 'x'), { x: 0, y: 0 })
      diagram = addEdge(diagram, { id: asEdgeId(`${i}-ab`), from: asNodeId(`n${i - 1}`), to: asNodeId(`b${i}`) })
      diagram = addEdge(diagram, { id: asEdgeId(`${i}-ac`), from: asNodeId(`n${i - 1}`), to: asNodeId(`c${i}`) })
      diagram = addEdge(diagram, { id: asEdgeId(`${i}-bd`), from: asNodeId(`b${i}`), to: asNodeId(`n${i}`) })
      diagram = addEdge(diagram, { id: asEdgeId(`${i}-cd`), from: asNodeId(`c${i}`), to: asNodeId(`n${i}`) })
    }
    const registry: ComponentRegistry = { x: component(X, 'X', 0) }
    const bdd = buildBddFromRbdDiagram(diagram, registry)
    // Every block is the very same identity, so the whole chain is logically just that
    // one component, regardless of how many diamonds it is wired through.
    expect(bdd.nodes.length).toBeLessThanOrEqual(3)
    expect(bddFailureProbability(bdd, new Map([[X, 0.37]]))).toBeCloseTo(0.37, 14)
  })

  it('still builds from the shared sensor/valve component identities for a non-trivial registry', () => {
    let diagram = emptyDiagram()
    diagram = addNode(diagram, block('sensor', SENSOR), { x: 0, y: 0 })
    diagram = addNode(diagram, block('valve-a', VALVE_A), { x: 0, y: 0 })
    diagram = addNode(diagram, block('valve-b', VALVE_B), { x: 0, y: 0 })
    diagram = addEdge(diagram, { id: asEdgeId('e1'), from: asNodeId('sensor'), to: asNodeId('valve-a') })
    diagram = addEdge(diagram, { id: asEdgeId('e2'), from: asNodeId('valve-a'), to: asNodeId('valve-b') })
    const registry: ComponentRegistry = {
      [SENSOR]: component(SENSOR, 'Sensor', 0),
      [VALVE_A]: component(VALVE_A, 'Valve A', 0),
      [VALVE_B]: component(VALVE_B, 'Valve B', 0),
    }
    const bdd = buildBddFromRbdDiagram(diagram, registry)
    const probabilities = new Map([[SENSOR, 0.1], [VALVE_A, 0.2], [VALVE_B, 0.3]])
    expect(bddFailureProbability(bdd, probabilities)).toBeCloseTo(1 - 0.9 * 0.8 * 0.7, 14)
  })
})
