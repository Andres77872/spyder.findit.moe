import { describe, it, expect } from 'vitest'
import { cosineSimilarity, getNodeSizeTier, postLabel } from './types'
import { post, vector } from './test/fixtures'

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

describe('V4 labels', () => {
  it('shows the source and post ID without exposing the query token', () => {
    expect(postLabel(post(432, 'yande.re'))).toBe('yande.re #432')
  })
})

it('handles full V4 dimensions and non-unit embeddings', () => {
  expect(cosineSimilarity(vector(0.3, 0.4), vector(2))).toBeCloseTo(0.6)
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
