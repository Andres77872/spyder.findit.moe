import type { SearchHit } from '../types'
import {
  isObject,
  parseEncoding,
  parseSearchPage,
  parseSourceCatalog,
  PROTOCOL_VERSION,
  RATINGS,
  type Encoding,
} from './v4'

const defaultOrigin = import.meta.env.DEV ? 'http://localhost:5010' : 'https://api.findit.moe'
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || defaultOrigin).replace(/\/+$/, '')
export const SEARCH_LIMIT = 128
export const EXPAND_LIMIT = 64
// Bound work when a V4 window has gaps or an expansion returns only known images.
const MAX_PAGES = 4

export interface SearchResults {
  items: SearchHit[]
  pools: string[]
  notice?: string
  retryAfter?: number
}

export class ApiError extends Error {
  code: string
  retryAfter: number

  constructor(message: string, code: string, retryAfter: number) {
    super(message)
    this.code = code
    this.retryAfter = retryAfter
  }
}

async function request(path: string, init: RequestInit, timeoutMs = 45_000): Promise<unknown> {
  const timeout = AbortSignal.timeout(timeoutMs)
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout
  let response: Response
  try {
    response = await fetch(API_BASE_URL + path, {
      method: 'POST', credentials: 'include', redirect: 'error', ...init, signal,
    })
  } catch (error) {
    if (init.signal?.aborted) throw error
    if (timeout.aborted) throw new ApiError('FindIt took too long to respond. Try again.', 'TIMEOUT', 0)
    throw new ApiError('Cannot reach FindIt. Check your connection and the allowed application origin.', 'NETWORK', 0)
  }
  if (response.status === 204) return
  const body: unknown = await response.json().catch(() => null)
  signal.throwIfAborted()
  if (!response.ok) {
    const error = isObject(body) && isObject(body.error) ? body.error : {}
    const code = typeof error.code === 'string' ? error.code : ''
    const retry = Number(response.headers.get('Retry-After'))
    const message = typeof error.message === 'string' ? error.message
      : response.status === 413 ? 'Choose a smaller image. The entire upload must fit within 8 MiB.'
      : `FindIt request failed (HTTP ${response.status}).`
    throw new ApiError(message, code, Number.isSafeInteger(retry) && retry > 0 ? retry : 0)
  }
  return body
}

function cursorForm(cursor: string): URLSearchParams {
  return new URLSearchParams({ protocol_version: String(PROTOCOL_VERSION), cursor })
}

export function createFinditClient() {
  // The cookie is HttpOnly. Share bootstrap across requests and renew only on an explicit rejection.
  let session: Promise<unknown> | undefined
  function bootstrap() {
    session ??= request('/session/anonymous', {}, 8_000).catch(error => {
      session = undefined
      throw error
    })
    return session
  }

  async function post(path: string, init: RequestInit) {
    const current = bootstrap()
    await current
    init.signal?.throwIfAborted()
    try {
      return await request(path, init)
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'ANON_SESSION_REQUIRED') throw error
      if (current === session) session = undefined
      await bootstrap()
      return request(path, init)
    }
  }

  async function search(
    path: string, init: RequestInit, limit: number, known?: Set<string>,
  ): Promise<SearchResults> {
    let cursor: string | null = null
    const items: SearchHit[] = []
    let pools: string[] = []
    let notice: string | undefined
    try {
      for (let index = 0; index < MAX_PAGES; index++) {
        const data = await post(path, init)
        // A discarded page may still have allocated a window, even when its items are invalid.
        if (isObject(data) && data.protocol_version === PROTOCOL_VERSION && typeof data.next_cursor === 'string') {
          if (data.next_cursor === cursor) throw new Error('FindIt returned a repeated page cursor.')
          cursor = data.next_cursor
        }
        const page = parseSearchPage(data)
        pools = page.pools
        items.push(...page.items.filter(item => !known?.has(item.id)))
        if (page.pagingUnavailable) {
          notice = 'Further results are unavailable. Run a new search to try again.'
          break
        }
        if (!page.nextCursor || items.length >= limit || (known && items.length > 0)) break
        if (index === MAX_PAGES - 1) {
          notice = 'Stopped after four pages. More results may be available.'
          break
        }
        const body = cursorForm(page.nextCursor)
        body.set('limit', String(limit - items.length))
        path = '/search/image/scroll'
        init = { body, signal: init.signal }
      }
      return { items: items.slice(0, limit), pools, notice }
    } catch (error) {
      if (!items.length || init.signal?.aborted || !(error instanceof ApiError)) throw error
      return {
        items, pools, retryAfter: error.retryAfter,
        notice: `Showing partial results. ${error.message}`,
      }
    } finally {
      if (cursor) {
        // Use the last valid cursor even when the final page itself was terminal.
        void request('/search/image/session', {
          method: 'DELETE', body: cursorForm(cursor), keepalive: true,
        }, 6_000).catch(() => console.warn('Search session cleanup failed. The V4 window will expire.'))
      }
    }
  }

  return {
    async sources(signal?: AbortSignal) {
      return parseSourceCatalog(await request('/info_database', { method: 'GET', signal }, 8_000))
    },

    async encode(file: File, signal?: AbortSignal) {
      const body = new FormData()
      body.set('image', file)
      return parseEncoding(await post('/util/encoding', { body, signal }))
    },

    search(encoding: Encoding, pools?: string[], signal?: AbortSignal) {
      return search('/search_vector', {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          protocol_version: PROTOCOL_VERSION,
          vector: encoding.vector,
          embedding_revision: encoding.revision,
          pool: pools,
          rating: RATINGS,
          limit: SEARCH_LIMIT,
          with_vectors: true,
        }),
        signal,
      }, SEARCH_LIMIT)
    },

    expand(query: string, pools: string[], known: Set<string>, signal?: AbortSignal) {
      const body = new URLSearchParams({
        protocol_version: String(PROTOCOL_VERSION), query,
        pool: pools.join(','), rating: RATINGS.join(','),
        limit: String(EXPAND_LIMIT), with_vectors: 'true', record: 'false',
      })
      return search('/search/image/query', { body, signal }, EXPAND_LIMIT, known)
    },
  }
}

export const findit = createFinditClient()
