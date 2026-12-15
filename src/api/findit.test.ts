import { afterEach, describe, expect, it, vi } from 'vitest'
import { API_BASE_URL, createFinditClient } from './findit'
import { catalog, encoding, group, json, noContent, page, pools, sampleFile, vector } from '../test/fixtures'

function setup(...responses: Response[]) {
  const fetchMock = vi.fn<typeof fetch>()
  for (const response of responses) fetchMock.mockResolvedValueOnce(response)
  vi.stubGlobal('fetch', fetchMock)
  return {
    client: createFinditClient(),
    paths: () => fetchMock.mock.calls.map(([url]) => String(url).replace(API_BASE_URL, '')),
    options: (index: number) => fetchMock.mock.calls[index][1]!,
  }
}

const encoded = { vector: vector(), revision: encoding.space.embedding_revision }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('V4 requests', () => {
  it('reads the source catalog without starting an anonymous session', async () => {
    const { client, paths, options } = setup(json(catalog))
    expect(await client.sources()).toEqual(pools)
    expect(paths()).toEqual(['/info_database'])
    expect(options(0).method).toBe('GET')
  })

  it('uploads once, forwards the exact revision and searches vector JSON with G/S and the chosen pools', async () => {
    const { client, paths, options } = setup(noContent(), json(encoding), json(page([group(1)])))
    const file = sampleFile()
    const input = await client.encode(file)
    const result = await client.search(input, pools)
    expect(result.items[0].id).toBe('findit:1')
    expect(paths()).toEqual(['/session/anonymous', '/util/encoding', '/search_vector'])
    for (const index of [0, 1, 2]) {
      expect(options(index)).toMatchObject({ method: 'POST', credentials: 'include', redirect: 'error' })
    }
    expect((options(1).body as FormData).get('image')).toBe(file)
    expect(options(2).headers).toEqual({ 'Content-Type': 'application/json' })
    expect(JSON.parse(String(options(2).body))).toEqual({
      protocol_version: 2, vector: encoding.vector, embedding_revision: encoding.space.embedding_revision,
      pool: pools, rating: ['g', 's'], with_vectors: true, limit: 128,
    })
  })

  it('allows the server to choose all sources if the catalog is unavailable', async () => {
    const { client, options } = setup(noContent(), json(page([])))
    const result = await client.search(encoded)
    expect(JSON.parse(String(options(1).body))).not.toHaveProperty('pool')
    expect(result.pools).toEqual(pools)
  })

  it('submits the opaque reference, one CSV per filter, and never records expansions', async () => {
    const { client, paths, options } = setup(noContent(), json(page([group(1), group(2)])))
    const result = await client.expand('opaque+/=?', pools, new Set(['findit:1']))
    expect(paths()).toEqual(['/session/anonymous', '/search/image/query'])
    expect(Array.from((options(1).body as URLSearchParams).entries())).toEqual([
      ['protocol_version', '2'], ['query', 'opaque+/=?'], ['pool', 'danbooru,gelbooru'],
      ['rating', 'g,s'], ['limit', '64'], ['with_vectors', 'true'], ['record', 'false'],
    ])
    expect(result.items.map(hit => hit.id)).toEqual(['findit:2'])
  })
})

describe('V4 window lifecycle', () => {
  it('follows cursors even across an empty page, carrying only the cursor and remaining page size', async () => {
    const { client, paths, options } = setup(
      noContent(), json(page([group(1)], 'a')), json(page([], 'b')), json(page([group(2)])), noContent(),
    )
    const result = await client.search(encoded, pools)
    expect(result.items.map(hit => hit.id)).toEqual(['findit:1', 'findit:2'])
    expect(paths()).toEqual([
      '/session/anonymous', '/search_vector', '/search/image/scroll', '/search/image/scroll', '/search/image/session',
    ])
    expect(Object.fromEntries(options(2).body as URLSearchParams)).toEqual({
      protocol_version: '2', cursor: 'a', limit: '127',
    })
    expect(options(4)).toMatchObject({ method: 'DELETE', credentials: 'include', keepalive: true })
    expect(Object.fromEntries(options(4).body as URLSearchParams)).toEqual({ protocol_version: '2', cursor: 'b' })
  })

  it('looks beyond the first expansion page if all its images were already present', async () => {
    const { client, paths } = setup(
      noContent(), json(page([group(1)], 'a')), json(page([group(2)], 'b')), noContent(),
    )
    const result = await client.expand('token', pools, new Set(['findit:1']))
    expect(result.items[0].id).toBe('findit:2')
    expect(paths().slice(-2)).toEqual(['/search/image/scroll', '/search/image/session'])
  })

  it('caps automatic continuation and releases the latest cursor', async () => {
    const { client, paths, options } = setup(
      noContent(), ...['a', 'b', 'c', 'd'].map(cursor => json(page([], cursor))), noContent(),
    )
    const result = await client.search(encoded, pools)
    expect(result.notice).toMatch(/four pages/)
    expect(paths().filter(path => path === '/search/image/scroll')).toHaveLength(3)
    expect((options(5).body as URLSearchParams).get('cursor')).toBe('d')
  })

  it('stops on repeated cursors and still releases the window', async () => {
    const { client, paths } = setup(noContent(), json(page([], 'a')), json(page([], 'a')), noContent())
    await expect(client.search(encoded)).rejects.toThrow(/repeated/)
    expect(paths().slice(-1)[0]).toBe('/search/image/session')
  })

  it('keeps the received results if the API could not save its paging state', async () => {
    const { client, paths } = setup(noContent(), json({
      ...page([group(6)]), paging: { status: 'unavailable', code: 'QUERY_STATE_UNAVAILABLE' }, terminal_reason: null,
    }))
    const result = await client.search(encoded)
    expect(result.notice).toMatch(/unavailable/)
    expect(result.items[0].id).toBe('findit:6')
    expect(paths()).toHaveLength(2)
  })

  it('preserves the first page, releases its cursor and communicates a continuation limit', async () => {
    const { client, paths } = setup(noContent(), json(page([group(6)], 'first')),
      json({ error: { code: 'RATE_LIMITED', message: 'Please wait.' } }, 429, { 'Retry-After': '7' }), noContent())
    const result = await client.search(encoded)
    expect(result.notice).toMatch(/partial results.*Please wait/)
    expect(result.retryAfter).toBe(7)
    expect(result.items[0].id).toBe('findit:6')
    expect(paths().slice(-1)[0]).toBe('/search/image/session')
  })

  it('does not upload a file cancelled during cookie bootstrap', async () => {
    const { client, paths } = setup(noContent())
    const controller = new AbortController()
    const upload = client.encode(sampleFile(), controller.signal)
    controller.abort()
    await expect(upload).rejects.toMatchObject({ name: 'AbortError' })
    expect(paths()).toEqual(['/session/anonymous'])
  })

  it('releases a cursor on malformed V4 data without sending an incompatible cursor to V4', async () => {
    const { client, paths } = setup(noContent(), json(page([{}], 'a')), noContent(),
      json({ ...page([], 'native'), protocol_version: 3 }))
    await expect(client.search(encoded)).rejects.toThrow(/invalid V4/)
    await expect(client.search(encoded)).rejects.toThrow(/protocol 2/)
    expect(paths()).toEqual(['/session/anonymous', '/search_vector', '/search/image/session', '/search_vector'])
  })
})

describe('anonymous cookies and errors', () => {
  const missing = () => json({ error: { code: 'ANON_SESSION_REQUIRED', message: 'Enable cookies.' } }, 403)

  it('renews an expired cookie only once and retries exactly the failed request', async () => {
    const { client, paths, options } = setup(noContent(), missing(), noContent(), json(encoding))
    await client.encode(sampleFile())
    expect(paths()).toEqual(['/session/anonymous', '/util/encoding', '/session/anonymous', '/util/encoding'])
    expect(options(1).body).toBe(options(3).body)
  })

  it('does not loop when cookies are blocked', async () => {
    const { client, paths } = setup(noContent(), missing(), noContent(), missing())
    await expect(client.encode(sampleFile())).rejects.toThrow('Enable cookies.')
    expect(paths()).toHaveLength(4)
  })

  it('propagates server errors and Retry-After without replaying work', async () => {
    const { client, paths } = setup(noContent(),
      json({ error: { code: 'RATE_LIMITED', message: 'Try again later.' } }, 429, { 'Retry-After': '15' }))
    await expect(client.search(encoded)).rejects.toMatchObject({
      message: 'Try again later.', code: 'RATE_LIMITED', retryAfter: 15,
    })
    expect(paths()).toHaveLength(2)
  })

  it('allows a new bootstrap after an admission failure', async () => {
    const { client, paths } = setup(json({}, 503), noContent(), json(encoding))
    await expect(client.encode(sampleFile())).rejects.toThrow(/503/)
    await expect(client.encode(sampleFile())).resolves.toEqual(encoded)
    expect(paths()).toEqual(['/session/anonymous', '/session/anonymous', '/util/encoding'])
  })

  it('handles non-JSON transport failures without exposing HTML', async () => {
    const { client } = setup(noContent(), new Response('<html>nginx</html>', { status: 413 }))
    await expect(client.encode(sampleFile())).rejects.toThrow(/8 MiB/)
  })
})
