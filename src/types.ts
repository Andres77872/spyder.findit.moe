export interface SourcePost {
  pool: string
  id: number
  source: string
  // Opaque V4 reference. Only the API consumes this value.
  query: string
}

export interface SearchHit {
  id: string // corpus_namespace:canonical_image_id
  imageId: number
  dimensions?: { width: number; height: number }
  color?: string
  vector: number[]
  preview: string
  img: string
  sources: [SourcePost, ...SourcePost[]]
}

export interface ResultItem extends SearchHit {
  querySimilarity: number // Relative to the uploaded image, even after expansion.
  generation: number
  foundFrom?: { id: string; label: string }
}

export function postLabel(post: SourcePost): string {
  return `${post.pool} #${post.id}`
}

export function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

export type ViewState = 'list' | 'graph' | 'hybrid'
export type SortBy = 'querySimilarity-desc' | 'querySimilarity-asc' | 'avgSimilarity' | 'sourcePool'

export interface GraphNode extends ResultItem {
  x: number
  y: number
  z: number
}

export interface GraphLink {
  source: string
  target: string
  value: number
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0
  let dot = 0
  let aa = 0
  let bb = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    aa += a[i] * a[i]
    bb += b[i] * b[i]
  }
  if (!aa || !bb) return 0
  return Math.max(0, Math.min(1, dot / Math.sqrt(aa * bb)))
}

export type NodeSizeTier = 'large' | 'medium' | 'small'

export function getNodeSizeTier(similarity: number): NodeSizeTier {
  if (similarity > 0.90) return 'large'
  if (similarity >= 0.75) return 'medium'
  return 'small'
}
