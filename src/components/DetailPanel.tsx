import { useLayoutEffect, useRef, useState } from 'react'
import type { ResultItem } from '../types'
import { percent, postLabel } from '../types'
import type { Neighbor } from '../utils/connections'
import Icon from './Icon'
import './DetailPanel.css'

interface DetailPanelProps {
  item: ResultItem
  allItems: ResultItem[]
  peers: Neighbor[]
  onClose: () => void
  onFocusInGraph: () => void
  onSearchSimilar: (item: ResultItem) => void
  onInspect: (id: string) => void
  onPreview: (id: string | null) => void
  onBack?: () => void
  onForward?: () => void
  loading: boolean
  retryAfter: number
  overlay: boolean
}

export default function DetailPanel({
  item, allItems, peers, onClose, onFocusInGraph, onSearchSimilar, onInspect, onPreview,
  onBack, onForward, loading, retryAfter, overlay,
}: DetailPanelProps) {
  const content = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const navigating = useRef(false)
  const preview = useRef<HTMLDialogElement>(null)
  const [enlarged, setEnlarged] = useState(false)
  const label = postLabel(item.sources[0])
  const { dimensions, color, foundFrom } = item
  const canReturn = foundFrom && allItems.some(entry => entry.id === foundFrom.id)

  function navigate(next: () => void) {
    // The triggering button can disappear or become disabled before the next layout.
    navigating.current = true
    onPreview(null)
    next()
  }

  useLayoutEffect(() => {
    if (content.current) content.current.scrollTop = 0
    if (navigating.current || overlay) heading.current?.focus({ preventScroll: true })
    navigating.current = false
  }, [item.id, overlay])

  return (
    <div className="detail-panel">
      <div className="detail-header">
        <div className="detail-heading">
          <p className="ui-kicker">Image details</p>
          <h2 className="detail-title" ref={heading} tabIndex={-1}>{label}</h2>
        </div>
        <div className="detail-history">
          <button className="icon-btn" type="button" disabled={!onBack || loading} onClick={() => onBack && navigate(onBack)}
            aria-label="Previous inspected image" title="Previous inspected image"><Icon name="back" /></button>
          <button className="icon-btn" type="button" disabled={!onForward || loading} onClick={() => onForward && navigate(onForward)}
            aria-label="Next inspected image" title="Next inspected image"><Icon name="forward" /></button>
        </div>
        <button type="button" className="icon-btn detail-close-btn" onClick={onClose}
          aria-label="Close detail panel" title="Close details (Esc)"><Icon name="close" /></button>
      </div>

      <div className="detail-content" ref={content}>
        <button className="detail-image-container" type="button" aria-label={`Enlarge ${label}`}
          onClick={() => {
            setEnlarged(true)
            preview.current?.showModal()
          }}>
          <img key={item.preview} src={item.preview} alt={label} decoding="async" className="detail-image"
            onError={event => { event.currentTarget.hidden = true }} />
          <span className="missing-image">Preview unavailable. Try the full image.</span>
          <span className="enlarge-icon"><Icon name="expand" /></span>
        </button>

        <section className="detail-info">
          <div className="similarity-heading">
            <span id="detail-similarity-label">Similarity to upload</span>
            <strong>{percent(item.querySimilarity)}</strong>
          </div>
          <div className="meter" role="meter" aria-labelledby="detail-similarity-label"
            aria-valuemin={0} aria-valuemax={1} aria-valuenow={item.querySimilarity}
            aria-valuetext={percent(item.querySimilarity)}>
            <span className="meter-fill" style={{ width: percent(item.querySimilarity) }} />
          </div>
          <dl className="detail-meta">
            <div><dt>Dimensions</dt><dd>{dimensions
              ? `${dimensions.width} × ${dimensions.height} px` : 'Unavailable'}</dd></div>
            <div><dt>Image ID</dt><dd>#{item.imageId}</dd></div>
            <div><dt>Indexed color</dt><dd>{color
              ? <><i className="color-sample" style={{ backgroundColor: color }} />{color}</>
              : 'Unavailable'}</dd></div>
            <div><dt>Added by</dt><dd>{item.generation ? `Expansion ${item.generation}` : 'Initial search'}</dd></div>
          </dl>
          {foundFrom && <p className="found-from">
            Found from {canReturn
              ? <button type="button" disabled={loading} onClick={() => navigate(() => onInspect(foundFrom.id))}>{foundFrom.label}</button>
              : foundFrom.label}
          </p>}
        </section>

        <section className="detail-section">
          <h3>Source posts <span>{item.sources.length}</span></h3>
          <div className="detail-sources">
            {item.sources.map(post => (
              <a key={`${post.pool}:${post.id}`} href={post.source} target="_blank"
                className="detail-source-pool" rel="noopener noreferrer">
                {postLabel(post)}<Icon name="external" size={14} />
              </a>
            ))}
          </div>
        </section>

        <section className="detail-section detail-peers">
          <h3>Closest to this image</h3>
          {peers.length ? (
            <div className="similar-peers-list">
              {peers.map(({ id, value }, index) => {
                const peer = allItems.find(entry => entry.id === id)
                if (!peer) return null
                const name = postLabel(peer.sources[0])
                return (
                  <button key={id} type="button" className="similar-peer" disabled={loading}
                    aria-label={`Inspect ${name}, ${percent(value)} similar to this image`}
                    onPointerEnter={() => onPreview(id)} onPointerLeave={() => onPreview(null)}
                    onFocus={() => onPreview(id)} onBlur={() => onPreview(null)}
                    onClick={() => navigate(() => onInspect(id))}>
                    <span className="peer-rank">{index + 1}</span>
                    <img src={peer.preview} alt="" className="peer-thumbnail" loading="lazy" />
                    <span className="peer-query">{name}</span>
                    <strong>{percent(value)}</strong>
                    <Icon name="forward" size={15} />
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="hint">{allItems.length === 1
              ? 'Search similar to add related images.'
              : 'No connections at this threshold. Lower the link threshold to see more.'}</p>
          )}
        </section>
      </div>

      <div className="detail-actions">
        <button className="ui-btn ui-btn-primary" type="button" onClick={() => onSearchSimilar(item)}
          disabled={loading || retryAfter > 0} aria-label="Search similar images for this result"
          title="Add related images to this map">
          {loading ? <span className="loading-spinner" /> : <Icon name="network" />}
          {loading ? 'Searching' : 'Search similar'}
        </button>
        <button className="ui-btn ui-btn-secondary" type="button" onClick={onFocusInGraph}
          disabled={loading} aria-label="Focus this item in graph">
          <Icon name="focus" /> Focus
        </button>
      </div>

      <dialog className="image-dialog" ref={preview} onClose={() => setEnlarged(false)} aria-label={`Enlarged preview of ${label}`}
        onClick={event => { if (event.target === event.currentTarget) preview.current?.close() }}>
        <div className="image-dialog-heading">
          <strong>{label}</strong>
          <button className="icon-btn" type="button" aria-label="Close enlarged preview"
            onClick={() => preview.current?.close()}><Icon name="close" /></button>
        </div>
        {enlarged && (
          <>
            <img src={item.img} alt={label} decoding="async" onError={event => {
              if (event.currentTarget.src !== item.preview) event.currentTarget.src = item.preview
              else event.currentTarget.hidden = true
            }} />
            <p className="missing-image">Image unavailable. Check the source posts in the inspector.</p>
          </>
        )}
      </dialog>
    </div>
  )
}
