import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ResultList from './ResultList'
import type { GraphLink, ResultItem, SortBy } from '../types'

const scrollToIndex = vi.fn()

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 72,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        key: index,
        start: index * 72,
        size: 72,
      })),
    measureElement: vi.fn(),
    scrollToIndex,
  }),
}))

const items: ResultItem[] = [
  {
    id: 'alpha',
    vector: [1, 0, 0],
    img: 'https://example.com/alpha.jpg',
    query: 'alpha result',
    querySimilarity: 0.95,
    generation: 0,
    sourcePool: 'danbooru',
  },
  {
    id: 'bravo',
    vector: [0, 1, 0],
    img: 'https://example.com/bravo.jpg',
    query: 'bravo result',
    querySimilarity: 0.85,
    generation: 0,
    sourcePool: 'gelbooru',
  },
  {
    id: 'charlie',
    vector: [0, 0, 1],
    img: 'https://example.com/charlie.jpg',
    query: 'charlie result',
    querySimilarity: 0.75,
    generation: 0,
    sourcePool: 'zerochan',
  },
]

const links: GraphLink[] = [
  { source: 'alpha', target: 'bravo', value: 0.8 },
  { source: 'bravo', target: 'charlie', value: 0.7 },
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
  return screen.getByRole('listitem', { name })
}

describe('ResultList keyboard navigation', () => {
  beforeEach(() => {
    scrollToIndex.mockClear()
  })

  it('moves focus to the next result on ArrowDown without selecting it', () => {
    const { onSelect } = renderResultList()
    const first = resultRow(/alpha result/i)
    const second = resultRow(/bravo result/i)

    first.focus()
    const eventPrevented = !fireEvent.keyDown(first, { key: 'ArrowDown', code: 'ArrowDown' })

    expect(eventPrevented).toBe(true)
    expect(document.activeElement).toBe(second)
    expect(scrollToIndex).toHaveBeenCalledWith(1, { align: 'auto' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('moves focus to the previous result on ArrowUp without selecting it', () => {
    const { onSelect } = renderResultList()
    const second = resultRow(/bravo result/i)
    const first = resultRow(/alpha result/i)

    second.focus()
    const eventPrevented = !fireEvent.keyDown(second, { key: 'ArrowUp', code: 'ArrowUp' })

    expect(eventPrevented).toBe(true)
    expect(document.activeElement).toBe(first)
    expect(scrollToIndex).toHaveBeenCalledWith(0, { align: 'auto' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('selects the focused result on Enter', () => {
    const { onSelect } = renderResultList()
    const second = resultRow(/bravo result/i)

    second.focus()
    const eventPrevented = !fireEvent.keyDown(second, { key: 'Enter', code: 'Enter' })

    expect(eventPrevented).toBe(true)
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith('bravo')
  })

  it('keeps focus on the first result at the ArrowUp boundary', () => {
    const { onSelect } = renderResultList()
    const first = resultRow(/alpha result/i)

    first.focus()
    const eventPrevented = !fireEvent.keyDown(first, { key: 'ArrowUp', code: 'ArrowUp' })

    expect(eventPrevented).toBe(true)
    expect(document.activeElement).toBe(first)
    expect(scrollToIndex).toHaveBeenCalledWith(0, { align: 'auto' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('keeps focus on the last result at the ArrowDown boundary', () => {
    const { onSelect } = renderResultList()
    const last = resultRow(/charlie result/i)

    last.focus()
    const eventPrevented = !fireEvent.keyDown(last, { key: 'ArrowDown', code: 'ArrowDown' })

    expect(eventPrevented).toBe(true)
    expect(document.activeElement).toBe(last)
    expect(scrollToIndex).toHaveBeenCalledWith(2, { align: 'auto' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('renders preserved-by-threshold text in visible and accessible row text', () => {
    renderResultList({
      selectedId: 'charlie',
      preservedIds: new Set(['charlie']),
    })

    const preserved = resultRow(/charlie result/i)

    expect(preserved.getAttribute('aria-label')).toMatch(/shown because selected despite current threshold/i)
    expect(
      screen.getAllByLabelText(/shown because selected despite current threshold/i).length
    ).toBeGreaterThan(0)
    expect(screen.getByText(/shown because selected/i)).toBeTruthy()
  })
})
