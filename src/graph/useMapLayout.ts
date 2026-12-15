import { useEffect, useMemo, useState } from 'react'
import type { GraphLink, GraphNode, ResultItem } from '../types'
import type { Neighbor } from '../utils/connections'
import { layoutNeighborhood, spreadCloud, type LayoutRequest, type Position } from './positions'

interface Solution {
  items: ResultItem[]
  nodes: GraphNode[]
  fallback: boolean
}

const PENDING: GraphNode[] = []

export function useMapLayout(
  items: ResultItem[], layoutLinks: GraphLink[], anchor: ResultItem | null, neighbors: Neighbor[] | null,
  spread: boolean, ready: boolean,
) {
  const [solution, setSolution] = useState<Solution | null>(null)
  const solved = solution?.items === items
  const needsWorker = ready && !anchor && !spread && items.length > 1 && !solved

  useEffect(() => {
    if (!needsWorker) return
    let worker: Worker | undefined
    function fallback() {
      setSolution({ items, nodes: spreadCloud(items), fallback: true })
    }
    try {
      // Only IDs and reduced links cross the boundary. No vectors, filenames or media.
      worker = new Worker(new URL('./layout.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }: MessageEvent<Position[]>) => {
        const nodes = items.map((item, index) => ({ ...item, ...data[index] }))
        setSolution({ items, nodes, fallback: false })
      }
      worker.onerror = event => { event.preventDefault(); fallback() }
      worker.onmessageerror = fallback
      worker.postMessage({ ids: items.map(item => item.id), links: layoutLinks } satisfies LayoutRequest)
    } catch {
      fallback()
    }
    // A replacement search, mode change or completed layout releases this worker.
    return () => worker?.terminate()
  }, [needsWorker, items, layoutLinks])

  const nodes = useMemo(() => {
    if (!ready) return PENDING
    if (anchor && neighbors) {
      const peers = neighbors.map(peer => items.find(node => node.id === peer.id)!)
      return layoutNeighborhood(anchor, peers)
    }
    if (spread || items.length < 2) return spreadCloud(items)
    return solution?.items === items ? solution.nodes : PENDING
  }, [items, ready, anchor, neighbors, spread, solution])

  return { nodes, fallback: !anchor && !spread && solved && solution.fallback }
}
