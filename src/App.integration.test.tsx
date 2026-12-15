import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { catalog, encoding, group, json, noContent, page, post, sampleFile, vector } from './test/fixtures'

// jsdom has no viewport measurements. Use real components and V4 transport up to fetch.
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 78,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: index * 78 })),
    measureElement: vi.fn(),
    scrollToIndex: vi.fn(),
  }),
}))

const first = group(1, vector(), [post(11), post(21, 'gelbooru')])
const second = group(2, vector(0.8, 0.6))

function mockApi(options: {
  sources?: () => Response
  search?: () => Response | Promise<Response>
  expand?: () => Response | Promise<Response>
  encode?: () => Response
} = {}) {
  const requests: { path: string; init: RequestInit }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    requests.push({ path, init })
    switch (path) {
      case '/session/anonymous': return noContent()
      case '/info_database': return options.sources?.() ?? json(catalog)
      case '/util/encoding': return options.encode?.() ?? json(encoding)
      case '/search_vector': return options.search?.() ?? json(page([first]))
      case '/search/image/query': return options.expand?.() ?? json(page([first, second]))
      default: throw new Error(`Unexpected path ${path}`)
    }
  })
  return (path: string) => requests.filter(req => req.path === path).map(req => req.init)
}

const search = () => fireEvent.click(screen.getByRole('button', { name: 'Search similar images for selected file' }))
const expand = () => fireEvent.click(screen.getByRole('button', { name: 'Search similar images for this result' }))
const retry = () => screen.getByRole('button', { name: 'Retry loading images' }) as HTMLButtonElement
const resultRow = (pattern: RegExp) => screen.findByRole('option', { name: pattern })

async function selectImage() {
  render(<App />)
  fireEvent.change(screen.getByLabelText(/upload image file/i), { target: { files: [sampleFile()] } })
  await screen.findByText('All 2')
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('findit-view-mode', 'list')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('App with the root V4 wire contract', () => {
  it('inspects multiple posts without a search, expands on demand and restores the original map', async () => {
    const calls = mockApi()
    await selectImage()
    search()
    const row = await resultRow(/danbooru #11/)
    expect(within(row).getByRole('img').getAttribute('src')).toBe(first.content[0].preview)
    fireEvent.click(row)
    const panel = within(screen.getByRole('region', { name: 'Result details' }))
    expect(panel.getByRole('img').getAttribute('src')).toBe(first.content[0].preview)
    expect(panel.getAllByRole('link').map(a => a.getAttribute('href'))).toEqual(first.content.map(p => p.source))
    expect(screen.queryByText(/opaque-/)).toBeNull()
    expect(calls('/search/image/query')).toHaveLength(0)
    expand()
    const added = await resultRow(/danbooru #2\./)
    expect(added.getAttribute('aria-label')).toContain('Similarity to upload 80.0%')
    expect((calls('/search/image/query')[0].body as URLSearchParams).get('query')).toBe(first.content[0].query)
    expect(screen.getByText('1 added.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.queryByText('1 added.')).toBeNull()
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /for this result/ })).toBeNull()
    expect(calls('/util/encoding')).toHaveLength(1)
  })

  it('keeps applied filters for expansion, then reuses the encoding when new sources are applied', async () => {
    const calls = mockApi()
    await selectImage()
    search()
    fireEvent.click(await resultRow(/danbooru #11/))
    fireEvent.click(screen.getByText('Sources'))
    fireEvent.click(screen.getByRole('button', { name: 'Deselect all' }))
    const submit = screen.getByRole('button', { name: /for selected file/ }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: 'gelbooru' }))
    expect(screen.getByText(/current map uses/)).toBeTruthy()
    expand()
    await screen.findByText('1 added.')
    expect((calls('/search/image/query')[0].body as URLSearchParams).get('pool')).toBe('danbooru,gelbooru')
    search()
    await waitFor(() => expect(calls('/search_vector')).toHaveLength(2))
    expect(JSON.parse(String(calls('/search_vector')[1].body)).pool).toEqual(['gelbooru'])
    expect(calls('/util/encoding')).toHaveLength(1)
  })

  it('preserves results and retries only the failed expansion', async () => {
    const failure = json({ error: { code: 'SEARCH_DEPENDENCY_UNAVAILABLE', message: 'Expand failed.' } }, 503)
    const calls = mockApi({ expand: vi.fn().mockReturnValueOnce(failure).mockReturnValueOnce(json(page([second]))) })
    await selectImage()
    search()
    fireEvent.click(await resultRow(/danbooru #11/))
    expand()
    await screen.findAllByText('Expand failed.')
    expect(await resultRow(/danbooru #11/)).toBeTruthy()
    fireEvent.click(retry())
    await resultRow(/danbooru #2\./)
    expect(calls('/search/image/query')).toHaveLength(2)
    expect(calls('/search_vector')).toHaveLength(1)
    expect(calls('/util/encoding')).toHaveLength(1)
  })

  it('respects Retry-After and retries a search without repeating inference', async () => {
    const failure = json({ error: { code: 'RATE_LIMITED', message: 'Too many requests.' } }, 429, { 'Retry-After': '2' })
    const calls = mockApi({ search: vi.fn().mockReturnValueOnce(failure).mockReturnValueOnce(json(page([first]))) })
    await selectImage()
    vi.useFakeTimers()
    await act(async () => { search() })
    expect(retry().disabled).toBe(true)
    expect(screen.getByText(/Try again in 2s/)).toBeTruthy()
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(retry().disabled).toBe(false)
    vi.useRealTimers()
    fireEvent.click(retry())
    await resultRow(/danbooru #11/)
    expect(calls('/util/encoding')).toHaveLength(1)
    expect(calls('/search_vector')).toHaveLength(2)
  })

  it('invalidates a rejected embedding revision and re-encodes on manual retry', async () => {
    const failure = json({ error: { code: 'SEARCH_INPUT_INVALID', message: 'Invalid input.' } }, 422)
    const calls = mockApi({ search: vi.fn().mockReturnValueOnce(failure).mockReturnValueOnce(json(page([first]))) })
    await selectImage()
    search()
    await screen.findAllByText('Invalid input.')
    fireEvent.click(retry())
    await resultRow(/danbooru #11/)
    expect(calls('/util/encoding')).toHaveLength(2)
  })

  it('can search if source discovery fails and restores the selector from effective filters', async () => {
    const calls = mockApi({ sources: () => json({}, 503) })
    render(<App />)
    fireEvent.drop(screen.getByLabelText(/upload image file/i), { dataTransfer: { files: [sampleFile()] } })
    await screen.findByText(/Source list unavailable/)
    search()
    await resultRow(/danbooru #11/)
    expect(screen.getByText('All 2')).toBeTruthy()
    expect(JSON.parse(String(calls('/search_vector')[0].body))).not.toHaveProperty('pool')
  })

  it('shows a valid empty page as an empty search', async () => {
    mockApi({ search: () => json(page([])) })
    await selectImage()
    search()
    expect(await screen.findByText('No similar images came back')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('cancels expansion and ignores a late response without losing the current map', async () => {
    let finish!: (value: Response) => void
    const waiting = new Promise<Response>(resolve => { finish = resolve })
    const calls = mockApi({ expand: vi.fn().mockReturnValueOnce(waiting).mockReturnValueOnce(json(page([second]))) })
    await selectImage()
    search()
    fireEvent.click(await resultRow(/danbooru #11/))
    expand()
    await waitFor(() => expect(calls('/search/image/query')).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel and keep current map' }))
    expect(calls('/search/image/query')[0].signal?.aborted).toBe(true)
    expect(screen.getByRole('heading', { name: 'danbooru #11' })).toBeTruthy()
    expand()
    await resultRow(/danbooru #2\./)
    await act(async () => finish(json(page([group(3)]))))
    expect(screen.queryByRole('option', { name: /danbooru #3\./ })).toBeNull()
    expect(screen.getByRole('option', { name: /danbooru #2\./ })).toBeTruthy()
    expect(calls('/util/encoding')).toHaveLength(1)
  })

  it('accepts a pasted image but waits for the explicit search before encoding', async () => {
    const calls = mockApi()
    render(<App />)
    fireEvent.paste(window, { clipboardData: { files: [sampleFile()] } })
    await screen.findByText('All 2')
    expect(calls('/util/encoding')).toHaveLength(0)
    search()
    await resultRow(/danbooru #11/)
    expect(calls('/util/encoding')).toHaveLength(1)
  })

  it('cancels in-flight requests when clearing the upload', async () => {
    const calls = mockApi({ search: () => new Promise(() => {}) })
    await selectImage()
    search()
    await waitFor(() => expect(calls('/search_vector')).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: /cancel search/i }))
    expect(calls('/search_vector')[0].signal?.aborted).toBe(true)
    expect(screen.getByLabelText(/upload image file/i)).toBeTruthy()
  })

  it.each([
    new File(['not supported'], 'document.svg', { type: 'image/svg+xml' }),
    new File([], 'empty.png', { type: 'image/png' }),
    new File([new Uint8Array(8 * 1024 * 1024)], 'too-large.jpg', { type: 'image/jpeg' }),
  ])('rejects invalid file input and drops before any API request (%#)', file => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    const input = screen.getByLabelText(/upload image file/i)
    fireEvent.change(input, { target: { files: [file] } })
    expect(screen.getByRole('alert')).toBeTruthy()
    fireEvent.drop(input, { dataTransfer: { files: [file] } })
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
