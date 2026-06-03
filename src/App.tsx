import React, { useState, useCallback, useMemo, useEffect } from 'react'
import './App.css'
import LandingUploader from './components/LandingUploader'
import Sidebar from './components/Sidebar'
import ExpandToggle from './components/ExpandToggle'
import GraphContainer from './components/GraphContainer'
import type { ResultItem, ViewState, SearchResultAPIItem, GraphLink } from './types'
import {
  cosineSimilarity,
  generateNodeId,
  extractSourcePool,
  computeMaxEdgeSimilarity,
} from './types'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.findit.moe'

// Constants for state persistence
const VIEW_MODE_STORAGE_KEY = 'findit-view-mode'
const THRESHOLD_STORAGE_KEY = 'findit-similarity-threshold'
const DEFAULT_THRESHOLD = 0.75
const MAX_VISIBLE_NODES = 128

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

/**
 * Compute all pairwise links between items
 * Used for threshold-based node filtering (max-edge semantics)
 */
function computePairwiseLinks(items: ResultItem[]): GraphLink[] {
  const links: GraphLink[] = []
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const similarity = cosineSimilarity(items[i].vector, items[j].vector)
      links.push({
        source: items[i].id,
        target: items[j].id,
        value: similarity,
      })
    }
  }
  return links
}

/**
 * Filter nodes based on max-edge similarity threshold semantics
 * Per spec.md:236-255: "Nodes whose maximum edge similarity falls below the threshold SHALL be removed"
 * Selected node is always preserved per spec.md:249-255
 */
function filterNodesByThreshold(
  items: ResultItem[],
  threshold: number,
  selectedNodeId: string | null
): ResultItem[] {
  // Compute all pairwise links
  const links = computePairwiseLinks(items)
  
  // Filter links by threshold first (edges with similarity >= threshold)
  const thresholdedLinks = links.filter(link => link.value >= threshold)
  
  // Compute max-edge similarity for each node
  const nodeMaxSimilarity = new Map<string, number>()
  for (const item of items) {
    const maxSim = computeMaxEdgeSimilarity(item.id, thresholdedLinks)
    nodeMaxSimilarity.set(item.id, maxSim)
  }
  
  // Filter nodes: keep if max-edge similarity >= threshold OR is selected
  // Note: >= threshold (inclusive) per spec semantics
  return items.filter(item => {
    const maxSim = nodeMaxSimilarity.get(item.id) || 0
    // Always preserve selected node (spec.md:249-255)
    if (item.id === selectedNodeId) return true
    return maxSim >= threshold
  })
}

/**
 * FIFO pruning for node cap enforcement
 * Preserves generation 0 nodes, prunes oldest expanded nodes first
 */
function pruneNodesFIFO(items: ResultItem[], max: number = MAX_VISIBLE_NODES): ResultItem[] {
  if (items.length <= max) return items
  
  // Sort by generation (keep gen 0 first) then by query similarity (descending)
  const sorted = [...items].sort((a, b) => {
    // Generation 0 has priority
    if (a.generation === 0 && b.generation !== 0) return -1
    if (a.generation !== 0 && b.generation === 0) return 1
    // Within same generation, higher similarity wins
    return b.querySimilarity - a.querySimilarity
  })
  
  return sorted.slice(0, max)
}

/**
 * Process raw API items into ResultItems with query similarity and source pool
 */
function processApiItems(
  items: SearchResultAPIItem[],
  queryVector: number[] | null,
  generation: number = 0
): ResultItem[] {
  return items
    .map(item => {
      const img = item.content?.[0]?.img
      const query = item.content?.[0]?.query
      if (!img || !query) return null
      
      const querySimilarity = queryVector
        ? cosineSimilarity(queryVector, item.vector)
        : 0
      
      return {
        id: generateNodeId(img),
        vector: item.vector,
        img,
        query,
        querySimilarity,
        generation,
        sourcePool: extractSourcePool(img),
      }
    })
    .filter((x) => x !== null) as ResultItem[]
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
  const [error, setError] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [expandedView, setExpandedView] = useState(false)
  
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
    }
  }

  const handleUpload = async () => {
    if (!file) return
    setLoading(true)
    setError(null)
    setLastFailedOperation(null) // Clear previous failure
    try {
      // STEP 1: Get the TRUE query embedding via /util/encoder endpoint
      // This replaces the previous proxy-vector workaround (first result vector)
      // The /search/image/file endpoint explicitly clears the query vector before returning,
      // so we MUST get it from the dedicated encoder endpoint.
      const encoderForm = new FormData()
      encoderForm.append('image', file)
      
      const encoderRes = await fetch(
        `${API_BASE_URL}/util/encoder`,
        {
          method: 'POST',
          body: encoderForm,
        }
      )
      
      if (!encoderRes.ok) {
        throw new Error(`Encoder endpoint responded with ${encoderRes.status}`)
      }
      
      const realQueryVector = await encoderRes.json() as number[]
      
      if (!realQueryVector || !Array.isArray(realQueryVector) || realQueryVector.length === 0) {
        throw new Error('Encoder endpoint did not return a valid embedding vector')
      }
      
      setQueryVector(realQueryVector)
      
      // STEP 2: Search for similar images using /search/image/file
      const searchForm = new FormData()
      searchForm.append('image', file)
      searchForm.append('limit', '128') // Request up to 128 to match our cap
      searchForm.append('with_vectors', 'true')
      searchForm.append(
        'pool',
        'danbooru,gelbooru,zerochan,anime-pictures,yande.re,e-shuushuu,safebooru,konachan,tbib'
      )
      searchForm.append('rating', 'g,s,q,e')

      const searchRes = await fetch(
        `${API_BASE_URL}/search/image/file`,
        {
          method: 'POST',
          body: searchForm,
        }
      )
      if (!searchRes.ok) {
        throw new Error(`Search endpoint responded with ${searchRes.status}`)
      }
      const jsonResp = await searchRes.json()
      if (!jsonResp.results?.data || !Array.isArray(jsonResp.results.data)) {
        throw new Error('Unexpected API response format')
      }

      const rawItems = jsonResp.results.data as SearchResultAPIItem[]
      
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
    } catch (err: unknown) {
      console.error(err)
      const message = err instanceof Error ? err.message : String(err)
      setError(message || 'Error fetching vectors')
      setLastFailedOperation({ type: 'upload' }) // Track for retry
    } finally {
      setLoading(false)
    }
  }

  const handleNodeClick = async (node: { query: string; id?: string }) => {
    setLoading(true)
    setError(null)
    setLastFailedOperation(null) // Clear previous failure
    try {
      const form = new FormData()
      form.append('query', node.query)
      form.append('limit', '64')
      form.append('with_vectors', 'true')
      form.append(
        'pool',
        'danbooru,gelbooru,zerochan,anime-pictures,yande.re,e-shuushuu,safebooru,konachan,tbib'
      )
      form.append('rating', 'g,s,q,e')

      const res = await fetch(
        `${API_BASE_URL}/search/image/query`,
        { method: 'POST', body: form }
      )
      if (!res.ok) throw new Error(`Server responded with ${res.status}`)
      const jsonResp = await res.json()
      if (!jsonResp.results?.data || !Array.isArray(jsonResp.results.data)) {
        throw new Error('Unexpected API response format')
      }

      const rawItems = jsonResp.results.data as SearchResultAPIItem[]
      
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
    }
  }

  const handleNodeSelect = useCallback((id: string) => {
    setSelectedNodeId(id)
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
    setDragActive(false)
    setExpandedView(false)
    setSelectedNodeId(null)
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
  }, [lastFailedOperation])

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
    <div className={`app-container loaded${expandedView ? ' expanded' : ''}`}>
      <Sidebar
        file={file}
        dataItems={dataItems}
        loading={loading}
        error={error}
        onUpload={handleUpload}
        onClear={handleClear}
      />
      <ExpandToggle expanded={expandedView} onToggle={toggleExpandedView} />
      <GraphContainer
        dataItems={dataItems}
        filteredItems={filteredItems}
        selectedNodeId={selectedNodeId}
        viewMode={viewMode}
        threshold={threshold}
        loading={loading}
        error={error}
        nodeCountInfo={nodeCountInfo}
        onNodeSelect={handleNodeSelect}
        onNodeClick={handleNodeClick}
        onViewModeChange={handleViewModeChange}
        onThresholdChange={handleThresholdChange}
        onReset={handleReset}
        onRetry={handleRetry}
      />
    </div>
  )
}