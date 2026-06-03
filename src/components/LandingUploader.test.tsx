import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import LandingUploader from './LandingUploader'

function renderLandingUploader() {
  const onDragOver = vi.fn()
  const onDragLeave = vi.fn()
  const onDrop = vi.fn()
  const onFileChange = vi.fn()

  render(
    <LandingUploader
      dragActive={false}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onFileChange={onFileChange}
    />
  )

  return { onDragOver, onDragLeave, onDrop, onFileChange }
}

describe('LandingUploader accessibility', () => {
  it('exposes the file upload control by accessible label', () => {
    renderLandingUploader()

    const input = screen.getByLabelText(/upload image file/i)

    expect(input).toBeInstanceOf(HTMLInputElement)
    expect(input.getAttribute('type')).toBe('file')
    expect(input.getAttribute('accept')).toBe('image/*')
  })

  it('selects a file with change events and preserves selected-file UI state', () => {
    const { onFileChange } = renderLandingUploader()
    const input = screen.getByLabelText(/upload image file/i) as HTMLInputElement
    const file = new File(['image bytes'], 'sample.png', { type: 'image/png' })

    fireEvent.change(input, { target: { files: [file] } })

    expect(onFileChange).toHaveBeenCalledTimes(1)
    expect(input.files?.[0]).toBe(file)
    expect(screen.getByText(/selected file: sample\.png/i)).toBeTruthy()
  })

  it('documents native file-picker activation as manual-only in jsdom', () => {
    renderLandingUploader()

    expect(
      screen.getByText(/native file-picker activation requires manual browser validation/i)
    ).toBeTruthy()
  })
})
