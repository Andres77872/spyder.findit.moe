import { useRef, useCallback, useMemo, useEffect, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { ResultItem, SortBy, GraphLink } from '../types'
import './ResultList.css'

interface ResultListProps {
  items: ResultItem[]
  links: GraphLink[]
  selectedId: string | null
  preservedIds?: Set<string>
  threshold: number
  sortBy: SortBy
  emptyReason?: 'awaiting' | 'empty' | 'filtered' | 'loading'
  emptyDetail?: string | null
  onSelect: (id: string) => void
  onSortChange: (sortBy: SortBy) => void
}

export default function ResultList({
  items,
  links,
  selectedId,
  preservedIds = new Set<string>(),
  threshold,
  sortBy,
  emptyReason = 'filtered',
  emptyDetail,
  onSelect,
  onSortChange,
}: ResultListProps) {
  const parentRef = useRef<HTMLDivElement>(null)
  const rowRefs = useRef(new Map<string, HTMLDivElement>())
  const pendingFocusIndex = useRef<number | null>(null)
  
  // Compute average similarity for each item (result-to-result)
  const avgSimilarityMap = useMemo(() => {
    const map = new Map<string, number>()
    
    for (const item of items) {
      let totalSimilarity = 0
      let count = 0
      
      // Sum similarity across all connected edges
      for (const link of links) {
        const sourceId = typeof link.source === 'string' ? link.source : link.source.id
        const targetId = typeof link.target === 'string' ? link.target : link.target.id
        
        if (sourceId === item.id || targetId === item.id) {
          totalSimilarity += link.value
          count++
        }
      }
      
      map.set(item.id, count > 0 ? totalSimilarity / count : 0)
    }
    
    return map
  }, [items, links])
  
  // Sort items based on sortBy criteria
  const sortedItems = useMemo(() => {
    const sorted = [...items]
    
    switch (sortBy) {
      case 'querySimilarity-desc':
        return sorted.sort((a, b) => b.querySimilarity - a.querySimilarity)
      case 'querySimilarity-asc':
        return sorted.sort((a, b) => a.querySimilarity - b.querySimilarity)
      case 'avgSimilarity':
        return sorted.sort((a, b) => {
          const avgA = avgSimilarityMap.get(a.id) || 0
          const avgB = avgSimilarityMap.get(b.id) || 0
          return avgB - avgA
        })
      case 'sourcePool':
        return sorted.sort((a, b) => {
          const poolA = a.sourcePool || 'unknown'
          const poolB = b.sourcePool || 'unknown'
          return poolA.localeCompare(poolB)
        })
      default:
        return sorted
    }
  }, [items, sortBy, avgSimilarityMap])
  const selectedIndex = selectedId
    ? sortedItems.findIndex(item => item.id === selectedId)
    : -1
  const [focusedIndex, setFocusedIndex] = useState(() => Math.max(selectedIndex, 0))
  
  // Virtualizer for scroll performance
  const virtualizer = useVirtualizer({
    count: sortedItems.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 96,
    overscan: 5, // Render 5 extra items outside viewport
  })

  const virtualItems = virtualizer.getVirtualItems()

  useEffect(() => {
    if (sortedItems.length === 0) {
      setFocusedIndex(0)
      return
    }

    setFocusedIndex(currentIndex => Math.min(currentIndex, sortedItems.length - 1))
  }, [sortedItems.length])
  
  // Scroll selected item into view
  useEffect(() => {
    if (selectedId && parentRef.current) {
      if (selectedIndex >= 0) {
        virtualizer.scrollToIndex(selectedIndex, { align: 'center' })
      }
    }
  }, [selectedId, selectedIndex, virtualizer])

  useEffect(() => {
    if (pendingFocusIndex.current !== focusedIndex) {
      return
    }

    const focusedItem = sortedItems[focusedIndex]
    if (!focusedItem || document.activeElement === rowRefs.current.get(focusedItem.id)) {
      pendingFocusIndex.current = null
      return
    }

    const focusedElement = rowRefs.current.get(focusedItem.id)
    focusedElement?.focus()

    if (focusedElement) {
      pendingFocusIndex.current = null
    }
  }, [focusedIndex, sortedItems, virtualItems])
  
  const handleItemClick = useCallback((id: string) => {
    onSelect(id)
  }, [onSelect])

  const focusItemAtIndex = useCallback((index: number) => {
    if (sortedItems.length === 0) {
      return
    }

    const nextIndex = Math.max(0, Math.min(index, sortedItems.length - 1))
    const nextItem = sortedItems[nextIndex]

    pendingFocusIndex.current = nextIndex
    setFocusedIndex(nextIndex)
    virtualizer.scrollToIndex(nextIndex, { align: 'auto' })
    const nextElement = rowRefs.current.get(nextItem.id)
    nextElement?.focus()

    if (nextElement) {
      pendingFocusIndex.current = null
    }

    requestAnimationFrame(() => {
      const nextFrameElement = rowRefs.current.get(nextItem.id)
      nextFrameElement?.focus()

      if (nextFrameElement) {
        pendingFocusIndex.current = null
      }
    })
  }, [sortedItems, virtualizer])

  const setRowRef = useCallback((itemId: string, element: HTMLDivElement | null) => {
    if (element) {
      rowRefs.current.set(itemId, element)
      virtualizer.measureElement(element)
      return
    }

    rowRefs.current.delete(itemId)
  }, [virtualizer])
  
  const handleKeyDown = useCallback((e: React.KeyboardEvent, index: number, id: string) => {
    switch (e.key) {
      case 'ArrowUp':
        e.preventDefault()
        focusItemAtIndex(index - 1)
        break
      case 'ArrowDown':
        e.preventDefault()
        focusItemAtIndex(index + 1)
        break
      case 'Enter':
        e.preventDefault()
        onSelect(id)
        break
    }
  }, [focusItemAtIndex, onSelect])
  
  return (
    <div className="result-list-container">
      <div className="result-list-header">
        <div className="result-count">
          <span className="count-value">{items.length}</span>
          <span className="count-label">results</span>
        </div>
        <div className="sort-control">
          <label htmlFor="sort-select" className="sort-label">Sort</label>
          <select
            id="sort-select"
            className="sort-select"
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as SortBy)}
          >
            <option value="querySimilarity-desc">Highest match</option>
            <option value="querySimilarity-asc">Lowest match</option>
            <option value="avgSimilarity">Avg. similarity</option>
            <option value="sourcePool">Source</option>
          </select>
        </div>
      </div>
      
      {/* Virtualized list */}
      <p id="result-list-threshold" className="sr-only">
        Similarity threshold {threshold.toFixed(2)}
      </p>
      <div
        ref={parentRef}
        className="result-list"
        role="list"
        aria-label="Search results"
        aria-describedby="result-list-threshold"
        tabIndex={0}
      >
        <div
          style={{
            height: `${virtualizer.getTotalSize()}px`,
            width: '100%',
            position: 'relative',
          }}
        >
          {virtualItems.map((virtualItem) => {
            const item = sortedItems[virtualItem.index]
            const isSelected = item.id === selectedId
            const isPreserved = preservedIds.has(item.id)
            const avgSim = avgSimilarityMap.get(item.id) || 0
            const preservedText = 'Shown because selected'
            
            return (
              <div
                key={item.id}
                data-index={virtualItem.index}
                ref={(element) => setRowRef(item.id, element)}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: `translateY(${virtualItem.start}px)`,
                }}
                className={`result-item ${isSelected ? 'selected' : ''}`}
                role="listitem"
                aria-selected={isSelected}
                aria-label={`${item.query}. Query similarity ${item.querySimilarity.toFixed(2)}. Average similarity ${avgSim.toFixed(2)}.${isPreserved ? ` ${preservedText} despite current threshold.` : ''}`}
                tabIndex={focusedIndex === virtualItem.index ? 0 : -1}
                onClick={() => handleItemClick(item.id)}
                onKeyDown={(e) => handleKeyDown(e, virtualItem.index, item.id)}
              >
                <div className="result-item-thumbnail">
                  <img src={item.img} alt={item.query} loading="lazy" />
                  {item.generation > 0 && (
                    <span className="generation-badge" title={`Generation ${item.generation}`}>
                      G{item.generation}
                    </span>
                  )}
                </div>
                <div className="result-item-content">
                  <div className="result-item-topline">
                    <p className="result-item-query">{item.query}</p>
                    <span className="score-value query-score">{item.querySimilarity.toFixed(2)}</span>
                  </div>
                  <div
                    className="meter result-meter"
                    aria-hidden="true"
                  >
                    <span
                      className="meter-fill"
                      style={{ width: `${Math.round(item.querySimilarity * 100)}%` }}
                    />
                  </div>
                  <div className="result-item-meta">
                    {item.sourcePool && item.sourcePool !== 'unknown' && (
                      <span className="ui-chip result-source">{item.sourcePool}</span>
                    )}
                    <span className="score avg-score">
                      <span className="score-label">Avg</span>
                      <span className="score-value">{avgSim.toFixed(2)}</span>
                    </span>
                    {isPreserved && (
                      <span
                        className="preserved-threshold-indicator"
                        aria-label="Shown because selected despite current threshold"
                      >
                        {preservedText}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
        
        {/* Empty state */}
        {sortedItems.length === 0 && (
          <div className="result-list-empty">
            <h3>
              {emptyReason === 'loading'
                ? (emptyDetail || 'Searching for similar images')
                : emptyReason === 'awaiting'
                  ? 'Results land here'
                  : emptyReason === 'empty'
                    ? 'No similar images came back'
                    : 'Every match is outside this threshold'}
            </h3>
            <p className="hint">
              {emptyReason === 'loading'
                ? 'Matches will collect in this list.'
                : emptyReason === 'awaiting'
                  ? 'Search the query image to rank similar matches.'
                  : emptyReason === 'empty'
                    ? 'Try another image, or run the search again.'
                    : 'Lower the similarity control to bring matches back into view.'}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
