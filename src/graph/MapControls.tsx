import { useRef, useState } from 'react'
import Icon from '../components/Icon'
import { angles } from './compass'
import type { ViewAngle } from './camera'

interface Props {
  fit: (view: ViewAngle) => void
  travel: (steps: number) => void
  nudge: (x: number, y: number, rotate: boolean) => void
}

const directions = [
  { name: 'up', x: 0, y: 1 },
  { name: 'left', x: -1, y: 0 },
  { name: 'right', x: 1, y: 0 },
  { name: 'down', x: 0, y: -1 },
]

export default function MapControls({ nudge, fit, travel }: Props) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <div className="map-help" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }} onKeyDown={event => {
      if (event.key !== 'Escape' || !open) return
      event.preventDefault()
      setOpen(false)
      trigger.current?.focus()
    }}>
      <button className="icon-btn" ref={trigger} type="button" title="Map controls"
        aria-label="Map controls" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="help" />
      </button>
      {open && (
        <div className="map-help-content">
          <h3>Map controls</h3>
          <p>Drag to orbit. Scroll or pinch to zoom. Try Shift + scroll or W and S to fly through the cloud.</p>
          <div className="map-help-row map-presets">
            {angles.map(({ view, key, label }) => (
              <button type="button" className="ui-btn ui-btn-secondary" key={key}
                onClick={() => fit(view)}>{label} ({key.toUpperCase()})</button>
            ))}
          </div>
          <div className="map-help-row map-travel">
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => travel(1)}>Forward (W)</button>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => travel(-1)}>Back (S)</button>
          </div>
          {['Pan', 'Rotate'].map(action => (
            <div key={action} className="map-help-row">
              <span>{action}</span>
              {directions.map(({ name, x, y }) => (
                <button className={`icon-btn nudge-${name}`} type="button" key={name}
                  aria-label={`${action} ${name}`} onClick={() => nudge(x, y, action === 'Rotate')}>
                  <Icon name="forward" size={15} />
                </button>
              ))}
            </div>
          ))}
          <p>Arrows browse. Enter inspects. F centers an image for orbiting. Esc closes the inspector.</p>
          <p>Shift + drag or Shift + arrows pans. Alt + arrows rotates. Space over the cloud inspects the current image.</p>
          <p>Numbers mark the closest matches, + marks an expansion and gold compares a pair. Depth helps separate images. Read the scores to compare similarity.</p>
          <p>Nearby shows five neighbors at most. Best links keeps groups connected. All links shows every pair above the threshold.</p>
        </div>
      )}
    </div>
  )
}
