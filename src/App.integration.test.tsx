import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ChangeEvent } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { ResultItem, SearchResultAPIItem } from './types'
import { encodeImage, expandSimilarByQuery, searchSimilarByFile } from './api/findit'

vi.mock('./api/findit', () => ({
  encodeImage: vi.fn(),
  expandSimilarByQuery: vi.fn(),
  searchSimilarByFile: vi.fn(),
}))

vi.mock('./components/LandingUploader', () => ({
  default: ({ onFileChange }: { onFileChange: (event: ChangeEvent<HTMLInputElement>) => void }) => (
    <input
      aria-label="Upload image file"
      type="file"
      onChange={onFileChange}
    />
  ),
}))

vi.mock('./components/Sidebar', () => ({
  default: ({
    dataItems,
    error,
    file,
    loading,
    loadingStatus,
    onClear,
    onUpload,
  }: {
    dataItems: ResultItem[]
    error: string | null
    file: File
    loading: boolean
    loadingStatus?: string | null
    onClear: () => void
    onUpload: () => void
  }) => (
    <aside aria-busy={loading} aria-label="sidebar mock">
      <p>Selected file: {file.name}</p>
      <p>Sidebar count: {dataItems.length}</p>
      <p>{loadingStatus ?? 'Search controls are ready.'}</p>
      {error && <p>Sidebar error: {error}</p>}
      <button onClick={onUpload} disabled={loading}>Search Similar</button>
      <button onClick={onClear} disabled={loading}>Clear selected image and results</button>
    </aside>
  ),
}))

vi.mock('./components/ExpandToggle', () => ({
  default: () => <button>Toggle controls drawer</button>,
}))

vi.mock('./components/GraphContainer', () => ({
  default: ({
    dataItems,
    error,
    loading,
    loadingStatus,
    nodeCountInfo,
    onNodeClick,
    onRetry,
  }: {
    dataItems: ResultItem[]
    error: string | null
    loading: boolean
    loadingStatus?: string | null
    nodeCountInfo: { visible: number; total: number }
    onNodeClick: (node: { query: string; id?: string }) => void
    onRetry?: () => void
  }) => (
    <section aria-busy={loading} aria-label="graph container mock">
      <p>Graph total: {nodeCountInfo.total}</p>
      <p>Graph visible: {nodeCountInfo.visible}</p>
      <p>Rendered items: {dataItems.map(item => item.query).join(', ')}</p>
      {loadingStatus && <p>{loadingStatus}</p>}
      {error && <p>Graph error: {error}</p>}
      <button onClick={() => onNodeClick({ query: 'alpha result', id: 'alpha-id' })}>Expand alpha</button>
      {onRetry && <button onClick={onRetry}>Retry loading images</button>}
    </section>
  ),
}))

const mockedEncodeImage = vi.mocked(encodeImage)
const mockedSearchSimilarByFile = vi.mocked(searchSimilarByFile)
const mockedExpandSimilarByQuery = vi.mocked(expandSimilarByQuery)

function apiItem(img: string, query: string, vector: number[]): SearchResultAPIItem {
  return { vector, content: [{ img, query }] }
}

async function selectFileAndSearch() {
  const file = new File(['image bytes'], 'sample.png', { type: 'image/png' })

  render(<App />)

  fireEvent.change(screen.getByLabelText(/upload image file/i), {
    target: { files: [file] },
  })
  fireEvent.click(screen.getByRole('button', { name: /search similar/i }))

  await waitFor(() => {
    expect(mockedSearchSimilarByFile).toHaveBeenCalledTimes(1)
  })
}

describe('App API extraction integration', () => {
  beforeEach(() => {
    mockedEncodeImage.mockReset()
    mockedSearchSimilarByFile.mockReset()
    mockedExpandSimilarByQuery.mockReset()
    localStorage.clear()
  })

  it('runs upload/search success through API helpers and renders processed results', async () => {
    mockedEncodeImage.mockResolvedValue([1, 0, 0])
    mockedSearchSimilarByFile.mockResolvedValue([
      apiItem('https://danbooru.donmai.us/alpha.jpg', 'alpha result', [1, 0, 0]),
    ])

    await selectFileAndSearch()

    expect(mockedEncodeImage).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/graph total: 1/i)).toBeTruthy()
    expect(screen.getByText(/rendered items: alpha result/i)).toBeTruthy()
  })

  it('runs expansion success through the API helper and merges new results', async () => {
    mockedEncodeImage.mockResolvedValue([1, 0, 0])
    mockedSearchSimilarByFile.mockResolvedValue([
      apiItem('https://danbooru.donmai.us/alpha.jpg', 'alpha result', [1, 0, 0]),
    ])
    mockedExpandSimilarByQuery.mockResolvedValue([
      apiItem('https://gelbooru.com/bravo.jpg', 'bravo result', [0.8, 0.6, 0]),
    ])

    await selectFileAndSearch()
    fireEvent.click(screen.getByRole('button', { name: /expand alpha/i }))

    await waitFor(() => {
      expect(mockedExpandSimilarByQuery).toHaveBeenCalledWith('alpha result')
    })

    expect(screen.getByText(/graph total: 2/i)).toBeTruthy()
    expect(screen.getByText(/rendered items: alpha result, bravo result/i)).toBeTruthy()
  })

  it('preserves visible results on expansion error and retries the App-owned failed operation', async () => {
    mockedEncodeImage.mockResolvedValue([1, 0, 0])
    mockedSearchSimilarByFile.mockResolvedValue([
      apiItem('https://danbooru.donmai.us/alpha.jpg', 'alpha result', [1, 0, 0]),
    ])
    mockedExpandSimilarByQuery.mockRejectedValueOnce(new Error('Expand failed'))

    await selectFileAndSearch()
    fireEvent.click(screen.getByRole('button', { name: /expand alpha/i }))

    await waitFor(() => {
      expect(screen.getByText(/graph error: expand failed/i)).toBeTruthy()
    })

    expect(screen.getByText(/graph total: 1/i)).toBeTruthy()
    expect(screen.getByText(/rendered items: alpha result/i)).toBeTruthy()

    mockedExpandSimilarByQuery.mockResolvedValueOnce([
      apiItem('https://gelbooru.com/bravo.jpg', 'bravo result', [0.8, 0.6, 0]),
    ])
    fireEvent.click(screen.getByRole('button', { name: /retry loading images/i }))

    await waitFor(() => {
      expect(mockedExpandSimilarByQuery).toHaveBeenCalledTimes(2)
    })

    expect(mockedExpandSimilarByQuery).toHaveBeenLastCalledWith('alpha result')
    expect(screen.getByText(/graph total: 2/i)).toBeTruthy()
  })
})
