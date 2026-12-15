import type { ViewState } from '../types'
import Icon from './Icon'
import './ViewToggle.css'

interface ViewToggleProps {
  viewMode: ViewState
  onViewModeChange: (mode: ViewState) => void
}

const modes = [
  { id: 'list', icon: 'list', label: 'List' },
  { id: 'hybrid', icon: 'hybrid', label: 'Hybrid' },
  { id: 'graph', icon: 'network', label: 'Graph' },
] as const

export default function ViewToggle({ viewMode, onViewModeChange }: ViewToggleProps) {
  return (
    <div className="view-toggle" role="tablist" aria-label="View mode">
      {modes.map(({ id, icon, label }, index) => (
        <button
          key={id}
          id={`${id}-tab`}
          type="button"
          role="tab"
          aria-selected={viewMode === id}
          aria-controls="explorer-view"
          aria-label={label}
          tabIndex={viewMode === id ? 0 : -1}
          className={`view-toggle-btn${viewMode === id ? ' active' : ''}`}
          onClick={() => onViewModeChange(id)}
          onKeyDown={event => {
            const next = {
              ArrowLeft: (index + modes.length - 1) % modes.length,
              ArrowRight: (index + 1) % modes.length,
              Home: 0,
              End: modes.length - 1,
            }[event.key]
            if (next === undefined) return
            event.preventDefault()
            const mode = modes[next].id
            onViewModeChange(mode)
            document.getElementById(`${mode}-tab`)?.focus()
          }}
          title={id === 'hybrid' ? 'List and graph' : label}
        >
          <Icon name={icon} size={16} />
          <span>{label}</span>
        </button>
      ))}
    </div>
  )
}
