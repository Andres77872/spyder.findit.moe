import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ExpandToggle from './ExpandToggle'

describe('ExpandToggle accessibility', () => {
  it('names the query settings control and exposes controlled region state', () => {
    const onToggle = vi.fn()

    render(<ExpandToggle expanded={false} onToggle={onToggle} />)

    const toggle = screen.getByRole('button', { name: /hide query settings/i })

    expect(toggle.getAttribute('aria-controls')).toBe('app-sidebar')
    expect(toggle.getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(toggle)

    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('updates label and expanded state when the query bar is hidden', () => {
    render(<ExpandToggle expanded={true} onToggle={vi.fn()} />)

    const toggle = screen.getByRole('button', { name: /show query settings/i })

    expect(toggle.getAttribute('aria-controls')).toBe('app-sidebar')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
  })
})
