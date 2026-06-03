import { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import Graph3DThreeJS from '../Graph3DThreeJS'
import ResultList from './ResultList'
import DetailPanel from './DetailPanel'
import ViewToggle from './ViewToggle'
import type { ResultItem, ViewState, SortBy, GraphLink } from '../types'
import {
  computePairwiseLinks,
  filterLinksByThreshold,
  getThresholdPreservationInfo,
} from '../utils/graphData'
import './GraphContainer.css'

interface NodeCountInfo {
  visible: number
  total: number
}

interface Props {
  dataItems: ResultItem[]
  filteredItems: ResultItem[]
  selectedNodeId: string | null
  viewMode: ViewState
  threshold: number
  loading: boolean
  loadingStatus?: string | null
  error: string | null
  nodeCountInfo: NodeCountInfo
  onNodeSelect: (id: string) => void
  onNodeClick: (node: { query: string; id?: string }) => void
  onViewModeChange: (mode: ViewState) => void
  onThresholdChange: (value: number) => void
  onReset: () => void
  onRetry?: () => void
}

export default function GraphContainer({
  dataItems,
  filteredItems,
  selectedNodeId,
  viewMode,
  threshold,
  loading,
  loadingStatus,
  error,
  nodeCountInfo,
  onNodeSelect,
  onNodeClick,
  onViewModeChange,
  onThresholdChange,
  onReset,
  onRetry,
}: Props) {
  const [sortBy, setSortBy] = useState<SortBy>('querySimilarity-desc')
  const listRef = useRef<HTMLDivElement>(null)

  // Compute thresholded pairwise similarities for links (used by ResultList and DetailPanel)
  const links = useMemo<GraphLink[]>(() => {
    return filterLinksByThreshold(computePairwiseLinks(dataItems), threshold)
  }, [dataItems, threshold])

  const { preservedIds } = useMemo(() => {
    return getThresholdPreservationInfo(dataItems, threshold, selectedNodeId)
  }, [dataItems, threshold, selectedNodeId])

  const countLabel = nodeCountInfo.visible === nodeCountInfo.total
    ? 'visible graph/list nodes (all total results)'
    : `visible graph/list nodes / ${nodeCountInfo.total} total results`

  const preservedCount = preservedIds.size
  const graphStatusText = loading
    ? (loadingStatus ?? 'Graph is updating while similar images load')
    : preservedCount > 0
      ? `${nodeCountInfo.visible} visible graph/list nodes. ${preservedCount} selected item shown because selected despite the current threshold.`
      : `${nodeCountInfo.visible} visible graph/list nodes. Graph controls are ready.`

  // Get selected item for detail panel
  const selectedItem = useMemo(() => {
    return selectedNodeId ? dataItems.find(item => item.id === selectedNodeId) : null
  }, [selectedNodeId, dataItems])

  // Handle focus in graph from detail panel
  const handleFocusInGraph = useCallback(() => {
    // The Graph3DThreeJS component handles focus internally
    // For now, just ensure we're in hybrid or graph mode
    if (viewMode === 'list') {
      onViewModeChange('hybrid')
    }
  }, [viewMode, onViewModeChange])

  // Handle expand similar from detail panel
  const handleExpand = useCallback((item: ResultItem) => {
    onNodeClick({ query: item.query, id: item.id })
  }, [onNodeClick])

  // ARIA live region for announcements
  const [announcement, setAnnouncement] = useState<string>('')
  
  // Announce selection changes
  useEffect(() => {
    if (selectedItem) {
      setAnnouncement(`Selected: ${selectedItem.query}, similarity ${selectedItem.querySimilarity.toFixed(2)}`)
    }
  }, [selectedItem])
  
  // Announce threshold changes
  useEffect(() => {
    setAnnouncement(`Threshold: ${threshold.toFixed(2)}, ${nodeCountInfo.visible} nodes visible`)
  }, [threshold, nodeCountInfo.visible])

  return (
    <div className="tri-panel-container" role="application" aria-label="Similarity explorer">
      {/* Hidden live region for accessibility announcements */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        role="status"
      >
        {announcement}
      </div>

      <div
        id="graph-status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        role="status"
      >
        {graphStatusText}
      </div>

      {/* Header with view toggle, controls */}
      <div className="tri-panel-header">
        <ViewToggle viewMode={viewMode} onViewModeChange={onViewModeChange} />
        
        <div className="node-count-indicator">
          <span className="node-count-value">{nodeCountInfo.visible}</span>
          <span className="node-count-label">{countLabel}</span>
        </div>

        <div className="threshold-control-header">
          <label htmlFor="threshold-slider-main" className="threshold-label">Threshold</label>
          <input
            id="threshold-slider-main"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={threshold}
            onChange={e => onThresholdChange(parseFloat(e.target.value))}
            className="threshold-slider-header"
          />
          <span className="threshold-display-value">{threshold.toFixed(2)}</span>
        </div>

        <button
          className="reset-btn"
          onClick={onReset}
          disabled={loading || dataItems.every(i => i.generation === 0)}
          title="Reset to initial results"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          </svg>
          Reset
        </button>
      </div>

      {/* Error alert with retry button */}
      {error && (
        <div className="error-alert" role="alert" aria-live="assertive">
          <div className="error-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 8v4m0 4h.01" />
            </svg>
          </div>
          <div className="error-content">
            <p className="error-message">Failed to load similar images. Please try again.</p>
            <p className="error-detail">{error}</p>
          </div>
          {onRetry && (
            <button
              className="retry-btn"
              onClick={onRetry}
              aria-label="Retry loading images"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M1 4v6h6M23 20v-6h-6" />
                <path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15" />
              </svg>
              Retry
            </button>
          )}
        </div>
      )}

      {/* Tri-panel content area */}
      <div className="tri-panel-content" data-view={viewMode}>
        {/* Result List Panel (left) */}
        {(viewMode === 'list' || viewMode === 'hybrid') && (
          <div
            id="result-list-panel"
            role="tabpanel"
            aria-labelledby="list-tab"
            className={`panel result-list-panel ${viewMode === 'list' ? 'full-width' : ''}`}
            ref={listRef}
          >
            <ResultList
              items={filteredItems}
              links={links}
              selectedId={selectedNodeId}
              preservedIds={preservedIds}
              threshold={threshold}
              sortBy={sortBy}
              onSelect={onNodeSelect}
              onSortChange={setSortBy}
            />
          </div>
        )}

        {/* Graph Panel (center) */}
        {(viewMode === 'graph' || viewMode === 'hybrid') && (
          <div
            id="graph-panel"
            role="tabpanel"
            aria-labelledby="graph-tab"
            aria-describedby="graph-status"
            aria-busy={loading}
            className={`panel graph-panel ${viewMode === 'graph' ? 'full-width' : ''}`}
          >
            {loading && (
              <div className="loading-overlay" role="status" aria-live="polite">
                <div className="loading-content">
                  <div className="loading-spinner large" />
                  <p>{loadingStatus ?? 'Analyzing image similarity...'}</p>
                </div>
              </div>
            )}
            
            {filteredItems.length > 0 ? (
              <Graph3DThreeJS
                dataItems={filteredItems}
                selectedNodeId={selectedNodeId}
                preservedIds={preservedIds}
                threshold={threshold}
                loading={loading}
                statusText={graphStatusText}
                onNodeSelect={onNodeSelect}
                onNodeClick={onNodeClick}
              />
            ) : (
              <div className="empty-state">
                <svg width="120" height="120" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.3">
                  <circle cx="12" cy="12" r="3"/>
                  <path d="M12 1v6m0 6v6m11-7h-6m-6 0H1"/>
                  <path d="m20.5 7.5L16 12l4.5 4.5M3.5 7.5 8 12l-4.5 4.5"/>
                </svg>
                <p>No results match current threshold</p>
                <p className="hint">Try lowering the threshold to see more results</p>
              </div>
            )}
          </div>
        )}

        {/* Detail Panel (right) */}
        <div
          id="detail-panel"
          role="region"
          aria-label="Result details"
          className="panel detail-panel-wrapper"
        >
          <DetailPanel
            item={selectedItem ?? null}
            allItems={dataItems}
            links={links}
            onFocusInGraph={handleFocusInGraph}
            onExpand={handleExpand}
            loading={loading}
          />
        </div>
      </div>
    </div>
  )
}
