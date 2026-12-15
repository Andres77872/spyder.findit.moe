import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import Icon from './components/Icon'
import MapNode from './graph/MapNode'
import { angles } from './graph/compass'
import MapControls from './graph/MapControls'
import { useGraphViewport } from './graph/useGraphViewport'
import { percent, postLabel, type GraphLink } from './types'
import type { GraphView } from './utils/graphData'
import { useMapLayout } from './graph/useMapLayout'
import { closestNeighbors, countAtThreshold, type Connections } from './utils/connections'
import './Graph3DThreeJS.css'

interface Props {
  view: GraphView
  connections: Connections
  threshold: number
  previewId: string | null
  selectedNodeId: string | null
  loading: boolean
  suspended: boolean
  statusText: string
  focusToken: number
  onNodeSelect: (id: string) => void
}

type DisplayMode = 'nearby' | 'best' | 'all'
const NO_LINKS: GraphLink[] = []
type Gesture = { pointer: number; x: number; y: number; id: string }

export default function Graph3DThreeJS({
  view, connections, threshold, previewId, selectedNodeId, loading, suspended, statusText, focusToken, onNodeSelect,
}: Props) {
  const [spread, setSpread] = useState(false)
  const [preference, setPreference] = useState<DisplayMode | null>(null)
  const [shortSide, setShortSide] = useState(0)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const clickTarget = useRef<string | null>(null)
  const { all, items, preservedIds } = view
  // Switch only the presentation when a dense overview would make hit targets too small.
  const compact = all.items.length > 6 && shortSide < Math.min(400, Math.sqrt(all.items.length) * 44)
  const mode = preference ?? (compact ? 'nearby' : 'best')
  const nearby = mode === 'nearby'
  const showAll = mode === 'all'
  const anchor = useMemo(() => {
    if (!nearby || !items.length) return null
    return items.find(item => item.id === selectedNodeId)
      ?? items.reduce((top, item) => item.querySimilarity > top.querySimilarity ? item : top)
  }, [nearby, items, selectedNodeId])
  const preview = items.find(node => node.id === (previewId ?? hoverId))
  const activeId = anchor?.id ?? selectedNodeId ?? preview?.id ?? null
  const nearest = useMemo(() => closestNeighbors(connections, activeId, threshold),
    [connections, activeId, threshold])
  const { nodes: layout, fallback } = useMapLayout(
    all.items, connections.layoutLinks, anchor, anchor ? nearest : null, spread, shortSide > 0 && (!nearby || !!anchor),
  )
  const visible = useMemo(() => {
    if (nearby || items === all.items) return layout
    const ids = new Set(items.map(item => item.id))
    return layout.filter(node => ids.has(node.id))
  }, [nearby, items, all.items, layout])

  const links = nearby ? NO_LINKS : showAll ? connections.ranked : connections.overview
  const count = layout.length ? countAtThreshold(links, threshold) : 0
  const hovered = visible.find(node => node.id === preview?.id)
  const reference = selectedNodeId ?? anchor?.id
  const comparison = reference && hovered && hovered.id !== reference
    ? connections.neighbors.get(reference)?.find(peer => peer.id === hovered.id)
    : undefined
  const highlighted = useMemo(() => {
    const edges = nearest.map(peer => peer.link)
    if (comparison && comparison.value >= threshold && !edges.includes(comparison.link)) edges.push(comparison.link)
    return edges
  }, [nearest, comparison, threshold])
  const comparing = comparison && comparison.value >= threshold ? comparison.link : undefined
  const { surface, canvas, compass, orbiting, zoomLabel, thumbnails, viewport, unavailable } = useGraphViewport({
    layout, visible, links, count, highlighted, comparing, selectedId: selectedNodeId,
    focusToken, onResize: setShortSide, suspended,
  })

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (!visible.length || event.ctrlKey || event.metaKey) return
    const target = event.target as HTMLElement
    const current = target.closest<HTMLButtonElement>('[data-node]')?.dataset.node
    const inCloud = surface.current?.contains(target)
    const index = visible.findIndex(node => node.id === (current ?? selectedNodeId))
    const { key } = event
    const letter = key.toLowerCase()
    const angle = angles.find(axis => axis.key === letter)
    const direction = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1],
    }[key]
    if (angle) {
      viewport.current?.fit(angle.view)
    } else if (letter === 'w' || letter === 's') {
      viewport.current?.travel(letter === 'w' ? 1 : -1)
    } else if (letter === 'f') {
      const id = visible[Math.max(0, index)].id
      const ids = new Set(closestNeighbors(connections, id, threshold).map(peer => peer.id))
      viewport.current?.focus(id, visible.filter(node => ids.has(node.id)))
    } else if (!inCloud) {
      return
    } else if (direction && (event.shiftKey || event.altKey)) {
      viewport.current?.nudge(direction[0], direction[1], event.altKey)
    } else if (direction) {
      const id = visible[Math.max(0, index)].id
      viewport.current?.moveFocus(id, direction[0], -direction[1])
    } else if (key === 'Home' || key === 'End') {
      viewport.current?.moveFocus(visible[key === 'Home' ? 0 : visible.length - 1].id)
    } else if (key === '+' || key === '=' || key === '-') {
      viewport.current?.zoom(key === '-' ? 1.25 : 0.8)
    } else if (!current && (key === 'Enter' || key === ' ')) {
      onNodeSelect(visible[Math.max(0, index)].id)
    } else if (key === 'Escape' && hoverId && !selectedNodeId) {
      setHoverId(null)
    } else return
    event.preventDefault()
  }

  if (unavailable && !items.length) return null
  if (unavailable) return (
    <div className="ui-empty" role="status">
      <h3>3D view unavailable</h3>
      <p>Use List to explore the same results without WebGL 2.</p>
    </div>
  )

  const extras = highlighted.filter(link => !showAll && !connections.overview.includes(link)).length
  return (
    <section className="graph3d-container" hidden={!items.length} data-comparing={!!comparing} aria-label="3D similarity graph" aria-busy={loading || !layout.length}>
      <header className="map-header">
        <div className="map-count" title={nearby ? "Reference and its closest neighbors" : "Displayed links out of all connections above the threshold"}>
          <Icon name="network" size={16} />
          <span>{nearby ? `${visible.length} of ${items.length} images`
            : `${count + extras} of ${view.links.length} links`}</span>
        </div>
        <select className="sort-select" aria-label="Connections shown"
          value={mode} onChange={event => setPreference(event.target.value as DisplayMode)}>
          <option value="nearby">Nearby</option>
          <option value="best">Best links</option>
          <option value="all">All links</option>
        </select>
        <MapControls nudge={(x, y, rotate) => viewport.current?.nudge(x, y, rotate)}
          fit={view => viewport.current?.fit(view)} travel={steps => viewport.current?.travel(steps)} />
      </header>
      <div className="map-stage" onKeyDown={navigate}>
        <div className={`graph3d-canvas${activeId ? ' has-highlight' : ''}`}
          ref={surface} role="group" tabIndex={0}
          aria-label="3D image cloud. Arrows browse, Enter inspects, W and S move through the cloud."
          aria-describedby="graph-status"
          onPointerDownCapture={event => {
            setHoverId(null)
            clickTarget.current = null
            const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-node]')
            gesture.current = event.isPrimary && event.button === 0
              ? { pointer: event.pointerId, x: event.clientX, y: event.clientY, id: button?.dataset.node ?? '' }
              : null
          }}
          onPointerMoveCapture={event => {
            const tap = gesture.current
            if (tap && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 6) gesture.current = null
          }}
          onPointerCancel={() => { gesture.current = null }}
          onPointerUp={event => {
            // OrbitControls captures the pointer on the surface, including taps on a thumbnail.
            const tap = gesture.current
            gesture.current = null
            if (!tap || tap.pointer !== event.pointerId || loading ||
              Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 6) return
            clickTarget.current = tap.id
          }}
          onClick={event => {
            // Wait for the native click. An overlay opened on touchend could receive that same tap.
            const id = event.detail === 0
              ? (event.target as HTMLElement).closest<HTMLButtonElement>('[data-node]')?.dataset.node
              : clickTarget.current
            clickTarget.current = null
            if (id != null && !loading && (id || selectedNodeId)) onNodeSelect(id)
          }}
          onPointerLeave={() => setHoverId(null)}>
          <canvas ref={canvas} aria-hidden="true" />
          {!layout.length && <p className="map-preparing" role="status">Placing images…</p>}
          {visible.map(node => (
            <MapNode key={node.id} node={node}
              anchor={node.id === anchor?.id}
              selected={node.id === selectedNodeId}
              preview={hovered?.id === node.id}
              rank={nearest.findIndex(peer => peer.id === node.id)}
              thumbnails={thumbnails} onHover={setHoverId} />
          ))}
        </div>
        <div className="view-compass" ref={compass} role="group" aria-label="Cloud orientation">
          <svg viewBox="-50 -50 100 100" aria-hidden="true">
            {angles.map(({ key }) => <line key={key} className={`arm-${key}`} />)}
          </svg>
          {angles.map(({ key, label, view }) => (
            <button key={key} data-axis={key} type="button"
              onClick={() => viewport.current?.fit(view)}
              aria-label={`${label} view`} title={`${label} view (${key.toUpperCase()})`}>
              {key.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="map-tools">
          <button type="button" className="icon-btn orbit-toggle" aria-label={orbiting ? 'Pause orbit' : 'Orbit cloud'}
            aria-pressed={orbiting} disabled={loading || visible.length < 2}
            title={orbiting ? 'Pause orbit' : 'Orbit cloud'}
            onClick={() => viewport.current?.setOrbit(!orbiting)}>
            <Icon name={orbiting ? 'pause' : 'orbit'} /><span>{orbiting ? 'Pause' : 'Orbit'}</span>
          </button>
          <button type="button" className="icon-btn" title="Zoom in (+)" aria-label="Zoom in"
            onClick={() => viewport.current?.zoom(0.8)}><Icon name="plus" /></button>
          <span className="map-zoom" ref={zoomLabel}>100%</span>
          <button type="button" className="icon-btn" title="Zoom out (−)" aria-label="Zoom out"
            onClick={() => viewport.current?.zoom(1.25)}><Icon name="minus" /></button>
          <button type="button" className="icon-btn" aria-label="Reset view" title="Fit the map"
            onClick={() => viewport.current?.fit()}><Icon name="focus" /></button>
          {!nearby && <button type="button" className="icon-btn" aria-label="Spread nodes" aria-pressed={spread}
            title={spread ? 'Restore similarity layout' : 'Spread nodes'}
            onClick={() => setSpread(value => !value)}><Icon name={spread ? 'restore' : 'expand'} /></button>}
        </div>
      </div>
      <footer className="map-caption" aria-label={statusText}>
        {hovered ? (
          <>
            <strong>{postLabel(hovered.sources[0])}</strong>
            <span>{comparison
              ? `${percent(comparison.value)} to ${selectedNodeId ? 'selection' : 'center'}${comparison.value < threshold ? ' · Below threshold' : ''}`
              : `${percent(hovered.querySimilarity)} to upload`}</span>
          </>
        ) : anchor ? (
          <span>Closest to <strong>{postLabel(anchor.sources[0])}</strong> · {nearest.length} links</span>
        ) : selectedNodeId ? (
          <span>{preservedIds.has(selectedNodeId) ? 'Selection kept below threshold'
            : nearest.length ? `${nearest.length} closest connections highlighted` : 'No connections above threshold'}</span>
        ) : fallback ? (
          <span>Automatic layout unavailable. Images are spaced evenly.</span>
        ) : (
          <span>Drag to orbit · Scroll to zoom · Shift + scroll or W / S to fly</span>
        )}
      </footer>
    </section>
  )
}
