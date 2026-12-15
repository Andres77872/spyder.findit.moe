import { useEffect, useRef } from 'react'
import Brand from './Brand'
import Icon from './Icon'
import ExpandToggle from './ExpandToggle'
import ViewToggle from './ViewToggle'
import type { ViewState } from '../types'
import './WorkspaceBar.css'

interface NodeCountInfo {
  visible: number
  total: number
}

interface Props {
  hasMap: boolean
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
  hasMap,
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
  const header = useRef<HTMLElement>(null)
  useEffect(() => {
    if (hasMap) header.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus()
  }, [hasMap])
  const thresholdLabel = `${Math.round(threshold * 100)}% minimum similarity between connected images`
  if (!hasMap) return <header className="workspace-bar"><Brand /></header>

  return (
    <header ref={header} className="workspace-bar">
      <div className="workspace-bar-start">
        <Brand />
        <ExpandToggle expanded={expanded} onToggle={onToggleExpanded} />
      </div>

      <ViewToggle viewMode={viewMode} onViewModeChange={onViewModeChange} />

      <div className="threshold-control">
        <label htmlFor="similarity-threshold">Link threshold</label>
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
        <span className="threshold-value" aria-hidden="true">{Math.round(threshold * 100)}%</span>
      </div>

      <p className="workspace-count">
        {nodeCountInfo.visible} of {nodeCountInfo.total}
      </p>

      <button
        type="button"
        className="ui-btn ui-btn-secondary workspace-reset"
        onClick={onReset}
        disabled={resetDisabled}
      >
        <Icon name="reset" /> Reset
      </button>
    </header>
  )
}
