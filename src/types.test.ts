import { describe, it, expect } from 'vitest'
import {
  cosineSimilarity,
  generateNodeId,
  getNodeSizeTier,
  getNodeSize,
  extractSourcePool,
  computeMaxEdgeSimilarity,
} from './types'
import type { GraphLink } from './types'

describe('cosineSimilarity', () => {
  it('returns 1 for identical vectors', () => {
    const vec = [1, 2, 3, 4, 5]
    expect(cosineSimilarity(vec, vec)).toBeCloseTo(1, 5)
  })

  it('returns 0 for orthogonal vectors', () => {
    const vecA = [1, 0, 0]
    const vecB = [0, 1, 0]
    expect(cosineSimilarity(vecA, vecB)).toBeCloseTo(0, 5)
  })

  it('returns 0 for vectors with zero magnitude', () => {
    const vecA = [0, 0, 0]
    const vecB = [1, 2, 3]
    expect(cosineSimilarity(vecA, vecB)).toBe(0)
    expect(cosineSimilarity(vecB, vecA)).toBe(0)
  })

  it('handles vectors of different lengths gracefully', () => {
    const vecA = [1, 2, 3]
    const vecB = [1, 2, 3, 4]
    expect(cosineSimilarity(vecA, vecB)).toBe(0)
  })

  it('computes correct similarity for arbitrary vectors', () => {
    // Vectors: [1,1] and [1,0] should have cosine similarity ~ 0.707
    const vecA = [1, 1]
    const vecB = [1, 0]
    const expected = Math.sqrt(2) / 2 // cos(45deg)
    expect(cosineSimilarity(vecA, vecB)).toBeCloseTo(expected, 5)
  })

  it('clamps negative similarity to 0', () => {
    // Opposite direction vectors would normally give -1
    // But we clamp to 0
    const vecA = [1, 0]
    const vecB = [-1, 0]
    expect(cosineSimilarity(vecA, vecB)).toBe(0)
  })
})

describe('generateNodeId', () => {
  it('generates stable IDs for the same URL', () => {
    const url1 = 'https://example.com/images/abc123.jpg'
    const url2 = 'https://example.com/images/abc123.jpg'
    expect(generateNodeId(url1)).toBe(generateNodeId(url2))
  })

  it('generates different IDs for different URLs', () => {
    const url1 = 'https://example.com/images/abc123.jpg'
    const url2 = 'https://example.com/images/def456.jpg'
    expect(generateNodeId(url1)).not.toBe(generateNodeId(url2))
  })

  it('handles URLs with query parameters', () => {
    const url = 'https://example.com/images/abc.jpg?width=100&height=100'
    const id = generateNodeId(url)
    expect(id).toMatch(/^node-[a-z0-9]+$/)
  })

  it('returns valid ID format', () => {
    const id = generateNodeId('https://example.com/image.jpg')
    expect(id).toMatch(/^node-[a-z0-9]+$/)
  })
})

describe('getNodeSizeTier', () => {
  it('returns "large" for similarity > 0.90', () => {
    expect(getNodeSizeTier(0.95)).toBe('large')
    expect(getNodeSizeTier(0.91)).toBe('large')
    expect(getNodeSizeTier(1.0)).toBe('large')
  })

  it('returns "medium" for similarity 0.75-0.90', () => {
    expect(getNodeSizeTier(0.90)).toBe('medium')
    expect(getNodeSizeTier(0.80)).toBe('medium')
    expect(getNodeSizeTier(0.75)).toBe('medium')
  })

  it('returns "small" for similarity < 0.75', () => {
    expect(getNodeSizeTier(0.70)).toBe('small')
    expect(getNodeSizeTier(0.50)).toBe('small')
    expect(getNodeSizeTier(0.0)).toBe('small')
  })
})

describe('getNodeSize', () => {
  it('returns 28 for large tier', () => {
    expect(getNodeSize('large')).toBe(28)
  })

  it('returns 22 for medium tier', () => {
    expect(getNodeSize('medium')).toBe(22)
  })

  it('returns 16 for small tier', () => {
    expect(getNodeSize('small')).toBe(16)
  })
})

describe('extractSourcePool', () => {
  it('extracts danbooru from danbooru URLs', () => {
    expect(extractSourcePool('https://danbooru.donmai.us/posts/123.jpg')).toBe('danbooru')
  })

  it('extracts gelbooru from gelbooru URLs', () => {
    expect(extractSourcePool('https://gelbooru.com/index.php?page=post&s=view&id=123')).toBe('gelbooru')
  })

  it('extracts zerochan from zerochan URLs', () => {
    expect(extractSourcePool('https://s1.zerochan.net/ABC.600.123.jpg')).toBe('zerochan')
  })

  it('extracts yande.re from yande.re URLs', () => {
    expect(extractSourcePool('https://yande.re/post/show/123')).toBe('yande.re')
    expect(extractSourcePool('https://img.yande.re/123.jpg')).toBe('yande.re')
  })

  it('returns "unknown" for unrecognized domains', () => {
    expect(extractSourcePool('https://example.com/image.jpg')).toBe('unknown')
  })

  it('returns "unknown" for invalid URLs', () => {
    expect(extractSourcePool('not-a-url')).toBe('unknown')
  })
})

describe('computeMaxEdgeSimilarity', () => {
  it('returns 0 for a node with no edges', () => {
    const links: GraphLink[] = []
    expect(computeMaxEdgeSimilarity('node-1', links)).toBe(0)
  })

  it('returns max similarity from connected edges', () => {
    const links: GraphLink[] = [
      { source: 'node-1', target: 'node-2', value: 0.5 },
      { source: 'node-1', target: 'node-3', value: 0.8 },
      { source: 'node-2', target: 'node-3', value: 0.6 },
    ]
    expect(computeMaxEdgeSimilarity('node-1', links)).toBe(0.8)
    expect(computeMaxEdgeSimilarity('node-2', links)).toBe(0.6)
  })

  it('handles GraphNode objects as source/target', () => {
    const mockNode1 = { id: 'node-1', vector: [], img: '', query: '', querySimilarity: 0, generation: 0 }
    const mockNode2 = { id: 'node-2', vector: [], img: '', query: '', querySimilarity: 0, generation: 0 }
    const links: GraphLink[] = [
      { source: mockNode1, target: mockNode2, value: 0.7 },
    ]
    expect(computeMaxEdgeSimilarity('node-1', links)).toBe(0.7)
  })
})