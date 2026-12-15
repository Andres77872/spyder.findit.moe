import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ResultList from './ResultList'
import type { GraphLink, SortBy } from '../types'
import { result } from '../test/fixtures'

const scrollToIndex = vi.fn()

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 78,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        key: index,
        start: index * 78,
        size: 78,
      })),
    measureElement: vi.fn(),
    scrollToIndex,
  }),
}))

const items = [result(1), result(2, 'gelbooru'), result(3, 'zerochan')]

const links: GraphLink[] = [
  { source: 'findit:1', target: 'findit:2', value: 0.8 },
  { source: 'findit:2', target: 'findit:3', value: 0.7 },
]

function renderResultList(overrides: Partial<React.ComponentProps<typeof ResultList>> = {}) {
  const onSelect = vi.fn()
  const onSortChange = vi.fn()

  render(
    <ResultList
      items={items}
      links={links}
      selectedId="alpha"
      preservedIds={new Set<string>()}
      threshold={0.6}
      sortBy="querySimilarity-desc"
      onSelect={onSelect}
      onSortChange={onSortChange as (sortBy: SortBy) => void}
      {...overrides}
    />
  )

  return { onSelect, onSortChange }
}

function resultRow(name: RegExp) {
  return screen.getByRole('option', { name })
}

describe('ResultList keyboard navigation', () => {
  beforeEach(() => {
    scrollToIndex.mockClear()
  })

  it('moves focus to the next result on ArrowDown without selecting it', () => {
    const { onSelect } = renderResultList()
    const first = resultRow(/danbooru #1/i)
    const second = resultRow(/gelbooru #2/i)

    first.focus()
    const eventPrevented = !fireEvent.keyDown(first, { key: 'ArrowDown', code: 'ArrowDown' })

    expect(eventPrevented).toBe(true)
    expect(document.activeElement).toBe(second)
    expect(scrollToIndex).toHaveBeenCalledWith(1, { align: 'auto' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('moves focus to the previous result on ArrowUp without selecting it', () => {
    const { onSelect } = renderResultList()
    const second = resultRow(/gelbooru #2/i)
    const first = resultRow(/danbooru #1/i)

    second.focus()
    const eventPrevented = !fireEvent.keyDown(second, { key: 'ArrowUp', code: 'ArrowUp' })

    expect(eventPrevented).toBe(true)
    expect(document.activeElement).toBe(first)
    expect(scrollToIndex).toHaveBeenCalledWith(0, { align: 'auto' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('selects the focused result on Enter', () => {
    const { onSelect } = renderResultList()
    const second = resultRow(/gelbooru #2/i)

    second.focus()
    const eventPrevented = !fireEvent.keyDown(second, { key: 'Enter', code: 'Enter' })

    expect(eventPrevented).toBe(true)
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith('findit:2')
  })

  it('keeps focus on the first result at the ArrowUp boundary', () => {
    const { onSelect } = renderResultList()
    const first = resultRow(/danbooru #1/i)

    first.focus()
    const eventPrevented = !fireEvent.keyDown(first, { key: 'ArrowUp', code: 'ArrowUp' })

    expect(eventPrevented).toBe(true)
    expect(document.activeElement).toBe(first)
    expect(scrollToIndex).toHaveBeenCalledWith(0, { align: 'auto' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('keeps focus on the last result at the ArrowDown boundary', () => {
    const { onSelect } = renderResultList()
    const last = resultRow(/zerochan #3/i)

    last.focus()
    const eventPrevented = !fireEvent.keyDown(last, { key: 'ArrowDown', code: 'ArrowDown' })

    expect(eventPrevented).toBe(true)
    expect(document.activeElement).toBe(last)
    expect(scrollToIndex).toHaveBeenCalledWith(2, { align: 'auto' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('distinguishes a missing average from a measured zero', () => {
    renderResultList({
      sortBy: 'avgSimilarity', links: [{ source: 'findit:1', target: 'findit:2', value: 0 }],
    })
    expect(resultRow(/danbooru #1/i).getAttribute('aria-label')).toContain('Average connection 0.0%')
    expect(resultRow(/zerochan #3/i).getAttribute('aria-label')).toContain('No connections')
  })

  it('renders preserved-by-threshold text in visible and accessible row text', () => {
    renderResultList({
      selectedId: 'findit:3',
      preservedIds: new Set(['findit:3']),
    })

    const preserved = resultRow(/zerochan #3/i)

    expect(preserved.getAttribute('aria-label')).toMatch(/shown because selected despite current threshold/i)
    expect(
      screen.getAllByLabelText(/shown because selected despite current threshold/i).length
    ).toBeGreaterThan(0)
    expect(screen.getByText(/shown because selected/i)).toBeTruthy()
  })
})
