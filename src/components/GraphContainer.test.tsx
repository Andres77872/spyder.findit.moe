import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import GraphContainer from './GraphContainer'
import type { ResultItem, ViewState } from '../types'

vi.mock('../Graph3DThreeJS', () => ({
  default: ({ statusText }: { statusText?: string }) => (
    <div data-testid="graph3d-mock">{statusText}</div>
  ),
}))

vi.mock('./ResultList', () => ({
  default: () => <div data-testid="result-list-mock" />,
}))

vi.mock('./DetailPanel', () => ({
  default: () => <div data-testid="detail-panel-mock" />,
}))

vi.mock('./ViewToggle', () => ({
  default: ({ viewMode }: { viewMode: ViewState }) => (
    <div data-testid="view-toggle-mock">{viewMode}</div>
  ),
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
    querySimilarity: 0.55,
    generation: 0,
    sourcePool: 'gelbooru',
  },
]

function renderGraphContainer(overrides: Partial<React.ComponentProps<typeof GraphContainer>> = {}) {
  return render(
    <GraphContainer
      dataItems={items}
      filteredItems={items}
      selectedNodeId="bravo"
      viewMode="graph"
      threshold={0.75}
      loading={false}
      loadingStatus={null}
      error={null}
      nodeCountInfo={{ visible: 2, total: 2 }}
      onNodeSelect={vi.fn()}
      onNodeClick={vi.fn()}
      onViewModeChange={vi.fn()}
      onThresholdChange={vi.fn()}
      onReset={vi.fn()}
      onRetry={vi.fn()}
      {...overrides}
    />
  )
}

describe('GraphContainer status accessibility', () => {
  it('surfaces graph loading status without replacing retry/error behavior', () => {
    const { container } = renderGraphContainer({
      loading: true,
      loadingStatus: 'Expanding similar results from the selected item',
      error: 'Network failed',
    })

    const graphPanel = container.querySelector('#graph-panel')

    expect(graphPanel?.getAttribute('aria-busy')).toBe('true')
    expect(screen.getAllByText(/expanding similar results from the selected item/i).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /retry loading images/i })).toBeTruthy()
    expect(screen.getByText('Network failed')).toBeTruthy()
  })

  it('passes preserved-state status text to the graph surface', () => {
    renderGraphContainer()

    expect(screen.getByTestId('graph3d-mock').textContent).toContain(
      'selected item shown because selected'
    )
  })
})
