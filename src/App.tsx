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
import type { DiagramDocument } from './core/diagram'
import { leaveRbd } from './sync/rbdToFaultTree'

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
   * Konzept.md (#58): the active tab is the source. Leaving the block diagram after a
   * content change derives the fault tree from it; an incomplete diagram cannot be left,
   * and overwriting a fault tree that does not match it needs confirmation.
   */
  function selectTab(next: TabId) {
    if (next === activeTab) return
    if (activeTab === 'zuverlaessigkeitsdiagramm') {
      const result = leaveRbd(project, enteredRbd.current)
      if (result.kind === 'blocked') {
        setSwitchMessage(`Reiterwechsel nicht möglich. ${result.message}`)
        appLogger.logAction('tab-switch-blocked', { details: { from: activeTab, to: next, message: result.message } })
        return
      }
      if (result.kind === 'failed') {
        setSwitchMessage(`Reiterwechsel nicht möglich. ${result.message}`)
        appLogger.logError('diagram-derivation-failed', result.error, { details: { from: activeTab, to: 'fehlerbaum' } })
        return
      }
      if (result.kind === 'derive') {
        if (result.confirm && !window.confirm(result.confirm)) {
          appLogger.logAction('diagram-derivation-declined', { details: { from: activeTab, to: 'fehlerbaum' } })
          return
        }
        setProject(result.project)
        const derived = result.project.diagrams.fehlerbaum!
        appLogger.logAction('diagram-derived', {
          nodeIds: Object.values(derived.nodes).map((node) => node.id),
          componentIds: [...new Set(Object.values(derived.nodes).flatMap((node) => node.componentRef ?? []))],
          details: { from: activeTab, to: 'fehlerbaum', nodes: Object.keys(derived.nodes).length, edges: derived.edges.length },
        })
      }
    }
    if (next === 'zuverlaessigkeitsdiagramm') enteredRbd.current = project.diagrams.zuverlaessigkeitsdiagramm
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
        {activeTab === 'bdd' && <BddTab />}
      </main>

      <CommandPalette open={paletteOpen} commands={commands} onClose={() => setPaletteOpen(false)} />
      <ShortcutsOverview open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  )
}

export default App
