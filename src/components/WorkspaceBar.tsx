import ExpandToggle from './ExpandToggle'
import ViewToggle from './ViewToggle'
import type { ViewState } from '../types'
import './WorkspaceBar.css'

interface NodeCountInfo {
  visible: number
  total: number
}

interface Props {
  expanded: boolean
  viewMode: ViewState
  threshold: number
  nodeCountInfo: NodeCountInfo
  loading: boolean
  resetDisabled: boolean
  onToggleExpanded: () => void
  onViewModeChange: (mode: ViewState) => void
  onThresholdChange: (value: number) => void
  onReset: () => void
}

export default function WorkspaceBar({
  expanded,
  viewMode,
  threshold,
  nodeCountInfo,
  loading,
  resetDisabled,
  onToggleExpanded,
  onViewModeChange,
  onThresholdChange,
  onReset,
}: Props) {
  const thresholdLabel = `${threshold.toFixed(2)} similarity threshold`

  return (
    <header className="workspace-bar">
      <div className="workspace-bar-start">
        <ExpandToggle expanded={expanded} onToggle={onToggleExpanded} />
        <p className="workspace-brand">
          <span className="title-find">Find</span>
          <span className="title-it">It</span>
        </p>
      </div>

      <ViewToggle viewMode={viewMode} onViewModeChange={onViewModeChange} />

      <div className="threshold-control">
        <label htmlFor="similarity-threshold">Similarity</label>
        <input
          id="similarity-threshold"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={threshold}
          disabled={loading}
          aria-valuemin={0}
          aria-valuemax={1}
          aria-valuenow={Number(threshold.toFixed(2))}
          aria-valuetext={thresholdLabel}
          onChange={(event) => onThresholdChange(Number(event.target.value))}
        />
        <span className="threshold-value" aria-hidden="true">{threshold.toFixed(2)}</span>
      </div>

      <p className="workspace-count" aria-live="polite">
        {nodeCountInfo.visible} of {nodeCountInfo.total}
      </p>

      <button
        type="button"
        className="ui-btn ui-btn-secondary workspace-reset"
        onClick={onReset}
        disabled={resetDisabled}
      >
        Reset
      </button>
    </header>
  )
}
