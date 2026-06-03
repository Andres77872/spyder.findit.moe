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
  // Find top-5 most similar peers (by edge similarity)
  const similarPeers = useMemo(() => {
    if (!item) return []
    
    // Find edges connected to this item and sort by similarity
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
    
    // Sort by similarity descending and take top 5
    const topEdges = connectedEdges
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 5)
    
    // Get the peer items
    return topEdges.map(edge => {
      const peer = allItems.find(i => i.id === edge.peerId)
      return peer ? { ...peer, edgeSimilarity: edge.similarity } : null
    }).filter((x): x is ResultItem & { edgeSimilarity: number } => x !== null)
  }, [item, allItems, links])
  
  if (!item) {
    return (
      <div className="detail-panel detail-panel-empty">
        <div className="empty-content">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.3">
            <circle cx="12" cy="12" r="3"/>
            <path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>
          </svg>
          <p>Select a result to view details</p>
        </div>
      </div>
    )
  }
  
  return (
    <div className="detail-panel" role="region" aria-label="Result details">
      {/* Header with close button */}
      <div className="detail-header">
        <h3 className="detail-title">Details</h3>
        {onClose && (
          <button
            className="detail-close-btn"
            onClick={onClose}
            aria-label="Close detail panel"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
        )}
      </div>
      
      {/* Main image preview */}
      <div className="detail-image-container">
        <img src={item.img} alt={item.query} className="detail-image" />
        {item.generation > 0 && (
          <span className="detail-generation-badge">
            Expanded (G{item.generation})
          </span>
        )}
      </div>
      
      {/* Metadata section */}
      <div className="detail-content">
        {/* Query string */}
        <div className="detail-section">
          <label className="detail-label">Query</label>
          <p className="detail-query">{item.query}</p>
        </div>
        
        {/* Similarity scores */}
        <div className="detail-section">
          <label className="detail-label">Similarity to Query</label>
          <div className="detail-score-display">
            <span className="score-bar" style={{ width: `${item.querySimilarity * 100}%` }} />
            <span className="score-number">{item.querySimilarity.toFixed(3)}</span>
          </div>
        </div>
        
        {/* Generation info */}
        <div className="detail-section">
          <label className="detail-label">Generation</label>
          <span className={`detail-generation ${item.generation === 0 ? 'original' : 'expanded'}`}>
            {item.generation === 0 ? 'Original result' : `Level ${item.generation} expansion`}
          </span>
        </div>
        
        {/* Source pool */}
        {item.sourcePool && (
          <div className="detail-section">
            <label className="detail-label">Source Pool</label>
            <span className="detail-source-pool">{item.sourcePool}</span>
          </div>
        )}
        
        {/* Similar peers */}
        {similarPeers.length > 0 && (
          <div className="detail-section">
            <label className="detail-label">Most Similar Peers</label>
            <div className="similar-peers-list" role="list">
              {similarPeers.map((peer) => (
                <div key={peer.id} className="similar-peer" role="listitem">
                  <img src={peer.img} alt={peer.query} className="peer-thumbnail" />
                  <div className="peer-info">
                    <p className="peer-query">{peer.query}</p>
                    <span className="peer-score">{peer.edgeSimilarity.toFixed(2)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        
        {/* Actions */}
        <div className="detail-actions">
          {onFocusInGraph && (
            <button
              className="detail-action-btn focus-btn"
              onClick={onFocusInGraph}
              aria-label="Focus this item in graph"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="3"/>
                <path d="M12 2v2m0 16v2M2 12h2m16 0h2"/>
              </svg>
              Focus in Graph
            </button>
          )}
          {onExpand && (
            <button
              className="detail-action-btn expand-btn"
              onClick={() => onExpand(item)}
              disabled={loading}
              aria-label="Find similar images"
            >
              {loading ? (
                <span className="btn-loading">Loading...</span>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/>
                  </svg>
                  Expand Similar
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}