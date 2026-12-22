import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import './App.css'
import './shell/shell.css'
import { FaultTree } from './fehlerbaum/model'
import { exportProjectToFile, importProjectFromFile } from './project/io'
import { createEmptyProject, type ComponentDefinition, type Project, type ProjectParameters, type TabId } from './project/types'
import { saveComponentAcrossTabs, setParameters } from './core/project'
import { getComponent } from './core/registry'
import { BddTab } from './tabs/Bdd'
import { FehlerbaumanalyseTab } from './tabs/Fehlerbaumanalyse'
import { ZuverlaessigkeitsdiagrammTab } from './tabs/Zuverlaessigkeitsdiagramm'
import { appLogger } from './debug/appLogger'
import { DebugControls } from './debug/DebugControls'
import { CommandPalette } from './shell/CommandPalette'
import { ShortcutsOverview } from './shell/ShortcutsOverview'
import type { Command } from './shell/commands'
import { emptyDiagram, type DiagramDocument } from './core/diagram'
import { BDD_TOO_LARGE_MESSAGE, bddMonotonicity, bddMonotonicityMessage } from './core/bdd/editor'
import { leaveRbd } from './sync/rbdToFaultTree'
import { leaveFaultTree } from './sync/faultTreeToRbd'

const TABS: { id: TabId; label: string }[] = [
  { id: 'fehlerbaum', label: 'Fehlerbaumanalyse' },
  { id: 'zuverlaessigkeitsdiagramm', label: 'Zuverlässigkeitsdiagramm' },
  { id: 'bdd', label: 'Binary Decision Diagram' },
]

function App() {
  const [activeTab, setActiveTab] = useState<TabId>('fehlerbaum')
  const [project, setProject] = useState<Project>(() =>
    createEmptyProject('Neues Projekt'),
  )
  const faultTree = useMemo(() => FaultTree.fromProject(project), [project])
  const [importRevision, setImportRevision] = useState(0)
  const [switchMessage, setSwitchMessage] = useState<string | null>(null)
  /** Content of the block diagram when its tab was entered (or the project imported), see `selectTab`. */
  const enteredRbd = useRef<DiagramDocument | undefined>(undefined)
  /** Same for the fault tree, which is the tab the app starts in (#85). */
  const enteredFehlerbaum = useRef<DiagramDocument | undefined>(undefined)
  const handleTreeChange = useCallback((tree: FaultTree) => {
    setProject((current) => tree.toProject(current))
  }, [])

  function saveComponent(component: ComponentDefinition) {
    const current = getComponent(project.components, component.id)
    if (!current || (current.name === component.name && current.failureRate === component.failureRate &&
      current.repairRate === component.repairRate)) return
    setProject((previous) => saveComponentAcrossTabs(previous, component))
    appLogger.logAction('component-parameters-updated', {
      componentIds: [component.id],
      details: { name: component.name, failureRate: component.failureRate, repairRate: component.repairRate ?? null },
    })
  }

  function saveParameters(parameters: ProjectParameters) {
    if (project.parameters.missionTimeHours === parameters.missionTimeHours &&
      project.parameters.testIntervalHours === parameters.testIntervalHours) return
    setProject((previous) => setParameters(previous, parameters))
    appLogger.logAction('project-parameters-updated', { details: { ...parameters } })
  }
  /**
   * Konzept.md (#58, #85): the active tab is the source. Leaving the block diagram or the
   * fault tree after a content change derives the other one; an incomplete diagram cannot
   * be left, and overwriting a target that does not match needs confirmation.
   */
  function selectTab(next: TabId) {
    if (next === activeTab) return
    let nextProject = project
    if (activeTab === 'bdd') {
      // Kein NOT im BDD: ein importiertes, nicht monotones BDD lässt sich nicht verlassen
      // (Codex-Review PR #98). Im Editor verhindert das schon das Verbinden.
      const check = bddMonotonicity(project.diagrams.bdd ?? emptyDiagram())
      if (check.kind !== 'monotone') {
        // Auch ein Abbruch am Limit sperrt: ungeprüft gilt nicht als bestanden (Codex-Nachprüfung PR #98).
        const message = check.kind === 'violation'
          ? bddMonotonicityMessage(project.components[check.component]?.name ?? check.component)
          : BDD_TOO_LARGE_MESSAGE
        setSwitchMessage(`Reiterwechsel nicht möglich. ${message}`)
        appLogger.logAction('tab-switch-blocked', { details: { from: activeTab, to: next, message } })
        return
      }
    }
    const leaving = activeTab === 'zuverlaessigkeitsdiagramm'
      ? { result: leaveRbd(project, enteredRbd.current), target: 'fehlerbaum' as const }
      : activeTab === 'fehlerbaum'
        ? { result: leaveFaultTree(project, enteredFehlerbaum.current), target: 'zuverlaessigkeitsdiagramm' as const }
        : undefined
    if (leaving) {
      const { result, target } = leaving
      if (result.kind === 'blocked') {
        setSwitchMessage(`Reiterwechsel nicht möglich. ${result.message}`)
        appLogger.logAction('tab-switch-blocked', { details: { from: activeTab, to: next, message: result.message } })
        return
      }
      if (result.kind === 'failed') {
        setSwitchMessage(`Reiterwechsel nicht möglich. ${result.message}`)
        appLogger.logError('diagram-derivation-failed', result.error, { details: { from: activeTab, to: target } })
        return
      }
      if (result.kind === 'derive') {
        if (result.confirm && !window.confirm(result.confirm)) {
          appLogger.logAction('diagram-derivation-declined', { details: { from: activeTab, to: target } })
          return
        }
        nextProject = result.project
        setProject(nextProject)
        const derived = nextProject.diagrams[target]!
        appLogger.logAction('diagram-derived', {
          nodeIds: Object.values(derived.nodes).map((node) => node.id),
          componentIds: [...new Set(Object.values(derived.nodes).flatMap((node) => node.componentRef ?? []))],
          details: { from: activeTab, to: target, nodes: Object.keys(derived.nodes).length, edges: derived.edges.length },
        })
      }
    }
    // Baseline for the next "changed since entering" check: the state as it is shown now.
    if (next === 'zuverlaessigkeitsdiagramm') enteredRbd.current = nextProject.diagrams.zuverlaessigkeitsdiagramm
    if (next === 'fehlerbaum') enteredFehlerbaum.current = nextProject.diagrams.fehlerbaum
    setSwitchMessage(null)
    appLogger.logAction(`tab-selected:${next}`)
    setActiveTab(next)
  }

  const fileInputRef = useRef<HTMLInputElement>(null)
  const debugEnabled = useSyncExternalStore(appLogger.subscribe, () => appLogger.debugEnabled)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)

  // Global shortcuts: Ctrl/Cmd+K opens the command palette, "?" opens the shortcuts
  // overview. Both also have a visible toolbar button (issue #20) — a browser may bind
  // either key itself (e.g. Ctrl+K to the address bar), so preventDefault reclaims it
  // while the page has focus, but the buttons stay the reliable way in.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(true)
        return
      }
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
      if (event.key === '?' && !typing) {
        event.preventDefault()
        setShortcutsOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const commands: Command[] = [
    ...TABS.filter((tab) => tab.id !== activeTab).map((tab) => ({
      id: `tab-${tab.id}`,
      label: `Zu „${tab.label}“ wechseln`,
      run: () => selectTab(tab.id),
    })),
    {
      id: 'project-export',
      label: 'Projekt exportieren',
      run: () => appLogger.runAction('project-exported', () => exportProjectToFile(project)),
    },
    {
      id: 'project-import',
      label: 'Projekt importieren',
      run: () => fileInputRef.current?.click(),
    },
    {
      id: 'debug-toggle',
      label: debugEnabled ? 'Debug-Modus ausschalten' : 'Debug-Modus einschalten',
      run: () => appLogger.setDebugEnabled(!debugEnabled),
    },
    {
      id: 'shortcuts',
      label: 'Tastenkürzel anzeigen',
      run: () => setShortcutsOpen(true),
    },
  ]

  function handleImportFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    appLogger.runAction('project-imported', async () => {
      const loaded = await importProjectFromFile(file)
      // Validate the editor projection before replacing any visible state.
      FaultTree.fromProject(loaded)
      return loaded
    })
      .then((loaded) => {
        setProject(loaded)
        // Import changes nothing by itself (Konzept.md): the loaded diagram is the new baseline.
        enteredRbd.current = loaded.diagrams.zuverlaessigkeitsdiagramm
        enteredFehlerbaum.current = loaded.diagrams.fehlerbaum
        setSwitchMessage(null)
        setImportRevision((revision) => revision + 1)
      })
      .catch((error: Error) => {
        alert(`Projekt konnte nicht geladen werden: ${error.message}`)
      })
  }

  return (
    <div id="app">
      <header id="app-header">
        <div id="app-toolbar">
          <span id="app-title">Safety</span>
          <div id="project-actions">
            <button type="button" onClick={() => appLogger.runAction('project-exported', () => exportProjectToFile(project))}>
              Projekt exportieren
            </button>
            <button type="button" onClick={() => fileInputRef.current?.click()}>
              Projekt importieren
            </button>
            <button type="button" onClick={() => setPaletteOpen(true)} title="Strg/Cmd + K">
              Befehle
            </button>
            <button type="button" onClick={() => setShortcutsOpen(true)} title="?">
              Tastenkürzel
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              hidden
            />
          </div>
        </div>
        <nav id="tabs">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={tab.id === activeTab ? 'tab active' : 'tab'}
              onClick={() => selectTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>
        {switchMessage && <p role="alert" className="tab-switch-message">{switchMessage}</p>}
      </header>

      <DebugControls logger={appLogger} getProjectState={() => project} />

      <main id="tab-content">
        {activeTab === 'fehlerbaum' && (
          <FehlerbaumanalyseTab key={importRevision} tree={faultTree} onChange={handleTreeChange}
            project={project} onComponentSave={saveComponent} onParametersSave={saveParameters} />
        )}
        {activeTab === 'zuverlaessigkeitsdiagramm' && (
          <ZuverlaessigkeitsdiagrammTab key={importRevision} project={project} onChange={setProject}
            onParametersSave={saveParameters} />
        )}
        {activeTab === 'bdd' && (
          <BddTab key={importRevision} project={project} onChange={setProject} onParametersSave={saveParameters} />
        )}
      </main>

      <CommandPalette open={paletteOpen} commands={commands} onClose={() => setPaletteOpen(false)} />
      <ShortcutsOverview open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  )
}

export default App
