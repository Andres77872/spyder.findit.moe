import type { GraphLink } from '../types'

// These are display budgets, never cutoffs for the underlying similarity calculation.
const OVERVIEW_NEIGHBORS = 2
// More constraints keep clusters together when two neighbors alone form long chains.
const LAYOUT_NEIGHBORS = 8
export const CLOSEST_COUNT = 5

export interface Neighbor {
  id: string
  value: number
  link: GraphLink
}

export interface Connections {
  overview: GraphLink[]
  layoutLinks: GraphLink[]
  ranked: GraphLink[]
  neighbors: Map<string, Neighbor[]>
}

/**
 * Keep the two nearest links per image plus a maximum spanning forest.
 * Processing from strongest to weakest preserves every component at every
 * inclusive threshold. Filtering the overview never reconnects a gap.
 */
export function indexConnections(links: GraphLink[]): Connections {
  const overview: GraphLink[] = []
  const layoutLinks: GraphLink[] = []
  const neighbors = new Map<string, Neighbor[]>()
  const parent = new Map<string, string>()

  function root(id: string): string {
    const next = parent.get(id)
    if (!next) return id
    const result = root(next)
    parent.set(id, result)
    return result
  }

  function connect(id: string, peer: string, link: GraphLink) {
    const entries = neighbors.get(id) ?? []
    entries.push({ id: peer, value: link.value, link })
    neighbors.set(id, entries)
    return entries.length
  }

  const ranked = [...links].sort((a, b) => b.value - a.value)
  for (const link of ranked) {
    const { source, target } = link
    const rank = Math.min(connect(source, target, link), connect(target, source, link))
    const from = root(source)
    const to = root(target)
    if (from !== to) parent.set(from, to)
    if (from !== to || rank <= OVERVIEW_NEIGHBORS) overview.push(link)
    if (from !== to || rank <= LAYOUT_NEIGHBORS) layoutLinks.push(link)
  }
  return { overview, layoutLinks, ranked, neighbors }
}

// Both the full and the reduced buffers are in descending order.
export function countAtThreshold(links: GraphLink[], threshold: number) {
  let lower = 0
  let upper = links.length
  while (lower < upper) {
    const mid = (lower + upper) >>> 1
    if (links[mid].value >= threshold) lower = mid + 1
    else upper = mid
  }
  return lower
}

export function closestNeighbors(index: Connections, id: string | null, threshold: number): Neighbor[] {
  const peers = id && index.neighbors.get(id)
  if (!peers) return []
  return peers.slice(0, CLOSEST_COUNT).filter(peer => peer.value >= threshold)
}
