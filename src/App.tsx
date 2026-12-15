import { useState, useCallback, useMemo, useEffect } from 'react'
import './App.css'
import LandingUploader from './components/LandingUploader'
import Sidebar from './components/Sidebar'
import WorkspaceBar from './components/WorkspaceBar'
import GraphContainer from './components/GraphContainer'
import type { ResultItem, ViewState } from './types'
import { applyThreshold, computePairwiseLinks, preserveSelection } from './utils/graphData'
import { useImageSearch } from './useImageSearch'

// Constants for state persistence
const VIEW_MODE_STORAGE_KEY = 'findit-view-mode'
const THRESHOLD_STORAGE_KEY = 'findit-similarity-threshold'
const DEFAULT_THRESHOLD = 0.75

// Load persisted state from localStorage
const loadViewModeFromStorage = (): ViewState => {
  try {
    const stored = localStorage.getItem(VIEW_MODE_STORAGE_KEY)
    if (stored === 'list' || stored === 'graph' || stored === 'hybrid') {
      return stored
    }
  } catch (error) {
    console.warn('Failed to load view mode from localStorage:', error)
  }
  return 'hybrid' // Default to hybrid
}

const loadThresholdFromStorage = (): number => {
  try {
    const stored = localStorage.getItem(THRESHOLD_STORAGE_KEY)
    if (stored !== null) {
      const parsed = parseFloat(stored)
      if (!isNaN(parsed) && parsed >= 0 && parsed <= 1) {
        return parsed
      }
    }
  } catch (error) {
    console.warn('Failed to load threshold from localStorage:', error)
  }
  return DEFAULT_THRESHOLD
}

// Save state to localStorage
const saveViewModeToStorage = (mode: ViewState): void => {
  try {
    localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode)
  } catch (error) {
    console.warn('Failed to save view mode to localStorage:', error)
  }
}

const saveThresholdToStorage = (threshold: number): void => {
  try {
    localStorage.setItem(THRESHOLD_STORAGE_KEY, threshold.toString())
  } catch (error) {
    console.warn('Failed to save threshold to localStorage:', error)
  }
}

const COMPACT_VIEW = '(max-width: 768px), (max-height: 540px)'
const EMPTY_ITEMS: ResultItem[] = []

function Workspace({ file, onClear }: { file: File; onClear: () => void }) {
  const {
    map, selectedId, setSelectedId, catalog, selectedPools, setSelectedPools,
    status, notice, error, retryAfter, search, expand, retry, reset, cancel, back, forward,
  } = useImageSearch(file)
  const [viewMode, setViewMode] = useState<ViewState>(loadViewModeFromStorage)
  const [threshold, setThreshold] = useState(loadThresholdFromStorage)
  const [expandedView, setExpandedView] = useState(() =>
    window.matchMedia?.(COMPACT_VIEW).matches ?? false)

  useEffect(() => {
    const narrow = window.matchMedia?.(COMPACT_VIEW)
    if (!narrow) return
    const fitQuery = () => setExpandedView(narrow.matches)
    narrow.addEventListener('change', fitQuery)
    return () => narrow.removeEventListener('change', fitQuery)
  }, [])
  const loading = status !== null
  const hideQuery = !!map && expandedView
  const items = map?.items ?? EMPTY_ITEMS

  useEffect(() => saveViewModeToStorage(viewMode), [viewMode])
  useEffect(() => saveThresholdToStorage(threshold), [threshold])

  const links = useMemo(() => computePairwiseLinks(items), [items])
  const filtered = useMemo(() => applyThreshold(items, links, threshold), [items, links, threshold])
  const view = useMemo(() => preserveSelection(filtered, items, selectedId), [filtered, items, selectedId])
  const handleSelect = useCallback((id: string) => setSelectedId(id || null), [setSelectedId])

  return (
    <div className={`workspace${hideQuery ? ' is-rail-hidden' : ''}${map ? ' has-map' : ' is-setup'}`}>
      <WorkspaceBar
        hasMap={!!map}
        expanded={hideQuery}
        viewMode={viewMode}
        threshold={threshold}
        nodeCountInfo={{ visible: view.items.length, total: items.length }}
        loading={loading}
        resetDisabled={loading || map?.items === map?.initial}
        onToggleExpanded={() => setExpandedView(value => !value)}
        onViewModeChange={setViewMode}
        onThresholdChange={setThreshold}
        onReset={reset}
      />
      <Sidebar
        hasMap={!!map}
        file={file}
        loading={loading}
        loadingStatus={status}
        error={error}
        catalog={catalog}
        selectedPools={selectedPools}
        activePools={map?.pools}
        onPoolsChange={setSelectedPools}
        retryAfter={retryAfter}
        onUpload={search}
        onClear={onClear}
      />
      <GraphContainer
        view={view}
        selectedNodeId={selectedId}
        viewMode={viewMode}
        threshold={threshold}
        loading={loading}
        loadingStatus={status}
        error={error}
        notice={notice}
        retryAfter={retryAfter}
        hasSearched={map !== null}
        onNodeSelect={handleSelect}
        onShowAll={() => setThreshold(0)}
        onBack={back}
        onForward={forward}
        onSearchSimilar={expand}
        onViewModeChange={setViewMode}
        onCancel={cancel}
        onRetry={retry}
      />
    </div>
  )
}

export default function App() {
  const [file, setFile] = useState<File | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function selectFile(candidate?: File) {
    setDragActive(false)
    if (!candidate) return
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(candidate.type)) {
      setError('Choose a JPEG, PNG, GIF or WebP image.')
      return
    }
    if (!candidate.size || candidate.size >= 8 * 1024 * 1024) {
      setError('Choose a nonempty image smaller than 8 MiB, allowing room for the upload form.')
      return
    }
    setError(null)
    setFile(candidate)
  }

  if (file) return <Workspace file={file} onClear={() => setFile(null)} />

  return (
    <LandingUploader
      error={error}
      dragActive={dragActive}
      onDragOver={event => { event.preventDefault(); setDragActive(true) }}
      onDragLeave={event => { event.preventDefault(); setDragActive(false) }}
      onDrop={event => { event.preventDefault(); selectFile(event.dataTransfer.files[0]) }}
      onPasteFile={selectFile}
      onFileChange={event => selectFile(event.target.files?.[0])}
    />
  )
}
