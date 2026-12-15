import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Sidebar from './Sidebar'
import { pools, sampleFile } from '../test/fixtures'

const file = sampleFile()

function renderSidebar(overrides: Partial<React.ComponentProps<typeof Sidebar>> = {}) {
  render(
    <Sidebar
      file={file}
      catalog={pools}
      onPoolsChange={vi.fn()}
      retryAfter={0}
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

  it('allows cancelling but prevents duplicate requests while loading', () => {
    renderSidebar({
      loading: true,
      loadingStatus: 'Expanding similar results from the selected item',
    })

    const searchButton = screen.getByRole('button', {
      name: /expanding similar results from the selected item/i,
    }) as HTMLButtonElement
    const clearButton = screen.getByRole('button', {
      name: /cancel search and clear selected image/i,
    }) as HTMLButtonElement

    expect(searchButton.disabled).toBe(true)
    expect(clearButton.disabled).toBe(false)
    expect(screen.getByText(/expanding similar results from the selected item/i)).toBeTruthy()
  })

  it('preserves error text while exposing stopped status', () => {
    renderSidebar({ error: 'Network failed' })

    expect(screen.getByText('Network failed')).toBeTruthy()
    expect(screen.getByText(/search stopped/i)).toBeTruthy()
  })
})
