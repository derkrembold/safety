import { describe, it, expect } from 'vitest'
import { sharedSensorProject, SENSOR, VALVE_A, VALVE_B, component } from '../core/fixtures'
import { addEdge, addNode, createEmptyProject, emptyDiagram, putProjectComponent, setDiagram, asComponentId, asEdgeId, asNodeId, type Project } from '../core'
import { buildBdd } from '../core/bdd'
import { minimalCutSets } from '../core/bdd/cutSets'
import { calculateResults, silBand, resultsKey, formatValue } from './results'

/** Fügt eine Sonde (#45) zwischen TOP und `n-and-a` ein, ohne sonst etwas zu ändern. */
function withProbeAtAndA(project: Project): Project {
  const diagram = project.diagrams.fehlerbaum!
  const withNode = { ...diagram, nodes: { ...diagram.nodes, 'probe-1': { id: asNodeId('probe-1'), kind: 'probe' } } }
  const rewired = {
    ...withNode,
    edges: [
      ...withNode.edges.map((edge) =>
        edge.from === asNodeId('n-top') && edge.to === asNodeId('n-and-a')
          ? { ...edge, to: asNodeId('probe-1') }
          : edge,
      ),
      { id: asEdgeId('probe-edge'), from: asNodeId('probe-1'), to: asNodeId('n-and-a') },
    ],
  }
  return { ...project, diagrams: { ...project.diagrams, fehlerbaum: rewired } }
}

describe('Kommentarblöcke (#24) und Ergebnisse', () => {
  const note = { id: 'a-1', text: 'Annahme', position: { x: 0, y: 400 } }
  it('liefert mit und ohne Kommentar identische Ergebnisse und denselben Ergebnis-Schlüssel', () => {
    const plain = sharedSensorProject()
    const commented = { ...plain, diagrams: { ...plain.diagrams,
      fehlerbaum: { ...plain.diagrams.fehlerbaum!, annotations: { [note.id]: note } } } }
    expect(calculateResults(commented)).toEqual(calculateResults(plain))
    expect(resultsKey(commented)).toBe(resultsKey(plain))
  })
  it('behandelt eine reine Kommentarseite als leeren Fehlerbaum', () => {
    const project = createEmptyProject('Nur Kommentar')
    project.diagrams.fehlerbaum = { nodes: {}, edges: [], layout: {}, annotations: { [note.id]: note },
      provenance: { origin: 'authored', stale: false } }
    expect(() => calculateResults(project)).toThrow('Der Fehlerbaum ist leer')
  })
})

describe('fault tree results', () => {
  it('keeps shared identities in probabilities, cut sets and the component table', () => {
    const p = sharedSensorProject(), r = calculateResults(p), t = p.parameters.missionTimeHours
    const q = (id: typeof SENSOR) => -Math.expm1(-p.components[id].failureRate*t)
    expect(r.failure.value).toBeCloseTo(q(SENSOR)*(q(VALVE_A)+q(VALVE_B)-q(VALVE_A)*q(VALVE_B)),14)
    expect(r.components).toHaveLength(3)
    expect(r.cutSets.map(s => [...s].sort())).toEqual([[SENSOR,VALVE_A].sort(),[SENSOR,VALVE_B].sort()])
    const sensor = r.components.find(c => c.component.id === SENSOR)!
    expect(sensor.failure.value).toBeCloseTo(q(SENSOR),14)
    expect(sensor.availability.value).toBeCloseTo(.1/(.1+1e-5),14)
    expect(sensor.unavailability.value).toBeCloseTo(1e-5/(.1+1e-5),14)
  })
  it.each(['and','or'] as const)('calculates simple %s gates, including system PFD integration', kind => {
    const p = sharedSensorProject(), diagram = p.diagrams.fehlerbaum!
    const nodes = Object.fromEntries(Object.entries(diagram.nodes).filter(([id]) => ['n-top','n-sensor-1','n-sensor-2'].includes(id)).map(([id,n]) => [id,id==='n-top'?{...n,kind}:n]))
    // Two occurrences of the same identity must reduce to a single component.
    const edges = diagram.edges.slice(0,2).map((e,i) => ({...e,to: nodes[i===0?'n-sensor-1':'n-sensor-2'].id}))
    p.diagrams.fehlerbaum = {...diagram,nodes,edges}
    const r = calculateResults(p)
    expect(r.cutSets).toEqual([[SENSOR]])
    expect(r.pfd.value).toBeCloseTo(1e-5*p.parameters.testIntervalHours/2,14)
    expect(r.components).toHaveLength(1)
    // Replace second occurrence with a distinct component: AND integral differs from product of means.
    nodes['n-sensor-2'] = {...nodes['n-sensor-2'],componentRef:VALVE_A}
    const second = calculateResults(p), a = 1e-5*p.parameters.testIntervalHours, b = 2e-5*p.parameters.testIntervalHours
    expect(second.pfd.value).toBeCloseTo(kind==='and' ? a*b/3 : (a+b)/2-a*b/3,14)
    expect(second.cutSets).toHaveLength(kind==='and' ? 1 : 2)
  })
  it('absorbs nonminimal supersets and duplicate MCS', () => {
    const a = asComponentId('a'), b = asComponentId('b')
    const av = {kind:'var' as const,component:a}, bv = {kind:'var' as const,component:b}
    const bdd = buildBdd({kind:'or',children:[av,{kind:'and',children:[av,bv]},av]})
    expect(minimalCutSets(bdd)).toEqual([[a]])
    expect(() => minimalCutSets(bdd,0)).toThrow(/grenze/i)
  })
  it('missing/invalid repair rates block only availability', () => {
    const p = sharedSensorProject(); p.components = {...p.components,[SENSOR]:{...p.components[SENSOR],repairRate:undefined}}
    const r = calculateResults(p)
    expect(r.availability.error).toMatch(/Reparaturrate fehlt/)
    expect(r.unavailability.error).toMatch(/Reparaturrate fehlt/)
    expect(r.reliability.value).toBeGreaterThan(0)
    expect(r.pfd.value).toBeGreaterThan(0)
    expect(r.components[0].availability.error).toMatch(/Reparaturrate fehlt/)
  })
  it('rejects empty/invalid trees, unset rates and invalid parameters explicitly', () => {
    expect(() => calculateResults(createEmptyProject('empty'))).toThrow(/leer/)
    const p = sharedSensorProject(); p.diagrams.fehlerbaum = {...p.diagrams.fehlerbaum!,edges:[]}
    expect(() => calculateResults(p)).toThrow(/ungültig/)
    const other = sharedSensorProject(); other.components = {...other.components,[SENSOR]:{...other.components[SENSOR],failureRate:0}}
    expect(calculateResults(other).reliability.error).toMatch(/Ausfallrate/)
    other.parameters = {missionTimeHours:0,testIntervalHours:Infinity}
    expect(calculateResults(other).pfd.error).toBeDefined()
    expect(calculateResults(other).cutSets).toHaveLength(2)
  })
  it('binds results to rates, parameters and topology but ignores positions', () => {
    const p = sharedSensorProject(), key = resultsKey(p)
    p.diagrams.fehlerbaum = {...p.diagrams.fehlerbaum!,layout:{}}
    expect(resultsKey(p)).toBe(key)
    p.parameters = {...p.parameters,missionTimeHours:50}
    expect(resultsKey(p)).not.toBe(key)
  })
  it('retains tiny failure tails and reports numeric limits', () => {
    const p = sharedSensorProject()
    for (const [id,c] of Object.entries(p.components)) p.components = {...p.components,[id]:{...c,failureRate:1e-30}}
    expect(calculateResults(p).failure.value).toBeGreaterThan(0)
    expect(formatValue(1e-30)).toContain('e-30')
    p.parameters.testIntervalHours = Number.MAX_VALUE
    for (const [id,c] of Object.entries(p.components)) p.components = {...p.components,[id]:{...c,failureRate:100}}
    expect(calculateResults(p).pfd.error).toMatch(/overflows/)
  })
})
describe('Zwischenwert-Sonde (#45)', () => {
  it('zeigt F(t)/U des Teilbaums am Eingang, nicht des Gesamtsystems', () => {
    const p = withProbeAtAndA(sharedSensorProject()), t = p.parameters.missionTimeHours
    const r = calculateResults(p)
    const q = (id: typeof SENSOR) => -Math.expm1(-p.components[id].failureRate * t)
    const u = (id: typeof SENSOR) => { const c = p.components[id]; return c.failureRate / (c.failureRate + c.repairRate!) }
    // and-a = UND(Sensor, Valve A): Ausfall nur wenn beide ausfallen.
    expect(r.probes['probe-1'].failure.value).toBeCloseTo(q(SENSOR) * q(VALVE_A), 14)
    expect(r.probes['probe-1'].unavailability.value).toBeCloseTo(u(SENSOR) * u(VALVE_A), 14)
    // Deutlich vom Systemwert verschieden, sonst würde ein Vertauschen von Teilbaum und
    // TOP in der Implementierung durch diesen Test nicht auffallen.
    expect(r.probes['probe-1'].failure.value).not.toBeCloseTo(r.failure.value!, 3)
  })

  it('bleibt logisch wirkungslos: Systemwerte, MCS und Komponententabelle sind mit und ohne Sonde identisch', () => {
    const { probes: plainProbes, ...plainRest } = calculateResults(sharedSensorProject())
    const { probes: withProbeProbes, ...withoutProbes } = calculateResults(withProbeAtAndA(sharedSensorProject()))
    expect(withoutProbes).toEqual(plainRest)
    expect(plainProbes).toEqual({})
    expect(withProbeProbes['probe-1']).toBeDefined()
  })

  it('bezieht eine fehlende Reparaturrate nur auf die tatsächlich betroffenen Komponenten im Teilbaum', () => {
    const p = withProbeAtAndA(sharedSensorProject())
    // Valve B gehört zu and-b, nicht zum Teilbaum der Sonde (and-a) — ihr fehlt die
    // Reparaturrate nur für die Systemwerte, nicht für diese Sonde.
    p.components = { ...p.components, [VALVE_B]: { ...p.components[VALVE_B], repairRate: undefined } }
    const r = calculateResults(p)
    expect(r.availability.error).toMatch(/Reparaturrate fehlt/)
    expect(r.unavailability.error).toMatch(/Reparaturrate fehlt/)
    expect(r.probes['probe-1'].unavailability.error).toBeUndefined()
    expect(r.probes['probe-1'].unavailability.value).toBeGreaterThan(0)
  })

  it('meldet eine fehlende Reparaturrate einer Komponente im eigenen Teilbaum weiterhin an der Sonde', () => {
    const p = withProbeAtAndA(sharedSensorProject())
    p.components = { ...p.components, [VALVE_A]: { ...p.components[VALVE_A], repairRate: undefined } }
    const r = calculateResults(p)
    expect(r.probes['probe-1'].unavailability.error).toMatch(/Reparaturrate fehlt/)
    expect(r.probes['probe-1'].failure.value).toBeGreaterThan(0)
  })
})

describe('Zuverlässigkeitsdiagramm results (#57)', () => {
  const A = asComponentId('a'), B = asComponentId('b'), C = asComponentId('c'), D = asComponentId('d')
  /** a -> b -> d and a -> c -> d: a series->parallel->series diamond, flow-direction edges. */
  function diamondProject(shareBC: boolean): Project {
    let project = createEmptyProject('RBD')
    project = putProjectComponent(project, component(A, 'A', 1e-5, .1))
    project = putProjectComponent(project, component(B, 'B', 2e-5, .1))
    if (!shareBC) project = putProjectComponent(project, component(C, 'C', 3e-5, .1))
    project = putProjectComponent(project, component(D, 'D', 4e-5, .1))
    let diagram = emptyDiagram()
    diagram = addNode(diagram, { id: asNodeId('a'), kind: 'BLOCK', componentRef: A }, { x: 0, y: 0 })
    diagram = addNode(diagram, { id: asNodeId('b'), kind: 'BLOCK', componentRef: B }, { x: 0, y: 0 })
    diagram = addNode(diagram, { id: asNodeId('c'), kind: 'BLOCK', componentRef: shareBC ? B : C }, { x: 0, y: 0 })
    diagram = addNode(diagram, { id: asNodeId('d'), kind: 'BLOCK', componentRef: D }, { x: 0, y: 0 })
    diagram = addEdge(diagram, { id: asEdgeId('ab'), from: asNodeId('a'), to: asNodeId('b') })
    diagram = addEdge(diagram, { id: asEdgeId('ac'), from: asNodeId('a'), to: asNodeId('c') })
    diagram = addEdge(diagram, { id: asEdgeId('bd'), from: asNodeId('b'), to: asNodeId('d') })
    diagram = addEdge(diagram, { id: asEdgeId('cd'), from: asNodeId('c'), to: asNodeId('d') })
    return setDiagram(project, 'zuverlaessigkeitsdiagramm', diagram)
  }
  it('ANDs/ORs block failures by flow direction, not the fault-tree gate -> input convention', () => {
    const p = diamondProject(false), t = p.parameters.missionTimeHours
    const r = calculateResults(p, 'zuverlaessigkeitsdiagramm')
    const q = (id: typeof A) => -Math.expm1(-p.components[id].failureRate * t)
    const [a, b, c, d] = [A, B, C, D].map(q)
    // failed = a OR d OR (b AND c), see src/core/bdd/rbd.ts.
    expect(r.failure.value).toBeCloseTo(1 - (1 - a) * (1 - d) * (1 - b * c), 14)
    expect(r.reliability.value).toBeCloseTo(1 - r.failure.value!, 14)
    expect(r.components).toHaveLength(4)
    expect(r.cutSets.map(s => [...s].sort())).toEqual([[A], [D], [B, C].sort()])
  })
  it('treats a shared identity on both parallel branches as one component through the whole pipeline', () => {
    const shared = calculateResults(diamondProject(true), 'zuverlaessigkeitsdiagramm')
    const plainSeries = (() => {
      let project = createEmptyProject('Series')
      project = putProjectComponent(project, component(A, 'A', 1e-5, .1))
      project = putProjectComponent(project, component(B, 'B', 2e-5, .1))
      project = putProjectComponent(project, component(D, 'D', 4e-5, .1))
      let diagram = emptyDiagram()
      diagram = addNode(diagram, { id: asNodeId('a'), kind: 'BLOCK', componentRef: A }, { x: 0, y: 0 })
      diagram = addNode(diagram, { id: asNodeId('b'), kind: 'BLOCK', componentRef: B }, { x: 0, y: 0 })
      diagram = addNode(diagram, { id: asNodeId('d'), kind: 'BLOCK', componentRef: D }, { x: 0, y: 0 })
      diagram = addEdge(diagram, { id: asEdgeId('ab'), from: asNodeId('a'), to: asNodeId('b') })
      diagram = addEdge(diagram, { id: asEdgeId('bd'), from: asNodeId('b'), to: asNodeId('d') })
      return calculateResults(setDiagram(project, 'zuverlaessigkeitsdiagramm', diagram), 'zuverlaessigkeitsdiagramm')
    })()
    // The "parallel" b/c branch is really the same physical identity twice, so the
    // redundancy is a no-op: the diamond must compute exactly like a plain a -> b -> d
    // series, not like an independent 1oo2 between b and c.
    expect(shared.failure.value).toBeCloseTo(plainSeries.failure.value!, 14)
    expect(shared.components).toHaveLength(3)
    expect(shared.cutSets.map(s => [...s].sort())).toEqual([[A], [B], [D]])
  })
  it('rejects an empty Zuverlässigkeitsdiagramm with its own message, distinct from the fault tree', () => {
    expect(() => calculateResults(createEmptyProject('leer'), 'zuverlaessigkeitsdiagramm')).toThrow(/Zuverlässigkeitsdiagramm ist leer/)
    expect(() => calculateResults(createEmptyProject('leer'))).toThrow(/Fehlerbaum ist leer/)
  })
  it('rejects an invalid Zuverlässigkeitsdiagramm (dangling edge) with its own diagram label', () => {
    const p = diamondProject(false)
    const diagram = p.diagrams.zuverlaessigkeitsdiagramm!
    p.diagrams.zuverlaessigkeitsdiagramm = { ...diagram, edges: [...diagram.edges, { id: asEdgeId('ghost'), from: asNodeId('a'), to: asNodeId('nowhere') }] }
    expect(() => calculateResults(p, 'zuverlaessigkeitsdiagramm')).toThrow(/Zuverlässigkeitsdiagramm unvollständig oder ungültig/)
  })
  it('rejects a Zuverlässigkeitsdiagramm with an open branch (two ends) instead of computing an ambiguous result (Codex-Review PR #78)', () => {
    const p = diamondProject(false)
    const diagram = p.diagrams.zuverlaessigkeitsdiagramm!
    // a -> b, a -> c; drop d (and its edges) entirely, so b and c never converge again
    // and are each their own end, instead of leaving d behind as a second, disconnected
    // root (which NO_ROOT/MULTIPLE_ROOTS would catch first, masking the actual finding).
    const { d: _d, ...nodes } = diagram.nodes
    p.diagrams.zuverlaessigkeitsdiagramm = {
      ...diagram, nodes, edges: diagram.edges.filter(e => e.to !== asNodeId('d')),
    }
    expect(() => calculateResults(p, 'zuverlaessigkeitsdiagramm')).toThrow(/genau einen Endpunkt/)
  })
  it('keeps the two tabs\' results keys independent of one another', () => {
    const p = diamondProject(false)
    const rbdKey = resultsKey(p, 'zuverlaessigkeitsdiagramm'), ftKey = resultsKey(p)
    expect(rbdKey).not.toBe(ftKey)
    const changedFehlerbaum = { ...p, diagrams: { ...p.diagrams, fehlerbaum: { ...emptyDiagram(), nodes: { x: { id: asNodeId('x'), kind: 'standardeingang' } } } } }
    // Changing only the fault tree must not affect the RBD results key.
    expect(resultsKey(changedFehlerbaum, 'zuverlaessigkeitsdiagramm')).toBe(rbdKey)
  })
})

describe('Low-Demand SIL boundaries', () => {
  it('uses German decimal separators for ordinary and scientific values', () => {
    expect(formatValue(0.125)).toBe('0,125')
    expect(formatValue(1.25e-8)).toBe('1,25000e-8')
  })
  it.each([[0,'Unterhalb'],[.000009999,'Unterhalb'],[1e-5,'SIL 4'],[1e-4,'SIL 3'],[1e-3,'SIL 2'],[1e-2,'SIL 1'],[.099999,'SIL 1'],[.1,'Außerhalb'],[1,'Außerhalb']] as const)('%s maps to %s', (p,label) => expect(silBand(p)).toContain(label))
  it.each([NaN,Infinity,-1,2])('rejects %s', p => expect(() => silBand(p)).toThrow())
})
