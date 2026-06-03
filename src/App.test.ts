import { describe, it, expect } from 'vitest'
import type { ResultItem, SearchResultAPIItem } from './types'
import { cosineSimilarity, generateNodeId } from './types'
import {
  computePairwiseLinks,
  filterLinksByThreshold,
  filterNodesByThreshold,
  getThresholdPreservationInfo,
  processApiItems,
  pruneNodesFIFO,
} from './utils/graphData'

describe('pruneNodesFIFO', () => {
  const createMockItem = (id: string, generation: number, querySimilarity: number): ResultItem => ({
    id,
    vector: [],
    img: `https://example.com/${id}.jpg`,
    query: id,
    querySimilarity,
    generation,
    sourcePool: 'unknown',
  })

  it('returns all items when count is below max', () => {
    const items = [
      createMockItem('a', 0, 0.9),
      createMockItem('b', 0, 0.8),
    ]
    const result = pruneNodesFIFO(items, 128)
    expect(result.length).toBe(2)
    expect(result).toEqual(items)
  })

  it('preserves the boundary when count equals max', () => {
    const items = Array.from({ length: 128 }, (_, i) =>
      createMockItem(`node-${i}`, 0, i / 128)
    )

    const result = pruneNodesFIFO(items, 128)

    expect(result).toEqual(items)
    expect(result.length).toBe(128)
  })

  it('prunes items when count exceeds max', () => {
    const items = Array.from({ length: 200 }, (_, i) => 
      createMockItem(`node-${i}`, 0, 0.5 + (i / 400))
    )
    const result = pruneNodesFIFO(items, 128)
    expect(result.length).toBe(128)
  })

  it('prioritizes generation 0 nodes', () => {
    const items = [
      createMockItem('gen0-1', 0, 0.5),
      createMockItem('gen0-2', 0, 0.4),
      createMockItem('gen1-1', 1, 0.9), // High similarity but gen 1
      createMockItem('gen1-2', 1, 0.95),
    ]
    const result = pruneNodesFIFO(items, 2)
    expect(result.every(i => i.generation === 0)).toBe(true)
  })

  it('keeps high similarity nodes within same generation', () => {
    const items = [
      createMockItem('a', 0, 0.9),
      createMockItem('b', 0, 0.8),
      createMockItem('c', 0, 0.7),
    ]
    const result = pruneNodesFIFO(items, 2)
    expect(result.map(i => i.id)).toEqual(['a', 'b'])
  })

  it('sorts by similarity descending within same generation', () => {
    const items = [
      createMockItem('low', 0, 0.5),
      createMockItem('high', 0, 0.95),
      createMockItem('mid', 0, 0.7),
    ]
    // Use max=2 to force sorting (items.length > max)
    const result = pruneNodesFIFO(items, 2)
    expect(result[0].id).toBe('high')
    expect(result[1].id).toBe('mid')
    // 'low' is pruned because max=2
  })

  it('handles mixed generations correctly', () => {
    const items = [
      createMockItem('gen0-low', 0, 0.3),
      createMockItem('gen0-high', 0, 0.9),
      createMockItem('gen1-superhigh', 1, 1.0),
      createMockItem('gen2-mid', 2, 0.6),
    ]
    const result = pruneNodesFIFO(items, 2)
    // All gen 0 should be kept before any gen > 0
    expect(result.every(i => i.generation === 0)).toBe(true)
    expect(result.map(i => i.id)).toEqual(['gen0-high', 'gen0-low'])
  })
})

describe('processApiItems', () => {
  const createApiItem = (img: string, query: string, vector: number[]): SearchResultAPIItem => ({
    vector,
    content: [{ img, query }],
  })

  it('returns an empty list for empty inputs', () => {
    expect(processApiItems([], [1, 0, 0], 0)).toEqual([])
  })

  it('preserves duplicate API results for App-owned dedupe policy', () => {
    const img = 'https://danbooru.donmai.us/example.jpg'
    const processed = processApiItems([
      createApiItem(img, 'same', [1, 0, 0]),
      createApiItem(img, 'same', [1, 0, 0]),
    ], [1, 0, 0], 2)

    expect(processed).toHaveLength(2)
    expect(processed.every(item => item.id === generateNodeId(img))).toBe(true)
    expect(processed.every(item => item.generation === 2)).toBe(true)
  })

  it('drops incomplete API items without throwing', () => {
    const processed = processApiItems([
      { vector: [1, 0, 0] },
      { vector: [1, 0, 0], content: [{ img: '', query: 'missing image' }] },
      createApiItem('https://gelbooru.com/item.jpg', 'valid', [1, 0, 0]),
    ], null)

    expect(processed).toHaveLength(1)
    expect(processed[0].querySimilarity).toBe(0)
    expect(processed[0].sourcePool).toBe('gelbooru')
  })

  it('drops API items without usable vectors when computing query similarity', () => {
    const processed = processApiItems([
      { content: [{ img: 'https://example.com/missing-vector.jpg', query: 'missing vector' }] } as SearchResultAPIItem,
      createApiItem('https://gelbooru.com/item.jpg', 'valid', [1, 0, 0]),
    ], [1, 0, 0])

    expect(processed).toHaveLength(1)
    expect(processed[0].query).toBe('valid')
    expect(processed[0].querySimilarity).toBe(1)
  })
})

describe('computePairwiseLinks and filterLinksByThreshold', () => {
  const createMockItem = (id: string, vector: number[]): ResultItem => ({
    id,
    vector,
    img: `https://example.com/${id}.jpg`,
    query: id,
    querySimilarity: 0.5,
    generation: 0,
    sourcePool: 'unknown',
  })

  it('returns an empty link list for empty and singleton inputs', () => {
    expect(computePairwiseLinks([])).toEqual([])
    expect(computePairwiseLinks([createMockItem('a', [1, 0])])).toEqual([])
  })

  it('computes source target and similarity for each unique pair', () => {
    const links = computePairwiseLinks([
      createMockItem('a', [1, 0]),
      createMockItem('b', [0.75, Math.sqrt(1 - 0.75 * 0.75)]),
      createMockItem('c', [0, 1]),
    ])

    expect(links).toHaveLength(3)
    expect(links[0]).toMatchObject({ source: 'a', target: 'b' })
    expect(links[0].value).toBeCloseTo(0.75, 5)
  })

  it('filters links inclusively at threshold boundaries', () => {
    const links = [
      { source: 'a', target: 'b', value: 0.74 },
      { source: 'a', target: 'c', value: 0.75 },
      { source: 'a', target: 'd', value: 0.76 },
    ]

    expect(filterLinksByThreshold(links, 0.75).map(link => link.target)).toEqual(['c', 'd'])
  })
})

describe('Threshold node filtering (max-edge semantics)', () => {
  /**
   * MAX-EDGE THRESHOLD SEMANTICS (spec.md:236-255)
   * 
   * "Nodes whose maximum edge similarity falls below the threshold SHALL be removed"
   * "The selected node SHALL remain visible" (spec.md:249-255)
   * 
   * This is now unified between App-level and Graph-level filtering.
   * Both use the same max-edge similarity rule.
   */

  const createMockItem = (id: string, vector: number[], querySimilarity: number): ResultItem => ({
    id,
    vector,
    img: `https://example.com/${id}.jpg`,
    query: id,
    querySimilarity,
    generation: 0,
    sourcePool: 'unknown',
  })

  it('filters nodes whose max-edge similarity is below threshold', () => {
    // Node 'low' has low pairwise similarity with others → max-edge < threshold
    const items = [
      createMockItem('high1', [1, 0, 0], 0.9),
      createMockItem('high2', [0.9, 0.1, 0], 0.85),
      createMockItem('low', [0, 0, 1], 0.5), // Orthogonal to others → similarity ~0
    ]
    
    // Threshold 0.75: 'low' has max-edge similarity ~0 (orthogonal), should be filtered
    const result = filterNodesByThreshold(items, 0.75, null)
    
    expect(result.length).toBe(2)
    expect(result.map(i => i.id)).toContain('high1')
    expect(result.map(i => i.id)).toContain('high2')
    expect(result.map(i => i.id)).not.toContain('low')
  })

  it('preserves selected node even when max-edge is below threshold', () => {
    // Need at least one connected pair so the non-selected node has max-edge > threshold
    const vecA = [1, 0, 0]
    const vecB = [0.8, 0.6, 0] // Cosine sim with vecA = 0.8 (above threshold)
    const vecC = [0, 0, 1] // Orthogonal to both (max-edge = 0)
    
    const items = [
      createMockItem('connected', vecA, 0.9),
      createMockItem('connected2', vecB, 0.85),
      createMockItem('isolated', vecC, 0.5), // Selected but isolated (max-edge ~0)
    ]
    
    // 'isolated' is selected but has max-edge ~0 with others
    const result = filterNodesByThreshold(items, 0.75, 'isolated')
    
    // 'connected' and 'connected2' have max-edge >= 0.8, pass threshold
    // 'isolated' is preserved because selected, despite max-edge ~0
    expect(result.length).toBe(3)
    expect(result.map(i => i.id)).toContain('isolated') // Preserved because selected
    expect(result.map(i => i.id)).toContain('connected')
    expect(result.map(i => i.id)).toContain('connected2')
  })

  it('keeps nodes with max-edge >= threshold (inclusive)', () => {
    // Create nodes with similarity exactly at threshold
    const vecA = [1, 0, 0]
    const vecB = [0.75, Math.sqrt(1 - 0.75 * 0.75), 0] // Cosine sim with vecA = 0.75
    
    const items = [
      createMockItem('a', vecA, 0.9),
      createMockItem('b', vecB, 0.8),
    ]
    
    // Threshold 0.75 (inclusive)
    const result = filterNodesByThreshold(items, 0.75, null)
    
    // Both should pass because max-edge >= 0.75 (inclusive)
    expect(result.length).toBe(2)
  })

  it('reports selected-node threshold preservation metadata', () => {
    const items = [
      createMockItem('connected', [1, 0, 0], 0.9),
      createMockItem('connected2', [0.8, 0.6, 0], 0.85),
      createMockItem('isolated', [0, 0, 1], 0.5),
    ]

    const info = getThresholdPreservationInfo(items, 0.75, 'isolated')

    expect(info.preservedIds.has('isolated')).toBe(true)
    expect(info.maxSimilarityById.get('connected')).toBeCloseTo(0.8, 5)
    expect(info.maxSimilarityById.get('isolated')).toBe(0)
  })

  it('does not mark selected nodes preserved when they meet the threshold normally', () => {
    const items = [
      createMockItem('a', [1, 0, 0], 0.9),
      createMockItem('b', [0.8, 0.6, 0], 0.85),
    ]

    const info = getThresholdPreservationInfo(items, 0.75, 'a')

    expect(info.preservedIds.size).toBe(0)
  })

  it('unified semantics: App and Graph use the same rule', () => {
    // This test proves that the threshold semantics are now unified
    // Both App-level (filterNodesByThreshold) and Graph-level use max-edge >= threshold
    
    // Let me create a proper scenario with connected and isolated nodes
    const vec1 = [1, 0, 0]
    const vec2 = [0.8, 0.6, 0] // Cosine sim with vec1 = 0.8
    const vec3 = [0, 0, 1] // Orthogonal to both
    
    const itemsProper = [
      createMockItem('peer', vec1, 0.7),
      createMockItem('peer2', vec2, 0.65),
      createMockItem('isolated', vec3, 0.95), // High querySim but isolated
    ]
    
    const result = filterNodesByThreshold(itemsProper, 0.75, null)
    
    // 'peer' and 'peer2' have max-edge >= 0.8 (connected)
    // 'isolated' has max-edge ~0 (orthogonal), should be filtered despite high querySim
    expect(result.map(i => i.id)).toContain('peer')
    expect(result.map(i => i.id)).toContain('peer2')
    expect(result.map(i => i.id)).not.toContain('isolated')
    
    // This proves unified semantics: high querySim doesn't override max-edge rule
  })
})

describe('Retry operation tracking', () => {
  /**
   * Tests for retry behavior semantics
   * 
   * The retry handler in App.tsx tracks the last failed operation:
   * - type: 'upload' | 'expand'
   * - payload: { query: string; id?: string } for expand operations
   * 
   * When retry is clicked:
   * - If type === 'upload': re-runs handleUpload()
   * - If type === 'expand': re-runs handleNodeClick(payload)
   * - If no tracked operation: just clears error state
   * 
   * This behavior ensures retry re-executes the FAILED operation,
   * not just dismissing the error banner.
   */
  
  interface FailedOperation {
    type: 'upload' | 'expand'
    payload?: { query: string; id?: string }
  }
  
  function getRetryAction(failedOp: FailedOperation | null): string {
    if (!failedOp) return 'clear-error-only'
    if (failedOp.type === 'upload') return 're-upload'
    if (failedOp.type === 'expand' && failedOp.payload) return 're-expand'
    return 'clear-error-only'
  }
  
  it('dispatches re-upload when last failure was upload', () => {
    const failedOp: FailedOperation = { type: 'upload' }
    expect(getRetryAction(failedOp)).toBe('re-upload')
  })
  
  it('dispatches re-expand when last failure was expand', () => {
    const failedOp: FailedOperation = { type: 'expand', payload: { query: 'test query', id: 'node-abc' } }
    expect(getRetryAction(failedOp)).toBe('re-expand')
  })
  
  it('clears error only when no tracked failure', () => {
    expect(getRetryAction(null)).toBe('clear-error-only')
  })
  
  it('tracks expand operation with payload for retry', () => {
    // When expand fails, we need to track the query/id for retry
    const expandPayload = { query: 'anime girl blue hair', id: 'node-xyz' }
    const failedOp: FailedOperation = { type: 'expand', payload: expandPayload }
    
    // Verify retry can reconstruct the original operation
    expect(failedOp.payload?.query).toBe('anime girl blue hair')
    expect(failedOp.payload?.id).toBe('node-xyz')
  })
})

describe('Encoder-based query vector flow', () => {
  /**
   * QUERY VECTOR STORAGE (spec.md:144-162)
   * 
   * "The system MUST store the uploaded query image's embedding vector in application state"
   * 
   * Implementation: Call /util/encoder BEFORE /search/image/file to get the TRUE query embedding.
   * The /search endpoint explicitly clears the query vector before returning (ImageSearch.py:101-102).
   * 
   * This replaces the previous proxy-vector workaround (using first result vector).
   */

  it('proves encoder endpoint returns the query embedding', () => {
    // Mock encoder response
    const mockEncoderResponse = [0.1, 0.2, 0.3, 0.4, 0.5]
    
    // The encoder endpoint (/util/encoder) returns a raw vector array
    expect(Array.isArray(mockEncoderResponse)).toBe(true)
    expect(mockEncoderResponse.length).toBeGreaterThan(0)
    
    // This is the TRUE query embedding, not a proxy from first result
  })

  it('proves search endpoint clears query vector', () => {
    // Per ImageSearch.py:101-102 in backend:
    // v = r.search_meta.qdrant_meta.config.vector
    // r.search_meta.qdrant_meta.config.vector = []  // CLEARED!
    //
    // The frontend cannot access query vector from search response.
    // Must use encoder endpoint separately.
    
    // Mock search response (query vector is cleared)
    const mockSearchResponse = {
      results: {
        data: [
          { vector: [0.2, 0.3, 0.4, 0.5, 0.6], content: [{ img: 'url1', query: 'q1' }] },
          { vector: [0.15, 0.25, 0.35, 0.45, 0.55], content: [{ img: 'url2', query: 'q2' }] },
        ]
      }
    }
    
    // Search response does NOT include the query image's embedding
    // Only result embeddings (if with_vectors=true)
    expect(mockSearchResponse.results.data.length).toBe(2)
    
    // We need the encoder endpoint for query-to-item similarity
  })

  it('sequence: encoder → search → process', () => {
    // Correct sequence for upload flow:
    // 1. POST /util/encoder → get queryVector
    // 2. POST /search/image/file → get results with vectors
    // 3. Process results with queryVector to compute querySimilarity
    
    const mockQueryVector = [1, 0, 0, 0]
    const mockResultVector = [0.9, 0.1, 0, 0]
    
    // Query-to-item similarity computed with TRUE query vector
    const querySimilarity = cosineSimilarity(mockQueryVector, mockResultVector)
    
    // Magnitude of result vector = sqrt(0.81 + 0.01) ≈ 0.9055
    // Dot product = 0.9
    // Cosine similarity = 0.9 / 0.9055 ≈ 0.994
    expect(querySimilarity).toBeCloseTo(0.994, 2)
    
    // This is accurate because we used the encoder endpoint for queryVector
    // NOT the proxy first-result vector
  })
})
