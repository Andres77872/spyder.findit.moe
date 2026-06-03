import type { GraphLink, ResultItem, SearchResultAPIItem } from '../types'
import {
  computeMaxEdgeSimilarity,
  cosineSimilarity,
  extractSourcePool,
  generateNodeId,
} from '../types'

export const MAX_VISIBLE_NODES = 128

export interface ThresholdPreservationInfo {
  preservedIds: Set<string>
  maxSimilarityById: Map<string, number>
}

/**
 * Compute all pairwise result-to-result links without threshold filtering.
 */
export function computePairwiseLinks(items: ResultItem[]): GraphLink[] {
  const links: GraphLink[] = []

  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      links.push({
        source: items[i].id,
        target: items[j].id,
        value: cosineSimilarity(items[i].vector, items[j].vector),
      })
    }
  }

  return links
}

export function filterLinksByThreshold(
  links: GraphLink[],
  threshold: number
): GraphLink[] {
  return links.filter(link => link.value >= threshold)
}

export function getThresholdPreservationInfo(
  items: ResultItem[],
  threshold: number,
  selectedNodeId: string | null
): ThresholdPreservationInfo {
  const thresholdedLinks = filterLinksByThreshold(computePairwiseLinks(items), threshold)
  const maxSimilarityById = new Map<string, number>()

  for (const item of items) {
    maxSimilarityById.set(item.id, computeMaxEdgeSimilarity(item.id, thresholdedLinks))
  }

  const preservedIds = new Set<string>()
  if (selectedNodeId && items.some(item => item.id === selectedNodeId)) {
    const selectedMaxSimilarity = maxSimilarityById.get(selectedNodeId) ?? 0
    if (selectedMaxSimilarity < threshold) {
      preservedIds.add(selectedNodeId)
    }
  }

  return { preservedIds, maxSimilarityById }
}

/**
 * Filter nodes using max-edge threshold semantics while preserving selection.
 */
export function filterNodesByThreshold(
  items: ResultItem[],
  threshold: number,
  selectedNodeId: string | null
): ResultItem[] {
  const { maxSimilarityById } = getThresholdPreservationInfo(items, threshold, selectedNodeId)

  return items.filter(item => {
    if (item.id === selectedNodeId) return true
    return (maxSimilarityById.get(item.id) ?? 0) >= threshold
  })
}

/**
 * Enforce the visible node cap while preserving existing generation/query-similarity ordering.
 */
export function pruneNodesFIFO(
  items: ResultItem[],
  max: number = MAX_VISIBLE_NODES
): ResultItem[] {
  if (items.length <= max) return items

  const sorted = [...items].sort((a, b) => {
    if (a.generation === 0 && b.generation !== 0) return -1
    if (a.generation !== 0 && b.generation === 0) return 1
    return b.querySimilarity - a.querySimilarity
  })

  return sorted.slice(0, max)
}

/**
 * Convert raw API items into app ResultItems. Deduplication remains App-owned.
 */
export function processApiItems(
  items: SearchResultAPIItem[],
  queryVector: number[] | null,
  generation: number = 0
): ResultItem[] {
  return items
    .map((item): ResultItem | null => {
      const img = item.content?.[0]?.img
      const query = item.content?.[0]?.query
      if (!img || !query || !Array.isArray(item.vector)) return null

      const querySimilarity = queryVector
        ? cosineSimilarity(queryVector, item.vector)
        : 0

      return {
        id: generateNodeId(img),
        vector: item.vector,
        img,
        query,
        querySimilarity,
        generation,
        sourcePool: extractSourcePool(img),
      }
    })
    .filter((item): item is ResultItem => item !== null)
}
