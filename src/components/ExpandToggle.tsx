import './ExpandToggle.css'

interface Props {
  expanded: boolean
  onToggle: () => void
}

export default function ExpandToggle({ expanded, onToggle }: Props) {
  const controlLabel = expanded
    ? 'Show sidebar controls drawer'
    : 'Hide sidebar controls drawer'

  return (
    <button
      className="btn-icon expand-toggle"
      onClick={onToggle}
      title={controlLabel}
      aria-label={controlLabel}
      aria-controls="app-sidebar"
      aria-expanded={!expanded}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        {expanded ? (
          <polyline points="9 18 15 12 9 6" />
        ) : (
          <polyline points="15 18 9 12 15 6" />
        )}
      </svg>
    </button>
  )
}
