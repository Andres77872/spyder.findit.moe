import type { SearchResultAPIItem } from '../types'

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.findit.moe'
export const DEFAULT_POOL = 'danbooru,gelbooru,zerochan,anime-pictures,yande.re,e-shuushuu,safebooru,konachan,tbib'
export const DEFAULT_RATING = 'g,s,q,e'
export const SEARCH_LIMIT = 128
export const EXPAND_LIMIT = 64

export interface SearchApiResponse {
  results?: {
    data?: SearchResultAPIItem[]
  }
}

function assertSearchItems(response: SearchApiResponse): SearchResultAPIItem[] {
  if (!response.results?.data || !Array.isArray(response.results.data)) {
    throw new Error('Unexpected API response format')
  }

  return response.results.data
}

function appendSearchDefaults(form: FormData, limit: number): void {
  form.append('limit', String(limit))
  form.append('with_vectors', 'true')
  form.append('pool', DEFAULT_POOL)
  form.append('rating', DEFAULT_RATING)
}

export async function encodeImage(file: File): Promise<number[]> {
  const form = new FormData()
  form.append('image', file)

  const response = await fetch(`${API_BASE_URL}/util/encoder`, {
    method: 'POST',
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Encoder endpoint responded with ${response.status}`)
  }

  const vector = await response.json()
  if (!Array.isArray(vector) || vector.length === 0) {
    throw new Error('Encoder endpoint did not return a valid embedding vector')
  }

  return vector as number[]
}

export async function searchSimilarByFile(file: File): Promise<SearchResultAPIItem[]> {
  const form = new FormData()
  form.append('image', file)
  appendSearchDefaults(form, SEARCH_LIMIT)

  const response = await fetch(`${API_BASE_URL}/search/image/file`, {
    method: 'POST',
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Search endpoint responded with ${response.status}`)
  }

  return assertSearchItems(await response.json() as SearchApiResponse)
}

export async function expandSimilarByQuery(query: string): Promise<SearchResultAPIItem[]> {
  const form = new FormData()
  form.append('query', query)
  appendSearchDefaults(form, EXPAND_LIMIT)

  const response = await fetch(`${API_BASE_URL}/search/image/query`, {
    method: 'POST',
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Server responded with ${response.status}`)
  }

  return assertSearchItems(await response.json() as SearchApiResponse)
}
