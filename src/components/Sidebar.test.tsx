import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Sidebar from './Sidebar'
import type { ResultItem } from '../types'

const file = new File(['image bytes'], 'sample.png', { type: 'image/png' })

const dataItems: ResultItem[] = [
  {
    id: 'alpha',
    vector: [1, 0, 0],
    img: 'https://example.com/alpha.jpg',
    query: 'alpha result',
    querySimilarity: 0.95,
    generation: 0,
    sourcePool: 'danbooru',
  },
]

function renderSidebar(overrides: Partial<React.ComponentProps<typeof Sidebar>> = {}) {
  render(
    <Sidebar
      file={file}
      dataItems={dataItems}
      loading={false}
      loadingStatus={null}
      error={null}
      onUpload={vi.fn()}
      onClear={vi.fn()}
      {...overrides}
    />
  )
}

describe('Sidebar status accessibility', () => {
  it('exposes selected-file and ready status text', () => {
    renderSidebar()

    expect(screen.getByText(/selected image sample\.png is ready to search/i)).toBeTruthy()
    expect(screen.getByText(/search controls are ready/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /search similar images for selected file/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /clear selected image and results/i })).toBeTruthy()
  })

  it('communicates busy state and disables unsafe controls while loading', () => {
    renderSidebar({
      loading: true,
      loadingStatus: 'Expanding similar results from the selected item',
    })

    const searchButton = screen.getByRole('button', {
      name: /expanding similar results from the selected item/i,
    }) as HTMLButtonElement
    const clearButton = screen.getByRole('button', {
      name: /clear disabled while search is in progress/i,
    }) as HTMLButtonElement

    expect(searchButton.disabled).toBe(true)
    expect(clearButton.disabled).toBe(true)
    expect(screen.getByText(/expanding similar results from the selected item/i)).toBeTruthy()
  })

  it('preserves error text while exposing stopped status', () => {
    renderSidebar({ error: 'Network failed' })

    expect(screen.getByText('Network failed')).toBeTruthy()
    expect(screen.getByText(/search stopped/i)).toBeTruthy()
  })
})
