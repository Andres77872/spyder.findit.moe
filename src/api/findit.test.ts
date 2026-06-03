import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  API_BASE_URL,
  DEFAULT_POOL,
  DEFAULT_RATING,
  EXPAND_LIMIT,
  SEARCH_LIMIT,
  encodeImage,
  expandSimilarByQuery,
  searchSimilarByFile,
} from './findit'

const createJsonResponse = (body: unknown, ok = true, status = 200): Response => ({
  ok,
  status,
  json: vi.fn().mockResolvedValue(body),
} as unknown as Response)

const createFile = () => new File(['image-bytes'], 'sample.png', { type: 'image/png' })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('findit API helpers', () => {
  it('encodeImage posts image form data and returns the vector', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createJsonResponse([0.1, 0.2, 0.3]))
    vi.stubGlobal('fetch', fetchMock)

    const file = createFile()
    const vector = await encodeImage(file)

    expect(vector).toEqual([0.1, 0.2, 0.3])
    expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/util/encoder`, {
      method: 'POST',
      body: expect.any(FormData),
    })

    const body = fetchMock.mock.calls[0][1].body as FormData
    expect(body.get('image')).toBe(file)
  })

  it('searchSimilarByFile posts search defaults and returns raw API items', async () => {
    const apiItems = [{ vector: [1, 0], content: [{ img: 'https://example.com/a.jpg', query: 'a' }] }]
    const fetchMock = vi.fn().mockResolvedValue(createJsonResponse({ results: { data: apiItems } }))
    vi.stubGlobal('fetch', fetchMock)

    const file = createFile()
    await expect(searchSimilarByFile(file)).resolves.toEqual(apiItems)

    expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/search/image/file`, {
      method: 'POST',
      body: expect.any(FormData),
    })

    const body = fetchMock.mock.calls[0][1].body as FormData
    expect(body.get('image')).toBe(file)
    expect(body.get('limit')).toBe(String(SEARCH_LIMIT))
    expect(body.get('with_vectors')).toBe('true')
    expect(body.get('pool')).toBe(DEFAULT_POOL)
    expect(body.get('rating')).toBe(DEFAULT_RATING)
  })

  it('expandSimilarByQuery posts query defaults and returns raw API items', async () => {
    const apiItems = [{ vector: [0, 1], content: [{ img: 'https://example.com/b.jpg', query: 'b' }] }]
    const fetchMock = vi.fn().mockResolvedValue(createJsonResponse({ results: { data: apiItems } }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(expandSimilarByQuery('anime girl')).resolves.toEqual(apiItems)

    expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/search/image/query`, {
      method: 'POST',
      body: expect.any(FormData),
    })

    const body = fetchMock.mock.calls[0][1].body as FormData
    expect(body.get('query')).toBe('anime girl')
    expect(body.get('limit')).toBe(String(EXPAND_LIMIT))
    expect(body.get('with_vectors')).toBe('true')
    expect(body.get('pool')).toBe(DEFAULT_POOL)
    expect(body.get('rating')).toBe(DEFAULT_RATING)
  })

  it('throws Error on HTTP failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(createJsonResponse({}, false, 503)))

    await expect(searchSimilarByFile(createFile())).rejects.toThrow(Error)
    await expect(searchSimilarByFile(createFile())).rejects.toThrow('Search endpoint responded with 503')
  })

  it('throws Error on malformed search responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(createJsonResponse({ results: { data: null } })))

    await expect(expandSimilarByQuery('bad response')).rejects.toThrow('Unexpected API response format')
  })

  it('throws Error on malformed encoder responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(createJsonResponse([])))

    await expect(encodeImage(createFile())).rejects.toThrow('Encoder endpoint did not return a valid embedding vector')
  })

  it('does not own React state, retry callbacks, or mutation policy', async () => {
    const apiItems = [{ vector: [1], content: [{ img: 'https://example.com/c.jpg', query: 'c' }] }]
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(createJsonResponse({ results: { data: apiItems } })))

    const result = await expandSimilarByQuery('state-free')

    expect(result).toBe(apiItems)
    expect(result).not.toHaveProperty('setState')
    expect(result).not.toHaveProperty('retry')
  })
})
