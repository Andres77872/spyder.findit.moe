import type { ViewState } from '../types'
import './ViewToggle.css'

interface ViewToggleProps {
  viewMode: ViewState
  onViewModeChange: (mode: ViewState) => void
}

export default function ViewToggle({ viewMode, onViewModeChange }: ViewToggleProps) {
  return (
    <div className="view-toggle" role="tablist" aria-label="View mode">
      <button
        id="list-tab"
        role="tab"
        aria-selected={viewMode === 'list'}
        aria-controls="result-list-panel"
        className={`view-toggle-btn ${viewMode === 'list' ? 'active' : ''}`}
        onClick={() => onViewModeChange('list')}
        title="List view"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
        <span>List</span>
      </button>
      <button
        id="hybrid-tab"
        role="tab"
        aria-selected={viewMode === 'hybrid'}
        aria-controls="graph-panel"
        className={`view-toggle-btn ${viewMode === 'hybrid' ? 'active' : ''}`}
        onClick={() => onViewModeChange('hybrid')}
        title="Hybrid view (list + graph)"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M4 7h8M4 12h8M4 17h8" />
          <circle cx="17" cy="8" r="2" />
          <circle cx="19" cy="16" r="2" />
          <path d="M17 10v4" />
        </svg>
        <span>Hybrid</span>
      </button>
      <button
        id="graph-tab"
        role="tab"
        aria-selected={viewMode === 'graph'}
        aria-controls="graph-panel"
        className={`view-toggle-btn ${viewMode === 'graph' ? 'active' : ''}`}
        onClick={() => onViewModeChange('graph')}
        title="Graph view"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="6" cy="6" r="3" />
          <circle cx="18" cy="18" r="3" />
          <circle cx="18" cy="6" r="3" />
          <circle cx="6" cy="18" r="3" />
          <path d="M6 9v6M18 9v6M9 6h6M9 18h6" />
        </svg>
        <span>Graph</span>
      </button>
    </div>
  )
}