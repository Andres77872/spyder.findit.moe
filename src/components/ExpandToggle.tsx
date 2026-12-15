import Icon from './Icon'
import './ExpandToggle.css'

interface Props {
  expanded: boolean
  onToggle: () => void
}

export default function ExpandToggle({ expanded, onToggle }: Props) {
  const controlLabel = expanded
    ? 'Show query settings'
    : 'Hide query settings'

  return (
    <button
      className="btn-icon expand-toggle"
      onClick={onToggle}
      title={controlLabel}
      aria-label={controlLabel}
      aria-controls="app-sidebar"
      aria-expanded={!expanded}
    >
      <Icon name="settings" />
      <span>Query</span>
    </button>
  )
}
