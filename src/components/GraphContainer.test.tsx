import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import GraphContainer from './GraphContainer'
import { result } from '../test/fixtures'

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

const items = [result(1), result(2, 'gelbooru')]

function renderGraphContainer(overrides: Partial<React.ComponentProps<typeof GraphContainer>> = {}) {
  return render(
    <GraphContainer
      view={{ all: { items, links: [] }, items, links: [], preservedIds: new Set(['findit:2']) }}
      selectedNodeId="findit:2"
      viewMode="graph"
      threshold={0.75}
      loading={false}
      loadingStatus={null}
      error={null}
      onNodeSelect={vi.fn()}
      onSearchSimilar={vi.fn()}
      onViewModeChange={vi.fn()}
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

  it('passes preserved-state status text to the graph surface', async () => {
    renderGraphContainer()

    expect((await screen.findByTestId('graph3d-mock')).textContent).toContain(
      'One selected image is outside the current link threshold'
    )
  })
})
