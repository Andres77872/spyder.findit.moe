import { describe, it, expect } from 'vitest'
import { result, vector } from './test/fixtures'
import {
  MAX_VISIBLE_NODES,
  applyThreshold,
  computePairwiseLinks,
  mergeExpansion,
  preserveSelection,
  toResults,
} from './utils/graphData'

describe('V4 search map', () => {
  it('accepts a terminal empty result', () => {
    expect(toResults([], vector(), 0)).toEqual([])
  })

  it('merges repeated canonical IDs with changing media links and retains every distinct post', () => {
    const first = result(1)
    const alias = { ...result(2, 'zerochan'), id: first.id }
    const items = toResults([first, alias, first], vector(), 0)
    expect(items).toHaveLength(1)
    expect(items[0].sources.map(post => post.pool)).toEqual(['danbooru', 'zerochan'])
    expect(first.sources).toHaveLength(1)
  })

  it('keeps separate images even when their filenames match', () => {
    const first = result(1)
    const second = { ...result(2), img: first.img }
    expect(toResults([first, second], vector(), 0)).toHaveLength(2)
  })

  it('measures expanded results against the original file, independent of the anchor', () => {
    const first = result(1, 'zerochan', vector(0, 1))
    const second = result(2, 'gelbooru', vector(0.6, 0.8))
    const merged = mergeExpansion([first], [first, second, second], vector(), first.id)
    expect(merged).toMatchObject({ added: 1, replaced: 0 })
    expect(merged.items[1]).toMatchObject({ querySimilarity: 0.6, generation: 1 })
    const next = mergeExpansion(merged.items, [result(3)], vector(), second.id)
    expect(next.items[2].generation).toBe(2)
  })

  it('admits eight new images into a full 128-node map without dropping the anchor or mutating Reset', () => {
    const initial = Array.from({ length: 128 }, (_, i) => ({ ...result(i), querySimilarity: i / 128 }))
    const hits = Array.from({ length: 64 }, (_, i) => result(i + 72))
    const { items, added, replaced } = mergeExpansion(initial, hits, vector(), initial[0].id)
    expect(items).toHaveLength(MAX_VISIBLE_NODES)
    expect(added).toBe(8)
    expect(replaced).toBe(8)
    expect(items).toContain(initial[0])
    expect(items).toContain(initial[127])
    expect(items).not.toContain(initial[1])
    expect(items.filter(item => item.generation === 1)).toHaveLength(8)
    expect(initial.map(item => item.id)).toEqual(Array.from({ length: 128 }, (_, i) => `findit:${i}`))
    expect(initial.every(item => item.generation === 0)).toBe(true)
  })

  it('leaves the map unchanged if there are no new canonical IDs', () => {
    const initial = [result(1)]
    const merged = mergeExpansion(initial, [result(1)], vector(), initial[0].id)
    expect(merged.items).toBe(initial)
    expect(merged.added).toBe(0)
  })
})

describe('pairwise similarity and shared threshold', () => {
  const a = result(1)
  const b = result(2, 'gelbooru', vector(0.75, Math.sqrt(1 - 0.75 ** 2)))
  const c = result(3, 'zerochan', vector(0, -1))
  const items = [a, b, c]
  const links = computePairwiseLinks(items)

  it('computes exactly one edge per distinct pair, with no self-edge', () => {
    expect(links).toHaveLength(3)
    expect(links[0]).toEqual({ source: a.id, target: b.id, value: 0.75 })
    expect(links.every(edge => edge.source !== edge.target)).toBe(true)
    expect(computePairwiseLinks([])).toEqual([])
    expect(computePairwiseLinks([a])).toEqual([])
  })

  it('retains the edge exactly at the threshold and its two endpoints', () => {
    const graph = applyThreshold(items, links, 0.75)
    expect(graph.links).toEqual([links[0]])
    expect(graph.items).toEqual([a, b])
  })

  it('shows all nodes at zero and hides all isolated nodes at a high threshold', () => {
    expect(applyThreshold(items, links, 0).items).toBe(items)
    expect(applyThreshold(items, links, 0.99).items).toEqual([])
    expect(applyThreshold([], [], 1).items).toEqual([])
  })

  it('keeps a singleton available for inspection', () => {
    expect(applyThreshold([a], [], 0.75).items).toEqual([a])
  })

  it('preserves a selected isolated node without adding false edges', () => {
    const filtered = applyThreshold(items, links, 0.75)
    const view = preserveSelection(filtered, items, c.id)
    expect(view.items).toEqual(items)
    expect(view.preservedIds).toEqual(new Set([c.id]))
    expect(view.links).toBe(filtered.links)
    expect(filtered.items).not.toContain(c)
  })

  it('reuses the same layout on ordinary selection or deselection', () => {
    const filtered = applyThreshold(items, links, 0.75)
    for (const id of [null, 'missing', a.id, b.id]) expect(preserveSelection(filtered, items, id)).toBe(filtered)
  })
})
