import { useMemo } from 'react'
import type { ResultItem, GraphLink } from '../types'
import './DetailPanel.css'

interface DetailPanelProps {
  item: ResultItem | null
  allItems: ResultItem[]
  links: GraphLink[]
  onClose?: () => void
  onFocusInGraph?: () => void
  onExpand?: (item: ResultItem) => void
  loading?: boolean
}

export default function DetailPanel({
  item,
  allItems,
  links,
  onClose,
  onFocusInGraph,
  onExpand,
  loading,
}: DetailPanelProps) {
  const similarPeers = useMemo(() => {
    if (!item) return []

    const connectedEdges: { peerId: string; similarity: number }[] = []

    for (const link of links) {
      const sourceId = typeof link.source === 'string' ? link.source : link.source.id
      const targetId = typeof link.target === 'string' ? link.target : link.target.id

      if (sourceId === item.id) {
        connectedEdges.push({ peerId: targetId, similarity: link.value })
      } else if (targetId === item.id) {
        connectedEdges.push({ peerId: sourceId, similarity: link.value })
      }
    }

    const topEdges = connectedEdges
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 5)

    return topEdges.map(edge => {
      const peer = allItems.find(i => i.id === edge.peerId)
      return peer ? { ...peer, edgeSimilarity: edge.similarity } : null
    }).filter((peer): peer is ResultItem & { edgeSimilarity: number } => peer !== null)
  }, [item, allItems, links])

  if (!item) {
    return (
      <div className="detail-panel detail-panel-empty">
        <div className="ui-empty">
          <div className="ui-empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
              <rect x="4" y="4" width="16" height="16" rx="2" />
              <path d="M8 15l2.5-3 2 2.5L16 10" />
            </svg>
          </div>
          <h3>Inspector</h3>
          <p>Select a result to see its similarity, source, and closest matches.</p>
        </div>
      </div>
    )
  }

  const similarityPercent = Math.round(item.querySimilarity * 100)

  return (
    <div className="detail-panel">
      <div className="detail-header">
        <div className="detail-heading">
          <p className="ui-kicker">Inspector</p>
          <h3 className="detail-title">{item.query}</h3>
        </div>
        {onClose && (
          <button
            type="button"
            className="detail-close-btn"
            onClick={onClose}
            aria-label="Close detail panel"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      <div className="detail-image-container">
        <img src={item.img} alt={item.query} className="detail-image" />
        <span className={`detail-generation-badge ${item.generation === 0 ? 'original' : 'expanded'}`}>
          {item.generation === 0 ? 'Original' : `Expanded G${item.generation}`}
        </span>
      </div>

      <div className="detail-content">
        <section className="detail-section similarity-section">
          <div className="similarity-heading">
            <label className="detail-label" id="detail-similarity-label">Similarity to query</label>
            <span className="similarity-percent">{similarityPercent}%</span>
          </div>
          <div className="similarity-row">
            <div
              className="meter"
              role="meter"
              aria-labelledby="detail-similarity-label"
              aria-valuemin={0}
              aria-valuemax={1}
              aria-valuenow={item.querySimilarity}
              aria-valuetext={`${item.querySimilarity.toFixed(3)} similarity to the query`}
            >
              <span className="meter-fill" style={{ width: `${similarityPercent}%` }} />
            </div>
            <span className="score-number">{item.querySimilarity.toFixed(3)}</span>
          </div>
        </section>

        <section className="detail-meta">
          <div>
            <label className="detail-label">Generation</label>
            <span className={`detail-generation ${item.generation === 0 ? 'original' : 'expanded'}`}>
              {item.generation === 0 ? 'Original result' : `Level ${item.generation} expansion`}
            </span>
          </div>
          {item.sourcePool && (
            <div>
              <label className="detail-label">Source</label>
              <span className="detail-source-pool">{item.sourcePool}</span>
            </div>
          )}
        </section>

        {similarPeers.length > 0 && (
          <section className="detail-section">
            <label className="detail-label">Closest matches</label>
            <div className="similar-peers-list" role="list">
              {similarPeers.map(peer => (
                <div key={peer.id} className="similar-peer" role="listitem">
                  <img src={peer.img} alt="" className="peer-thumbnail" />
                  <div className="peer-info">
                    <p className="peer-query">{peer.query}</p>
                    <div className="meter peer-meter" aria-hidden="true">
                      <span
                        className="meter-fill"
                        style={{ width: `${Math.round(peer.edgeSimilarity * 100)}%` }}
                      />
                    </div>
                  </div>
                  <span className="peer-score">{peer.edgeSimilarity.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <div className="detail-actions">
        {onFocusInGraph && (
          <button
            type="button"
            className="ui-btn ui-btn-secondary detail-action-btn"
            onClick={onFocusInGraph}
            aria-label="Focus this item in graph"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v2m0 16v2M2 12h2m16 0h2" />
            </svg>
            Focus
          </button>
        )}
        {onExpand && (
          <button
            type="button"
            className="ui-btn ui-btn-primary detail-action-btn"
            onClick={() => onExpand(item)}
            disabled={loading}
            aria-label="Find similar images"
          >
            {loading ? (
              <span className="btn-loading">Loading</span>
            ) : (
              <>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 5v14M5 12h14" />
                </svg>
                Expand
              </>
            )}
          </button>
        )}
      </div>
    </div>
  )
}
