import { useRef, useCallback, useMemo, useEffect } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { ResultItem, SortBy, GraphLink } from '../types'
import './ResultList.css'

interface ResultListProps {
  items: ResultItem[]
  links: GraphLink[]      // Graph links for avg similarity
  selectedId: string | null
  threshold: number
  sortBy: SortBy
  onSelect: (id: string) => void
  onSortChange: (sortBy: SortBy) => void
}

export default function ResultList({
  items,
  links,
  selectedId,
  threshold,
  sortBy,
  onSelect,
  onSortChange,
}: ResultListProps) {
  const parentRef = useRef<HTMLDivElement>(null)
  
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
  
  // Virtualizer for scroll performance
  const virtualizer = useVirtualizer({
    count: sortedItems.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 72, // Estimated row height
    overscan: 5, // Render 5 extra items outside viewport
  })
  
  // Scroll selected item into view
  useEffect(() => {
    if (selectedId && parentRef.current) {
      const selectedIndex = sortedItems.findIndex(item => item.id === selectedId)
      if (selectedIndex >= 0) {
        virtualizer.scrollToIndex(selectedIndex, { align: 'center' })
      }
    }
  }, [selectedId, sortedItems, virtualizer])
  
  const handleItemClick = useCallback((id: string) => {
    onSelect(id)
  }, [onSelect])
  
  const handleKeyDown = useCallback((e: React.KeyboardEvent, index: number, id: string) => {
    switch (e.key) {
      case 'ArrowUp':
        e.preventDefault()
        if (index > 0) {
          // Focus previous item - handled by browser via tabindex roving pattern
        }
        break
      case 'ArrowDown':
        e.preventDefault()
        if (index < sortedItems.length - 1) {
          // Focus next item - handled by browser via tabindex roving pattern
        }
        break
      case 'Enter':
        e.preventDefault()
        onSelect(id)
        break
    }
  }, [sortedItems.length, onSelect])
  
  return (
    <div className="result-list-container">
      {/* Header with sort controls */}
      <div className="result-list-header">
        <div className="result-count">
          <span className="count-value">{items.length}</span>
          <span className="count-label">results</span>
        </div>
        <div className="sort-control">
          <label htmlFor="sort-select" className="sort-label">Sort by:</label>
          <select
            id="sort-select"
            className="sort-select"
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as SortBy)}
          >
            <option value="querySimilarity-desc">Similarity (high)</option>
            <option value="querySimilarity-asc">Similarity (low)</option>
            <option value="avgSimilarity">Avg similarity</option>
            <option value="sourcePool">Source</option>
          </select>
        </div>
      </div>
      
      {/* Threshold display */}
      <div className="threshold-display">
        Threshold: <span className="threshold-value">{threshold.toFixed(2)}</span>
      </div>
      
      {/* Virtualized list */}
      <div
        ref={parentRef}
        className="result-list"
        role="list"
        aria-label="Search results"
        tabIndex={0}
      >
        <div
          style={{
            height: `${virtualizer.getTotalSize()}px`,
            width: '100%',
            position: 'relative',
          }}
        >
          {virtualizer.getVirtualItems().map((virtualItem) => {
            const item = sortedItems[virtualItem.index]
            const isSelected = item.id === selectedId
            const avgSim = avgSimilarityMap.get(item.id) || 0
            
            return (
              <div
                key={item.id}
                data-index={virtualItem.index}
                ref={virtualizer.measureElement}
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
                tabIndex={isSelected ? 0 : -1}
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
                  <p className="result-item-query">{item.query}</p>
                  <div className="result-item-scores">
                    <span className="score query-score">
                      <span className="score-label">Query:</span>
                      <span className="score-value">{item.querySimilarity.toFixed(2)}</span>
                    </span>
                    <span className="score avg-score">
                      <span className="score-label">Avg:</span>
                      <span className="score-value">{avgSim.toFixed(2)}</span>
                    </span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
        
        {/* Empty state */}
        {sortedItems.length === 0 && (
          <div className="result-list-empty">
            <p>No results match the current threshold.</p>
            <p className="hint">Try lowering the similarity threshold.</p>
          </div>
        )}
      </div>
    </div>
  )
}