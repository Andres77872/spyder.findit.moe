import { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import Graph3DThreeJS from '../Graph3DThreeJS'
import ResultList from './ResultList'
import DetailPanel from './DetailPanel'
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
  hasSearched?: boolean
  onNodeSelect: (id: string) => void
  onNodeClick: (node: { query: string; id?: string }) => void
  onViewModeChange: (mode: ViewState) => void
  onRetry?: () => void
}

function StageMessage({ title, body }: { title: string; body: string }) {
  return (
    <div className="stage-empty">
      <div className="ui-empty">
        <div className="ui-empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <circle cx="6" cy="7" r="2.25" />
            <circle cx="17" cy="8" r="2.25" />
            <circle cx="12" cy="16" r="2.25" />
            <path d="M8 8.5 10.2 14M15.2 9.6 13.4 14" />
          </svg>
        </div>
        <h3>{title}</h3>
        <p>{body}</p>
      </div>
    </div>
  )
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
  hasSearched = true,
  onNodeSelect,
  onNodeClick,
  onViewModeChange,
  onRetry,
}: Props) {
  const [sortBy, setSortBy] = useState<SortBy>('querySimilarity-desc')
  const [focusToken, setFocusToken] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const links = useMemo<GraphLink[]>(() => {
    return filterLinksByThreshold(computePairwiseLinks(dataItems), threshold)
  }, [dataItems, threshold])

  const { preservedIds } = useMemo(() => {
    return getThresholdPreservationInfo(dataItems, threshold, selectedNodeId)
  }, [dataItems, threshold, selectedNodeId])

  const preservedCount = preservedIds.size
  const graphStatusText = loading
    ? (loadingStatus ?? 'Graph is updating while similar images load')
    : preservedCount > 0
      ? `${nodeCountInfo.visible} visible graph/list nodes. ${preservedCount} selected item shown because selected despite the current threshold.`
      : `${nodeCountInfo.visible} visible graph/list nodes. Graph controls are ready.`

  const selectedItem = useMemo(() => {
    return selectedNodeId ? dataItems.find(item => item.id === selectedNodeId) : null
  }, [selectedNodeId, dataItems])

  const handleFocusInGraph = useCallback(() => {
    if (viewMode === 'list') {
      onViewModeChange('hybrid')
    }
    setFocusToken(token => token + 1)
  }, [viewMode, onViewModeChange])

  const handleExpand = useCallback((item: ResultItem) => {
    onNodeClick({ query: item.query, id: item.id })
  }, [onNodeClick])

  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    if (selectedItem) {
      setAnnouncement(`Selected: ${selectedItem.query}, similarity ${selectedItem.querySimilarity.toFixed(2)}`)
    }
  }, [selectedItem])

  useEffect(() => {
    setAnnouncement(`Threshold: ${threshold.toFixed(2)}, ${nodeCountInfo.visible} nodes visible`)
  }, [threshold, nodeCountInfo.visible])

  const awaitingFirstSearch = !loading && dataItems.length === 0 && !hasSearched
  const listEmptyReason = loading
    ? 'loading'
    : dataItems.length === 0
      ? (hasSearched ? 'empty' : 'awaiting')
      : 'filtered'

  return (
    <main className="tri-panel-container" role="application" aria-label="Similarity explorer">
      <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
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

      {error && (
        <div className="error-alert" role="alert" aria-live="assertive">
          <div className="error-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 8v4m0 4h.01" />
            </svg>
          </div>
          <div className="error-content">
            <p className="error-message">The similarity search stopped before it could finish.</p>
            <p className="error-detail">{error}</p>
          </div>
          {onRetry && (
            <button
              type="button"
              className="ui-btn retry-btn"
              onClick={onRetry}
              aria-label="Retry loading images"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
              Retry
            </button>
          )}
        </div>
      )}

      <div
        className={`tri-panel-content${awaitingFirstSearch ? ' is-awaiting' : ''}`}
        data-view={viewMode}
        data-selected={selectedItem ? 'true' : 'false'}
      >
        {loading && (
          <div className="loading-overlay" role="status" aria-live="polite">
            <div className="loading-content">
              <div className="loading-spinner large" />
              <p>{loadingStatus ?? 'Analyzing image similarity...'}</p>
            </div>
          </div>
        )}

        {awaitingFirstSearch ? (
          <StageMessage
            title={error ? 'Ready for another search' : 'Build a similarity map'}
            body={
              error
                ? 'Retry from the banner above, or choose another image and search again.'
                : 'Use Search similar on the query image. Matches will show up here as a ranked list and a connected map.'
            }
          />
        ) : (
          <>
            {(viewMode === 'list' || viewMode === 'hybrid') && (
              <div
                id="result-list-panel"
                role="tabpanel"
                aria-labelledby="list-tab"
                className="panel result-list-panel"
                ref={listRef}
              >
                <ResultList
                  items={filteredItems}
                  links={links}
                  selectedId={selectedNodeId}
                  preservedIds={preservedIds}
                  threshold={threshold}
                  sortBy={sortBy}
                  emptyReason={listEmptyReason}
                  emptyDetail={loadingStatus}
                  onSelect={onNodeSelect}
                  onSortChange={setSortBy}
                />
              </div>
            )}

            {(viewMode === 'graph' || viewMode === 'hybrid') && (
              <div
                id="graph-panel"
                role="tabpanel"
                aria-labelledby="graph-tab"
                aria-describedby="graph-status"
                aria-busy={loading}
                className="panel graph-panel"
              >
                {filteredItems.length > 0 ? (
                  <Graph3DThreeJS
                    dataItems={filteredItems}
                    selectedNodeId={selectedNodeId}
                    preservedIds={preservedIds}
                    threshold={threshold}
                    loading={loading}
                    statusText={graphStatusText}
                    focusToken={focusToken}
                    onNodeSelect={onNodeSelect}
                    onNodeClick={onNodeClick}
                  />
                ) : (
                  <StageMessage
                    title={
                      loading
                        ? (loadingStatus ?? 'Searching for similar images')
                        : dataItems.length === 0
                          ? 'No similar images came back'
                          : 'Every match is outside this threshold'
                    }
                    body={
                      loading
                        ? 'The map fills in as matches arrive.'
                        : dataItems.length === 0
                          ? 'Try another image, or run the search again.'
                          : 'Lower the similarity control in the top bar to bring matches back into view.'
                    }
                  />
                )}
              </div>
            )}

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
                onClose={() => onNodeSelect('')}
                onFocusInGraph={handleFocusInGraph}
                onExpand={handleExpand}
                loading={loading}
              />
            </div>
          </>
        )}
      </div>
    </main>
  )
}
