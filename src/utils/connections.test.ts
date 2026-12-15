import { describe, expect, it } from 'vitest'
import { closestNeighbors, countAtThreshold, indexConnections } from './connections'
import type { GraphLink } from '../types'

function link(source: string, target: string, value: number) {
  return { source, target, value }
}

function components(ids: string[], edges: GraphLink[]) {
  const pending = new Set(ids)
  const groups: string[][] = []
  for (const id of pending) {
    const reachable = new Set([id])
    for (const current of reachable) {
      pending.delete(current)
      for (const edge of edges) {
        if (current === edge.source) reachable.add(edge.target)
        if (current === edge.target) reachable.add(edge.source)
      }
    }
    groups.push([...reachable].sort())
  }
  return groups
}

describe('Similarity connections', () => {
  it('retains a bridge outside the nearest pairs and never crosses a gap above threshold', () => {
    const bridges = [link('c', 'x', 0.68), link('a', 'y', 0.59)]
    const edges = [
      link('a', 'b', 0.97), link('b', 'c', 0.93), link('a', 'c', 0.91),
      ...bridges, link('y', 'z', 0.96), link('x', 'z', 0.99), link('x', 'y', 0.91),
    ]
    const { overview } = indexConnections(edges)
    expect(overview).toContain(bridges[0])
    expect(overview).not.toContain(bridges[1])
    expect(countAtThreshold(overview, 0.68)).toBe(7)
    expect(countAtThreshold(overview, 0.69)).toBe(6)
    expect(countAtThreshold(overview, 1)).toBe(0)
    expect(countAtThreshold([], 0)).toBe(0)
  })

  it('preserves connected components at every distinct score including ties', () => {
    const ids = Array.from({ length: 25 }, (_, i) => String(i))
    const edges = ids.flatMap((a, i) => ids.slice(i + 1).map((b, j) =>
      link(a, b, ((i * 11 + j * 13) % 19) / 19)))
    const { overview, ranked } = indexConnections(edges)
    expect(overview.length).toBeLessThan(edges.length)
    for (const threshold of new Set([1, ...edges.map(edge => edge.value)])) {
      const reduced = overview.slice(0, countAtThreshold(overview, threshold))
      const passing = edges.filter(edge => edge.value >= threshold)
      expect(components(ids, reduced)).toEqual(components(ids, passing))
      expect(countAtThreshold(ranked, threshold)).toBe(passing.length)
      expect(reduced.every(edge => passing.includes(edge))).toBe(true)
    }
  })

  it('limits the overview of 128 images and keeps the full set available for inspection', () => {
    const ids = Array.from({ length: 128 }, (_, i) => String(i))
    const edges = ids.flatMap((a, i) => ids.slice(i + 1).map((b, j) => link(a, b, 1 - j / 128)))
    const index = indexConnections(edges)
    expect(index.ranked).toHaveLength(8128)
    expect(index.overview.length).toBeLessThanOrEqual(3 * 128 - 1)
    for (const id of ids) {
      const nearest = index.neighbors.get(id)!
      expect(nearest).toHaveLength(127)
      expect(nearest.slice(0, 2).every(peer => index.overview.includes(peer.link))).toBe(true)
    }
    expect(closestNeighbors(index, '0', 0).map(peer => peer.id)).toEqual(['1', '2', '3', '4', '5'])
    expect(closestNeighbors(index, '0', 1).map(peer => peer.id)).toEqual(['1'])
    expect(closestNeighbors(index, 'last', 0)).toEqual([])
    expect(closestNeighbors(index, null, 0)).toEqual([])
    expect(index.ranked).not.toBe(edges)
    expect(edges[1].value).toBeLessThan(1)
  })
})
