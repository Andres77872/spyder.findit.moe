import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual'
import type { GraphLink, ResultItem, SortBy } from '../types'
import { percent, postLabel } from '../types'
import './ResultList.css'

interface ResultListProps {
  items: ResultItem[]
  links: GraphLink[]
  selectedId: string | null
  preservedIds?: ReadonlySet<string>
  threshold: number
  sortBy: SortBy
  emptyReason?: 'awaiting' | 'empty' | 'filtered' | 'loading'
  emptyDetail?: string | null
  onSelect: (id: string) => void
  onPreview?: (id: string | null) => void
  onSortChange: (sortBy: SortBy) => void
}

function linkAverages(links: GraphLink[]) {
  const totals = new Map<string, { sum: number; count: number }>()
  for (const link of links) {
    for (const id of [link.source, link.target]) {
      const entry = totals.get(id) ?? { sum: 0, count: 0 }
      entry.sum += link.value
      entry.count++
      totals.set(id, entry)
    }
  }
  return new Map([...totals].map(([id, { sum, count }]) => [id, sum / count]))
}

export default memo(function ResultList({
  items, links, selectedId, preservedIds, threshold, sortBy, emptyReason = 'filtered',
  emptyDetail, onSelect, onPreview, onSortChange,
}: ResultListProps) {
  const parent = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<string | null>(null)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const averages = useMemo(() => sortBy === 'avgSimilarity' ? linkAverages(links) : null, [links, sortBy])
  const sorted = useMemo(() => {
    const compare = {
      'querySimilarity-desc': (a: ResultItem, b: ResultItem) => b.querySimilarity - a.querySimilarity,
      'querySimilarity-asc': (a: ResultItem, b: ResultItem) => a.querySimilarity - b.querySimilarity,
      avgSimilarity: (a: ResultItem, b: ResultItem) => (averages?.get(b.id) ?? 0) - (averages?.get(a.id) ?? 0),
      sourcePool: (a: ResultItem, b: ResultItem) => a.sources[0].pool.localeCompare(b.sources[0].pool),
    }
    return [...items].sort(compare[sortBy])
  }, [items, sortBy, averages])

  const selectedIndex = sorted.findIndex(item => item.id === selectedId)
  const focusIndex = sorted.findIndex(item => item.id === focusedId)
  const activeIndex = focusIndex >= 0 ? focusIndex : Math.max(selectedIndex, 0)
  const keyFor = useCallback((index: number) => sorted[index].id, [sorted])
  const virtualizer = useVirtualizer({
    count: sorted.length,
    getScrollElement: () => parent.current,
    estimateSize: () => 78,
    getItemKey: keyFor,
    overscan: 4,
    // Keep one roving tab stop mounted even after scrolling the list with a wheel.
    rangeExtractor: range => {
      const indices = defaultRangeExtractor(range)
      if (sorted.length && !indices.includes(activeIndex)) {
        indices.push(activeIndex)
        indices.sort((a, b) => a - b)
      }
      return indices
    },
  })

  useLayoutEffect(() => {
    if (selectedIndex >= 0) {
      virtualizer.scrollToIndex(selectedIndex, { align: 'auto' })
      setFocusedId(selectedId)
    }
  }, [selectedId, selectedIndex, virtualizer])

  function move(index: number) {
    const next = Math.max(0, Math.min(index, sorted.length - 1))
    pendingFocus.current = sorted[next].id
    setFocusedId(sorted[next].id)
    virtualizer.scrollToIndex(next, { align: 'auto' })
    const target = parent.current?.querySelector<HTMLElement>(`[data-index="${next}"]`)
    if (target) {
      pendingFocus.current = null
      target.focus({ preventScroll: true })
    }
  }

  return (
    <div className="result-list-container">
      <header className="result-list-header">
        <h2>Matches <span>{items.length}</span></h2>
        <select id="sort-select" aria-label="Sort matches" className="sort-select" value={sortBy}
          onChange={event => onSortChange(event.target.value as SortBy)}>
          <option value="querySimilarity-desc">Highest match</option>
          <option value="querySimilarity-asc">Lowest match</option>
          <option value="avgSimilarity">Avg. connection</option>
          <option value="sourcePool">Source</option>
        </select>
      </header>
      <p id="result-list-description" className="sr-only">
        Match percentages compare with the upload. Link threshold {percent(threshold)}.
        Use arrow keys to move and Enter or Space to inspect.
      </p>
      <div ref={parent} className="result-list"
        role={items.length ? 'listbox' : undefined} aria-label={items.length ? 'Search results' : undefined}
        aria-describedby="result-list-description" onPointerLeave={() => onPreview?.(null)}>
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
          {virtualizer.getVirtualItems().map(({ index, start }) => {
            const item = sorted[index]
            const label = postLabel(item.sources[0])
            const selected = item.id === selectedId
            const preserved = preservedIds?.has(item.id)
            const score = averages ? averages.get(item.id) : item.querySimilarity
            const description = score === undefined ? 'No connections'
              : `${averages ? 'Average connection' : 'Similarity to upload'} ${percent(score)}`
            return (
              <div key={item.id} data-index={index}
                ref={element => {
                  if (element && pendingFocus.current === item.id) {
                    pendingFocus.current = null
                    element.focus({ preventScroll: true })
                  }
                }}
                style={{ transform: `translateY(${start}px)` }}
                className={`result-item${selected ? ' selected' : ''}`}
                role="option" aria-selected={selected} aria-setsize={sorted.length} aria-posinset={index + 1}
                aria-label={`${label}. ${description}.${preserved ? ' Shown because selected despite current threshold.' : ''}`}
                tabIndex={activeIndex === index ? 0 : -1}
                onPointerEnter={() => onPreview?.(item.id)}
                onFocus={event => {
                  setFocusedId(item.id)
                  if (event.currentTarget.matches(':focus-visible')) onPreview?.(item.id)
                }}
                onBlur={() => onPreview?.(null)}
                onClick={() => onSelect(item.id)}
                onKeyDown={event => {
                  const next = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: sorted.length - 1 }[event.key]
                  if (next !== undefined) {
                    event.preventDefault()
                    move(next)
                  } else if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelect(item.id)
                  }
                }}>
                <div className="result-item-thumbnail" style={{ backgroundColor: item.color }}>
                  <img src={item.preview} alt={label} decoding="async" loading="lazy" key={item.preview}
                    onError={event => { event.currentTarget.hidden = true }} />
                  {item.generation > 0 && <span className="generation-badge">+{item.generation}</span>}
                </div>
                <div className="result-item-content">
                  <div className="result-item-topline">
                    <p className="result-item-query">{item.sources[0].pool}</p>
                    <strong className="query-score">{score === undefined ? '—' : percent(score)}</strong>
                  </div>
                  <div className="result-item-meta">
                    <span>#{item.sources[0].id}</span>
                    {preserved ? <span className="kept" aria-label="Shown because selected despite current threshold">Shown because selected</span>
                      : <span>{item.sources.length} {item.sources.length === 1 ? 'post' : 'posts'}</span>}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
        {!items.length && (
          <div className="result-list-empty">
            <h3>{emptyReason === 'loading' ? (emptyDetail || 'Searching for similar images')
              : emptyReason === 'empty' ? 'No similar images came back' : 'No visible matches'}</h3>
            <p className="hint">{emptyReason === 'loading' ? 'Preparing your list.'
              : emptyReason === 'empty' ? 'Try other sources or another image.'
                : 'Lower the link threshold to see more results.'}</p>
          </div>
        )}
      </div>
    </div>
  )
})
