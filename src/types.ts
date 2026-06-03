// Core types for the Similarity Network UI Refactor

/**
 * Result item with computed similarity and metadata
 */
export interface ResultItem {
  id: string                    // Unique identifier (derived from img URL hash)
  vector: number[]              // Embedding vector from API
  img: string                   // Image URL
  query: string                 // Query string (tag/description)
  querySimilarity: number       // Cosine similarity to uploaded query image (0-1)
  generation: number            // 0 = original results, 1+ = expanded
  sourcePool?: string           // Source pool name (extracted from URL, e.g., 'danbooru', 'gelbooru')
}

/**
 * View mode for tri-panel layout
 */
export type ViewState = 'list' | 'graph' | 'hybrid'

/**
 * Selection state (single selection for P0)
 */
export interface SelectionState {
  selectedNodeId: string | null
  hoveredNodeId: string | null
}

/**
 * Filter state for graph visualization
 */
export interface FilterState {
  threshold: number             // Similarity threshold (0-1)
  sourcePool?: string           // Optional: filter by source (P1)
}

/**
 * Sort options for the result list
 */
export type SortBy = 'querySimilarity-desc' | 'querySimilarity-asc' | 'avgSimilarity' | 'sourcePool'

/**
 * Raw API response item (before processing)
 */
export interface SearchResultAPIItem {
  vector: number[]
  content?: Array<{ img: string; query: string }>
}

/**
 * Node data for graph visualization (extends ResultItem with position data)
 */
export interface GraphNode extends ResultItem {
  x?: number
  y?: number
  z?: number
  vx?: number
  vy?: number
  vz?: number
  fx?: number | null
  fy?: number | null
  fz?: number | null
}

/**
 * Link data for graph edges
 */
export interface GraphLink {
  source: string | GraphNode
  target: string | GraphNode
  value: number  // Similarity value (0-1)
}

/**
 * Cosine similarity computation
 * @param a - First vector
 * @param b - Second vector
 * @returns Similarity score normalized to [0, 1]
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    console.warn('Vector length mismatch in cosine similarity')
    return 0
  }
  
  const dot = a.reduce((sum, ai, idx) => sum + ai * b[idx], 0)
  const magA = Math.hypot(...a)
  const magB = Math.hypot(...b)
  
  if (magA === 0 || magB === 0) {
    return 0
  }
  
  // Cosine similarity can range from -1 to 1, but for normalized embeddings
  // we expect positive values. Clamp to [0, 1] for safety.
  const similarity = dot / (magA * magB)
  return Math.max(0, Math.min(1, similarity))
}

/**
 * Generate a stable ID from an image URL
 * Uses a simple hash of the URL filename to ensure consistency across expansions
 * @param img - Image URL
 * @returns Stable ID string
 */
export function generateNodeId(img: string): string {
  // Extract filename from URL and create a simple hash
  const filename = img.split('/').pop() || img
  // Use a simple hash function for stability
  let hash = 0
  for (let i = 0; i < filename.length; i++) {
    const char = filename.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash // Convert to 32bit integer
  }
  return `node-${Math.abs(hash).toString(36)}`
}

/**
 * Node size tier based on query similarity
 */
export type NodeSizeTier = 'large' | 'medium' | 'small'

/**
 * Get node size tier from query similarity score
 * @param similarity - Query-to-item similarity (0-1)
 * @returns Size tier
 */
export function getNodeSizeTier(similarity: number): NodeSizeTier {
  if (similarity > 0.90) return 'large'   // 28px
  if (similarity >= 0.75) return 'medium' // 22px
  return 'small'                          // 16px
}

/**
 * Get node size in pixels from tier
 * @param tier - Size tier
 * @returns Size in pixels
 */
export function getNodeSize(tier: NodeSizeTier): number {
  switch (tier) {
    case 'large': return 28
    case 'medium': return 22
    case 'small': return 16
  }
}

/**
 * Compute max edge similarity for a node
 * Used for threshold-based node pruning
 * @param nodeId - Node ID
 * @param links - All graph links
 * @returns Maximum similarity across all connected edges
 */
export function computeMaxEdgeSimilarity(nodeId: string, links: GraphLink[]): number {
  let maxSimilarity = 0
  
  for (const link of links) {
    const sourceId = typeof link.source === 'string' ? link.source : link.source.id
    const targetId = typeof link.target === 'string' ? link.target : link.target.id
    
    if (sourceId === nodeId || targetId === nodeId) {
      maxSimilarity = Math.max(maxSimilarity, link.value)
    }
  }
  
  return maxSimilarity
}

/**
 * Extract source pool name from image URL
 * Common pools: danbooru, gelbooru, zerochan, anime-pictures, yande.re, e-shuushuu, safebooru, konachan, tbib
 * @param img - Image URL
 * @returns Source pool name or 'unknown' if not recognized
 */
export function extractSourcePool(img: string): string {
  try {
    const hostname = new URL(img).hostname.toLowerCase()
    
    // Map common domains to source pool names
    const poolMap: Record<string, string> = {
      'danbooru.donmai.us': 'danbooru',
      'gelbooru.com': 'gelbooru',
      'zerochan.net': 'zerochan',
      'anime-pictures.net': 'anime-pictures',
      'yande.re': 'yande.re',
      'e-shuushuu.net': 'e-shuushuu',
      'safebooru.org': 'safebooru',
      'konachan.com': 'konachan',
      'konachan.net': 'konachan',
      'tbib.org': 'tbib',
      'img.yande.re': 'yande.re',
    }
    
    // Check direct matches
    for (const [domain, pool] of Object.entries(poolMap)) {
      if (hostname.includes(domain)) {
        return pool
      }
    }
    
    // Extract from subdomain if possible
    const parts = hostname.split('.')
    if (parts.length >= 2) {
      const potentialPool = parts[parts.length - 2] // e.g., 'danbooru' from 'danbooru.donmai.us'
      if (Object.values(poolMap).includes(potentialPool)) {
        return potentialPool
      }
    }
    
    return 'unknown'
  } catch {
    return 'unknown'
  }
}