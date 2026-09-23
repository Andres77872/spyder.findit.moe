import React, { useState, useCallback, useMemo, useEffect } from 'react'
import './App.css'
import LandingUploader from './components/LandingUploader'
import Sidebar from './components/Sidebar'
import WorkspaceBar from './components/WorkspaceBar'
import GraphContainer from './components/GraphContainer'
import type { ResultItem, ViewState } from './types'
import {
  MAX_VISIBLE_NODES,
  filterNodesByThreshold,
  processApiItems,
  pruneNodesFIFO,
} from './utils/graphData'
import {
  encodeImage,
  expandSimilarByQuery,
  searchSimilarByFile,
} from './api/findit'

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

export default function App() {
  const [file, setFile] = useState<File | null>(null)
  const [queryVector, setQueryVector] = useState<number[] | null>(null)
  const [dataItems, setDataItems] = useState<ResultItem[]>([])
  const [initialItems, setInitialItems] = useState<ResultItem[]>([]) // Store initial results for reset
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ViewState>(() => loadViewModeFromStorage())
  const [threshold, setThreshold] = useState(() => loadThresholdFromStorage())
  const [loading, setLoading] = useState(false)
  const [loadingStatus, setLoadingStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [expandedView, setExpandedView] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)
  
  // Track last failed operation for retry functionality
  // When an API call fails, we store the operation details so retry can re-execute it
  const [lastFailedOperation, setLastFailedOperation] = useState<{
    type: 'upload' | 'expand'
    payload?: { query: string; id?: string }
  } | null>(null)

  // Persist viewMode changes
  useEffect(() => {
    saveViewModeToStorage(viewMode)
  }, [viewMode])

  // Persist threshold changes
  useEffect(() => {
    saveThresholdToStorage(threshold)
  }, [threshold])

  // Compute filtered items based on threshold using max-edge similarity semantics
  // Per spec.md:236-255: "Nodes whose maximum edge similarity falls below the threshold SHALL be removed"
  // Selected node is always preserved per spec.md:249-255
  const filteredItems = useMemo(() => {
    return filterNodesByThreshold(dataItems, threshold, selectedNodeId)
  }, [dataItems, threshold, selectedNodeId])

  // Count visible vs total nodes
  const nodeCountInfo = useMemo(() => ({
    visible: filteredItems.length,
    total: dataItems.length,
  }), [filteredItems, dataItems])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null
    setFile(f)
    setDataItems([])
    setInitialItems([])
    setQueryVector(null)
    setError(null)
    setSelectedNodeId(null)
    setHasSearched(false)
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragActive(true)
  }

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragActive(false)
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragActive(false)
    const f = e.dataTransfer.files?.[0] ?? null
    if (f && f.type.startsWith('image/')) {
      setFile(f)
      setDataItems([])
      setInitialItems([])
      setQueryVector(null)
      setError(null)
      setSelectedNodeId(null)
      setHasSearched(false)
    }
  }

  const handleUpload = useCallback(async () => {
    if (!file) return
    setLoading(true)
    setLoadingStatus('Processing selected image for similar-image search')
    setError(null)
    setLastFailedOperation(null) // Clear previous failure
    try {
      // STEP 1: Get the TRUE query embedding via /util/encoder endpoint
      // This replaces the previous proxy-vector workaround (first result vector)
      // The /search/image/file endpoint explicitly clears the query vector before returning,
      // so we MUST get it from the dedicated encoder endpoint.
      const realQueryVector = await encodeImage(file)
      setQueryVector(realQueryVector)
      setLoadingStatus('Searching for similar images')
      
      // STEP 2: Search for similar images using /search/image/file
      const rawItems = await searchSimilarByFile(file)
      
      // Process items with the REAL query vector (obtained from encoder endpoint)
      const processedItems = processApiItems(rawItems, realQueryVector, 0)
      
      // Deduplicate by img URL
      const uniqueItems = processedItems.filter((item, index, self) =>
        self.findIndex(i => i.img === item.img) === index
      )
      
      // Apply FIFO pruning if exceeds max
      const cappedItems = pruneNodesFIFO(uniqueItems, MAX_VISIBLE_NODES)
      
      setDataItems(cappedItems)
      setInitialItems(cappedItems) // Store for reset functionality
      setSelectedNodeId(null)
      setHasSearched(true)
    } catch (err: unknown) {
      console.error(err)
      const message = err instanceof Error ? err.message : String(err)
      setError(message || 'Error fetching vectors')
      setLastFailedOperation({ type: 'upload' }) // Track for retry
    } finally {
      setLoading(false)
      setLoadingStatus(null)
    }
  }, [file])

  const handleNodeClick = useCallback(async (node: { query: string; id?: string }) => {
    setLoading(true)
    setLoadingStatus('Expanding similar results from the selected item')
    setError(null)
    setLastFailedOperation(null) // Clear previous failure
    try {
      const rawItems = await expandSimilarByQuery(node.query)
      
      // Determine generation for new items (current max + 1)
      const currentMaxGeneration = Math.max(...dataItems.map(i => i.generation), 0)
      const newGeneration = currentMaxGeneration + 1
      
      // Process new items
      const newItems = processApiItems(rawItems, queryVector, newGeneration)
      
      setDataItems(prevItems => {
        const merged = [...prevItems]
        const seen = new Set(prevItems.map(i => i.img))
        
        for (const item of newItems) {
          if (!seen.has(item.img)) {
            seen.add(item.img)
            merged.push(item)
          }
        }
        
        // Apply FIFO pruning
        return pruneNodesFIFO(merged, MAX_VISIBLE_NODES)
      })
    } catch (err: unknown) {
      console.error(err)
      const message = err instanceof Error ? err.message : String(err)
      setError(message || 'Error fetching vectors')
      setLastFailedOperation({ type: 'expand', payload: { query: node.query, id: node.id } }) // Track for retry
    } finally {
      setLoading(false)
      setLoadingStatus(null)
    }
  }, [dataItems, queryVector])

  const handleNodeSelect = useCallback((id: string) => {
    setSelectedNodeId(id || null)
  }, [])

  const handleViewModeChange = useCallback((mode: ViewState) => {
    setViewMode(mode)
  }, [])

  const handleThresholdChange = useCallback((value: number) => {
    setThreshold(value)
  }, [])

  const handleReset = useCallback(() => {
    // Reset to initial results (generation 0 only)
    setDataItems(initialItems)
    setSelectedNodeId(null)
  }, [initialItems])

  const toggleExpandedView = () => {
    setExpandedView(!expandedView)
  }

  const handleClear = () => {
    setFile(null)
    setDataItems([])
    setInitialItems([])
    setQueryVector(null)
    setError(null)
    setLoadingStatus(null)
    setDragActive(false)
    setExpandedView(false)
    setSelectedNodeId(null)
    setHasSearched(false)
    setLastFailedOperation(null) // Clear failed operation tracking
  }
  
  /**
   * Retry the last failed operation (upload or expand)
   * This re-executes the API call that previously failed,
   * maintaining the user's context (selected node, current data)
   */
  const handleRetry = useCallback(() => {
    if (!lastFailedOperation) {
      // No operation to retry, just clear error
      setError(null)
      return
    }
    
    setError(null)
    
    if (lastFailedOperation.type === 'upload') {
      handleUpload()
    } else if (lastFailedOperation.type === 'expand' && lastFailedOperation.payload) {
      handleNodeClick(lastFailedOperation.payload)
    }
  }, [lastFailedOperation, handleUpload, handleNodeClick])

  if (!file) {
    return (
      <LandingUploader
        dragActive={dragActive}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onFileChange={handleFileChange}
      />
    )
  }

  return (
    <div className={`workspace${expandedView ? ' is-rail-hidden' : ''}`}>
      <WorkspaceBar
        expanded={expandedView}
        viewMode={viewMode}
        threshold={threshold}
        nodeCountInfo={nodeCountInfo}
        loading={loading}
        resetDisabled={loading || dataItems.every(item => item.generation === 0)}
        onToggleExpanded={toggleExpandedView}
        onViewModeChange={handleViewModeChange}
        onThresholdChange={handleThresholdChange}
        onReset={handleReset}
      />
      <Sidebar
        file={file}
        dataItems={dataItems}
        loading={loading}
        loadingStatus={loadingStatus}
        error={error}
        onUpload={handleUpload}
        onClear={handleClear}
      />
      <GraphContainer
        dataItems={dataItems}
        filteredItems={filteredItems}
        selectedNodeId={selectedNodeId}
        viewMode={viewMode}
        threshold={threshold}
        loading={loading}
        loadingStatus={loadingStatus}
        error={error}
        hasSearched={hasSearched}
        nodeCountInfo={nodeCountInfo}
        onNodeSelect={handleNodeSelect}
        onNodeClick={handleNodeClick}
        onViewModeChange={handleViewModeChange}
        onRetry={handleRetry}
      />
    </div>
  )
}
