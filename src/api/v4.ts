import type { SearchHit, SourcePost } from '../types'

export const PROTOCOL_VERSION = 2
export const RATINGS = ['g', 's']
const DIMENSION = 768

export interface Encoding {
  vector: number[]
  revision: string
}

export interface SearchPage {
  items: SearchHit[]
  pools: string[]
  nextCursor: string | null
  pagingUnavailable: boolean
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function nonempty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function identifier(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function vector(value: unknown): number[] {
  if (!Array.isArray(value) || value.length !== DIMENSION ||
      !value.every(v => Number.isFinite(v) && Math.abs(v) <= 3.4028234663852886e38) ||
      Math.hypot(...value) <= 1e-12) {
    throw new Error('FindIt returned an invalid V4 image vector.')
  }
  return value
}

export function parseEncoding(value: unknown): Encoding {
  if (!isObject(value) || !isObject(value.space) || value.space.name !== 'shared' ||
      value.space.dimension !== DIMENSION || !nonempty(value.space.embedding_revision)) {
    throw new Error('FindIt returned an incompatible image encoding.')
  }
  return { vector: vector(value.vector), revision: value.space.embedding_revision }
}

export function parseSourceCatalog(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length) throw new Error('No V4 sources available.')
  const rows = value.map(row => {
    if (!isObject(row) || !identifier(row.id_booru) || !nonempty(row.booru_name)) {
      throw new Error('Invalid V4 source catalog.')
    }
    return { id: row.id_booru, name: row.booru_name }
  })
  return [...new Set(rows.sort((a, b) => a.id - b.id).map(row => row.name))]
}

function publicUrl(value: unknown): string {
  if (nonempty(value) && URL.canParse(value)) {
    const url = new URL(value)
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href
  }
  throw new Error('FindIt returned an invalid image or source link.')
}

function parsePost(value: unknown): SourcePost {
  if (!isObject(value) || !identifier(value.id) || !nonempty(value.pool) || !nonempty(value.query)) {
    throw new Error('FindIt returned an incomplete source post.')
  }
  return { id: value.id, pool: value.pool, query: value.query, source: publicUrl(value.source) }
}

function dimensions(value: unknown) {
  // Root V4 emits [width, [height]]. Some fixtures and older rows use a flat pair.
  if (!Array.isArray(value) || value.length !== 2) return
  const [width, raw] = value
  const height = Array.isArray(raw) && raw.length === 1 ? raw[0] : raw
  if (identifier(width) && identifier(height) && width > 0 && height > 0) return { width, height }
}

function imageColor(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^#?[0-9a-f]{6}$/i.test(value)) return
  return '#' + value.replace(/^#/, '').toUpperCase()
}

function parseHit(value: unknown, pools: string[]): SearchHit {
  if (!isObject(value) || value.corpus_namespace !== 'findit' || !identifier(value.canonical_image_id) ||
      !Array.isArray(value.content) || !value.content.length) {
    throw new Error('FindIt returned an invalid V4 image group.')
  }

  // V4 filters by image membership. The same image can also have posts in other pools.
  const posts = value.content.map(parsePost)
  const primary = Math.max(0, posts.findIndex(post => pools.includes(post.pool)))
  const image = value.content[primary]
  const first = posts[primary]
  const unique = new Map([first, ...posts].map(post => [`${post.pool}:${post.id}`, post]))
  unique.delete(`${first.pool}:${first.id}`)
  const img = publicUrl(image.img)
  return {
    id: `${value.corpus_namespace}:${value.canonical_image_id}`,
    imageId: value.canonical_image_id,
    dimensions: dimensions(image.size),
    color: imageColor(image.color),
    vector: vector(value.vector),
    img,
    preview: image.preview ? publicUrl(image.preview) : img,
    sources: [first, ...unique.values()],
  }
}

export function parseSearchPage(value: unknown): SearchPage {
  if (!isObject(value) || value.protocol_version !== PROTOCOL_VERSION || !Array.isArray(value.items) ||
      !isObject(value.effective_filters) || !isObject(value.paging) ||
      (value.paging.status !== 'available' && value.paging.status !== 'unavailable') ||
      (value.next_cursor !== null && !nonempty(value.next_cursor))) {
    throw new Error('Incompatible search response. Check that the API uses FindIt V4 protocol 2.')
  }
  const { pool, rating } = value.effective_filters
  if (!Array.isArray(pool) || !pool.length || !pool.every(nonempty) ||
      !Array.isArray(rating) || !rating.length || !rating.every(r => RATINGS.includes(r))) {
    throw new Error('FindIt returned unexpected search filters.')
  }
  if (value.lookup_status === 'unavailable') {
    throw new Error('This image is no longer available for search. Choose another result.')
  }
  return {
    items: value.items.map(item => parseHit(item, pool)),
    pools: pool,
    nextCursor: value.next_cursor,
    pagingUnavailable: value.paging.status === 'unavailable',
  }
}
