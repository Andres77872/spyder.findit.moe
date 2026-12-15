import { lazy, Suspense, useState, useCallback, useMemo, useRef, useEffect } from 'react'
import ResultList from './ResultList'
import DetailPanel from './DetailPanel'
import type { ResultItem, ViewState, SortBy } from '../types'
import { percent, postLabel } from '../types'
import type { GraphView } from '../utils/graphData'
import { closestNeighbors, indexConnections } from '../utils/connections'
import './GraphContainer.css'

const Graph3DThreeJS = lazy(() => import('../Graph3DThreeJS'))

interface Props {
  view: GraphView
  selectedNodeId: string | null
  viewMode: ViewState
  threshold: number
  loading: boolean
  loadingStatus?: string | null
  error: string | null
  notice?: string | null
  retryAfter?: number
  hasSearched?: boolean
  onNodeSelect: (id: string) => void
  onSearchSimilar: (item: ResultItem) => void
  onViewModeChange: (mode: ViewState) => void
  onCancel?: () => void
  onShowAll?: () => void
  onRetry?: () => void
  onBack?: () => void
  onForward?: () => void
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
  view,
  selectedNodeId,
  viewMode,
  threshold,
  loading,
  loadingStatus,
  error,
  notice,
  retryAfter = 0,
  hasSearched = true,
  onNodeSelect,
  onSearchSimilar,
  onViewModeChange,
  onCancel,
  onShowAll,
  onRetry,
  onBack,
  onForward,
}: Props) {
  const [sortBy, setSortBy] = useState<SortBy>('querySimilarity-desc')
  const [focusToken, setFocusToken] = useState(0)
  const [inspectorMinimized, setInspectorMinimized] = useState(false)
  const { items: filteredItems, preservedIds, links } = view
  const [previewId, setPreviewId] = useState<string | null>(null)
  const Region = hasSearched ? 'main' : 'section'
  const showMap = viewMode !== 'list'
  // Retain the camera for this result set, never fetch a new hidden map in List.
  const [visitedItems, setVisitedItems] = useState<ResultItem[] | null>(null)
  const mapVisited = visitedItems === view.all.items
  useEffect(() => {
    if (showMap && filteredItems.length) setVisitedItems(view.all.items)
    else if (!mapVisited) setVisitedItems(null)
  }, [showMap, filteredItems.length, view.all.items, mapVisited])
  const selectionOrigin = useRef<'map' | 'list'>('list')
  const stage = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(() => window.matchMedia?.('(max-width: 768px)').matches ?? false)
  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 768px)')
    if (!query) return
    const resize = () => setCompact(query.matches)
    query.addEventListener('change', resize)
    return () => query.removeEventListener('change', resize)
  }, [])
  const connections = useMemo(() => indexConnections(view.all.links), [view.all.links])
  const peers = useMemo(() => closestNeighbors(connections, selectedNodeId, threshold),
    [connections, selectedNodeId, threshold])
  const total = view.all.items.length
  const preservedCount = preservedIds.size
  const graphStatusText = preservedCount
    ? `${filteredItems.length} images. One selected image is outside the current link threshold.`
    : `${filteredItems.length} images. ${links.length} connections meet the link threshold.`

  const selectedItem = filteredItems.find(item => item.id === selectedNodeId)
  const minimized = compact && inspectorMinimized && viewMode === 'graph'
  const overlay = compact && !!selectedItem && !minimized

  const handleSelect = useCallback((id: string) => {
    setInspectorMinimized(false)
    setPreviewId(null)
    onNodeSelect(id)
  }, [onNodeSelect])

  const selectInGraph = useCallback((id: string) => {
    selectionOrigin.current = 'map'
    handleSelect(id)
  }, [handleSelect])

  const selectInList = useCallback((id: string) => {
    selectionOrigin.current = 'list'
    handleSelect(id)
  }, [handleSelect])

  function closeInspector() {
    handleSelect('')
    requestAnimationFrame(() => {
      const list = stage.current?.querySelector<HTMLElement>('.result-item[tabindex="0"]')
      const graph = stage.current?.querySelector<HTMLElement>('#graph-panel:not([hidden]) .graph3d-canvas')
      const next = selectionOrigin.current === 'map' ? graph ?? list : list ?? graph
      const target = next ?? document.getElementById('similarity-threshold')
      target?.focus({ preventScroll: true })
    })
  }

  const handleFocusInGraph = useCallback(() => {
    if (compact) {
      onViewModeChange('graph')
      setInspectorMinimized(true)
    } else if (viewMode === 'list') {
      onViewModeChange('hybrid')
    }
    setFocusToken(token => token + 1)
    selectionOrigin.current = 'map'
  }, [compact, viewMode, onViewModeChange])

  const announcement = loading ? loadingStatus : selectedItem
    ? `Selected ${postLabel(selectedItem.sources[0])}. Similarity to upload ${percent(selectedItem.querySimilarity)}.`
    : graphStatusText

  const listEmptyReason = loading ? 'loading' : total === 0 ? 'empty' : 'filtered'

  return (
    <Region className="tri-panel-container" aria-label="Similarity explorer"
      onKeyDown={event => {
        if (event.key !== 'Escape' || !selectedItem || event.defaultPrevented || loading) return
        if ((event.target as HTMLElement).closest('dialog, select')) return
        event.preventDefault()
        closeInspector()
      }}>
      <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
        {announcement}
      </div>
      <div id="graph-status" className="sr-only">{graphStatusText}</div>

      {hasSearched && loading && (
        <div className="map-progress">
          <span className="loading-spinner" />
          <span>{loadingStatus ?? 'Analyzing image similarity…'}</span>
          <button type="button" className="ui-btn ui-btn-secondary" onClick={onCancel}
            aria-label="Cancel and keep current map">Cancel</button>
        </div>
      )}
      {(notice || (!error && retryAfter > 0)) && (
        <p className="map-notice" role="status">
          {notice} {retryAfter > 0 && `Try again in ${retryAfter}s.`}
        </p>
      )}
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
            <p className="error-detail">{error} {retryAfter > 0 && `Try again in ${retryAfter}s.`}</p>
          </div>
          {onRetry && (
            <button
              type="button"
              className="ui-btn retry-btn"
              onClick={onRetry}
              disabled={loading || retryAfter > 0}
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

      {hasSearched && !links.length && total > 1 && threshold > 0 && onShowAll && (
        <div className="filter-recovery">
          <span>No links meet the current threshold.</span>
          <button type="button" className="ui-btn ui-btn-secondary" disabled={loading}
            onClick={() => {
              onShowAll()
              document.getElementById('similarity-threshold')?.focus()
            }}>Show all {total}</button>
        </div>
      )}

      {hasSearched && (
        <div className="tri-panel-content"
          id="explorer-view" role="tabpanel" aria-labelledby={`${viewMode}-tab`}
          data-view={viewMode}
          data-selected={!!selectedItem}
          data-minimized={minimized}
        >
          <div ref={stage} inert={loading || overlay}
            className={`exploration-stage${loading ? ' is-loading' : ''}`}>
            {(viewMode === 'list' || viewMode === 'hybrid') && (
              <div
                id="result-list-panel"
                aria-label="Ranked images"
                role="region"
                className="panel result-list-panel"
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
                  onSelect={selectInList}
                  onPreview={setPreviewId}
                  onSortChange={setSortBy}
                />
              </div>
            )}

            {(showMap || mapVisited) && (
              <div
                id="graph-panel" hidden={!showMap}
                aria-label="Image map"
                role="region"
                aria-describedby="graph-status"
                aria-busy={loading}
                className="panel graph-panel"
              >
                {(filteredItems.length > 0 || (mapVisited && total > 0)) && (
                  <Suspense fallback={<StageMessage title="Loading graph" body="Preparing the 3D view." />}>
                    <Graph3DThreeJS
                      view={view}
                      connections={connections}
                      threshold={threshold}
                      previewId={previewId}
                      selectedNodeId={selectedNodeId}
                      loading={loading}
                      suspended={!showMap || overlay || loading}
                      statusText={graphStatusText}
                      focusToken={focusToken}
                      onNodeSelect={selectInGraph}
                    />
                  </Suspense>
                )}
                {!filteredItems.length && (
                  <StageMessage
                    title={
                      loading
                        ? (loadingStatus ?? 'Searching for similar images')
                        : total === 0
                          ? 'No similar images came back'
                          : 'Every match is outside this threshold'
                    }
                    body={
                      loading
                        ? 'The map fills in as matches arrive.'
                        : total === 0
                          ? 'Try another image, or run the search again.'
                          : 'Lower the similarity control in the top bar to bring matches back into view.'
                    }
                  />
                )}
              </div>
            )}
          </div>

          {minimized && selectedItem && (
            <button
              type="button"
              className="ui-btn ui-btn-secondary restore-inspector"
              onClick={() => setInspectorMinimized(false)}
            >
              Inspect {postLabel(selectedItem.sources[0])}
            </button>
          )}

          {selectedItem && (
            <div
              id="detail-panel"
              role="region"
              aria-label="Result details"
              className="panel detail-panel-wrapper"
            >
              <DetailPanel
                item={selectedItem}
                overlay={overlay}
                allItems={view.all.items}
                peers={peers}
                onInspect={handleSelect}
                onPreview={setPreviewId}
                onBack={onBack}
                onForward={onForward}
                onClose={closeInspector}
                onFocusInGraph={handleFocusInGraph}
                onSearchSimilar={onSearchSimilar}
                retryAfter={retryAfter}
                loading={loading}
              />
            </div>
          )}
        </div>
      )}
    </Region>
  )
}
