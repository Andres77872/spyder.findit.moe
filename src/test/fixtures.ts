import type { ResultItem } from '../types'

export const catalog = [
  { id_booru: 2, booru_name: 'gelbooru' },
  { id_booru: 1, booru_name: 'danbooru' },
]
export const pools = ['danbooru', 'gelbooru']

export function vector(first = 1, second = 0): number[] {
  return [first, second, ...Array(766).fill(0)]
}

export const encoding = {
  vector: vector(),
  space: { name: 'shared', dimension: 768, embedding_revision: 'test-embedding-revision' },
}

export function post(id: number, pool = 'danbooru') {
  return {
    id, pool, source: `https://example.org/${pool}/${id}`, query: `opaque-${pool}-${id}`,
    img: `https://images.example.org/full/${id}`, preview: `https://images.example.org/thumb/${id}`,
    score: 0.99, color: 'aabbcc', size: [320, [240]],
  }
}

export function group(id: number, embedding = vector(), content = [post(id)]) {
  return {
    corpus_namespace: 'findit', canonical_image_id: id, vector: embedding,
    aliases: content.map(entry => entry.query), content, favorite: { state: 'unavailable' },
  }
}

export function page(items: unknown[], next_cursor: string | null = null) {
  return {
    protocol_version: 2, items, next_cursor, ownership: 'anonymous',
    effective_filters: { pool: pools, rating: ['g', 's'], tags_positive: [], tags_negative: [] },
    paging: { status: 'available', code: null }, lookup_status: null,
    terminal_reason: next_cursor ? null : 'retrieved_set_exhausted',
    window: { candidate_count: 512, candidate_limit: 512, consumed: items.length },
    history: { status: 'not_requested' },
  }
}

export function result(id: number, pool = 'danbooru', embedding = vector()): ResultItem {
  const source = post(id, pool)
  return {
    id: `findit:${id}`, imageId: id, vector: embedding, sources: [source], preview: source.preview, img: source.img,
    querySimilarity: 1, generation: 0,
  }
}

export const sampleFile = () => new File(['image bytes'], 'sample.png', { type: 'image/png' })
export const json = (value: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(value), { status, headers })
export const noContent = () => new Response(null, { status: 204 })
