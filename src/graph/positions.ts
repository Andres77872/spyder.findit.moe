import { arrangeCloud } from './cloud'
import type { GraphLink, GraphNode, ResultItem } from '../types'

export type Position = Pick<GraphNode, 'id' | 'x' | 'y' | 'z'>
export type LayoutRequest = { ids: string[]; links: GraphLink[] }

// Two independent angular steps fill a volume. Cube-root spacing keeps the
// density roughly constant as the result set grows, including in the fallback.
export function seedCloud<T extends { id: string }>(items: T[]): (T & Position)[] {
  const turn = Math.PI * (3 - Math.sqrt(5))
  return items.map((item, index) => {
    const radius = 198 * Math.cbrt(index)
    const angle = index * turn
    const latitude = 2 * ((index * (Math.SQRT2 - 1)) % 1) - 1
    const ring = radius * Math.sqrt(1 - latitude * latitude)
    return {
      ...item,
      x: Math.cos(angle) * ring,
      y: Math.sin(angle) * ring,
      z: latitude * radius,
    }
  })
}

export function spreadCloud<T extends { id: string }>(items: T[]) {
  return arrangeCloud(seedCloud(items))
}

// Alternate the nearest images in front of and behind the anchor. The order
// still runs clockwise from the top, matching the ranks in the inspector.
export function layoutNeighborhood(center: ResultItem, peers: ResultItem[]): GraphNode[] {
  const depths = [94, -124, 114, -118, 126]
  return [
    { ...center, x: 0, y: 0, z: 0 },
    ...peers.map((peer, index) => {
      const angle = index * (peers.length === 2 ? 2.55 : 2 * Math.PI / peers.length)
      return { ...peer, x: 152 * Math.sin(angle), y: 152 * Math.cos(angle), z: depths[index % depths.length] }
    }),
  ]
}
