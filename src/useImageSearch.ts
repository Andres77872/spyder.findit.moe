import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, findit } from './api/findit'
import type { Encoding } from './api/v4'
import type { ResultItem } from './types'
import { mergeExpansion, toResults } from './utils/graphData'

interface SearchMap {
  encoding: Encoding
  pools: string[]
  initial: ResultItem[]
  items: ResultItem[]
}

type Operation =
  | { type: 'search'; pools?: string[] }
  | { type: 'expand'; item: ResultItem }

const EMPTY_TRAIL = { ids: [] as string[], index: -1, open: false }
const MAX_VISITS = 50

export function useImageSearch(file: File) {
  const [map, setMap] = useState<SearchMap | null>(null)
  const [trail, setTrail] = useState(EMPTY_TRAIL)
  const selectedId = trail.open ? trail.ids[trail.index] : null
  const setSelectedId = useCallback((id: string | null) => {
    setTrail(previous => {
      if (!id) return { ...previous, open: false }
      if (previous.ids[previous.index] === id) return previous.open ? previous : { ...previous, open: true }
      const ids = [...previous.ids.slice(0, previous.index + 1), id].slice(-MAX_VISITS)
      return { ids, index: ids.length - 1, open: true }
    })
  }, [])

  // Expansion may replace older results. Skip missing images without fetching them again.
  function historyStep(direction: -1 | 1) {
    if (!trail.open) return
    for (let i = trail.index + direction; i >= 0 && i < trail.ids.length; i += direction) {
      if (trail.ids[i] !== selectedId && map?.items.some(item => item.id === trail.ids[i])) {
        return () => setTrail({ ...trail, index: i })
      }
    }
  }
  const [catalog, setCatalog] = useState<string[] | null>(null)
  const [selectedPools, setSelectedPools] = useState<string[] | undefined>()
  const [status, setStatus] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [failure, setFailure] = useState<{ message: string; operation: Operation } | null>(null)
  const [retryAfter, setRetryAfter] = useState(0)
  const pending = useRef<AbortController | null>(null)
  const encoding = useRef<Encoding | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    findit.sources(controller.signal).then(setCatalog).catch(() => {
      // An omitted pool uses all V4 sources. A successful page also reports the effective catalog.
      if (!controller.signal.aborted) setCatalog(current => current ?? [])
    })
    return () => {
      controller.abort()
      pending.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (!retryAfter) return
    const timer = setTimeout(() => setRetryAfter(seconds => seconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [retryAfter])

  async function run(operation: Operation) {
    if (pending.current || retryAfter || (operation.type === 'search' && operation.pools?.length === 0)) return
    const controller = new AbortController()
    pending.current = controller
    const { signal } = controller
    setFailure(null)
    setNotice(null)
    try {
      if (operation.type === 'search') {
        if (!encoding.current) {
          setStatus('Processing selected image for similar-image search')
          const encoded = await findit.encode(file, signal)
          if (signal.aborted) return
          encoding.current = encoded
        }
        setStatus('Searching for similar images')
        const result = await findit.search(encoding.current, operation.pools, signal)
        if (signal.aborted) return
        const items = toResults(result.items, encoding.current.vector, 0)
        setMap({ encoding: encoding.current, pools: result.pools, initial: items, items })
        setTrail(EMPTY_TRAIL)
        if (!operation.pools) setCatalog(current => current?.length ? current : result.pools)
        setRetryAfter(result.retryAfter ?? 0)
        setNotice(result.notice ?? null)
      } else if (map) {
        setStatus('Searching for similar images from this result')
        const { item } = operation
        const known = new Set(map.items.map(hit => hit.id))
        const result = await findit.expand(item.sources[0].query, map.pools, known, signal)
        if (signal.aborted) return
        const { items, added, replaced } = mergeExpansion(map.items, result.items, map.encoding.vector, item.id)
        setMap({ ...map, items })
        setSelectedId(item.id)
        const summary = added
          ? `${added} added${replaced ? `, ${replaced} replaced` : ''}.`
          : 'No new matches found in this search.'
        setNotice([summary, result.notice].filter(Boolean).join(' '))
      }
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof ApiError) {
        setRetryAfter(error.retryAfter)
        // A new deployment can invalidate a previously encoded vector.
        if (error.code === 'SEARCH_INPUT_INVALID' && operation.type === 'search') encoding.current = null
      }
      setFailure({ operation, message: error instanceof Error ? error.message : 'FindIt search failed.' })
    } finally {
      if (pending.current === controller) {
        pending.current = null
        if (!signal.aborted) setStatus(null)
      }
    }
  }

  function cancel() {
    pending.current?.abort()
    pending.current = null
    setStatus(null)
  }

  function reset() {
    if (!map || pending.current) return
    setMap({ ...map, items: map.initial })
    setTrail(EMPTY_TRAIL)
    setNotice(null)
    setFailure(null)
  }

  return {
    map, selectedId, setSelectedId, cancel, catalog, selectedPools, setSelectedPools,
    back: historyStep(-1), forward: historyStep(1),
    status, notice, error: failure?.message ?? null, retryAfter, reset,
    search: () => run({ type: 'search', pools: selectedPools ?? (catalog?.length ? catalog : undefined) }),
    expand: (item: ResultItem) => run({ type: 'expand', item }),
    retry: failure ? () => run(failure.operation) : undefined,
  }
}
