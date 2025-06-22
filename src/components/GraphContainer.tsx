import { useState } from 'react'
import ForceGraph3DTemplate from '../ForceGraph3DTemplate'
import Graph3DThreeJS from '../Graph3DThreeJS'
import './GraphContainer.css'

type DataItem = { vector: number[]; img: string; query: string }

interface Props {
  dataItems: DataItem[]
  loading: boolean
  onNodeClick: (node: { query: string }) => void
}

export default function GraphContainer({ dataItems, loading, onNodeClick }: Props) {
  const [useThreeJS, setUseThreeJS] = useState(false)

  return (
    <div className="graph-container">
      {loading && (
        <div className="loading-overlay">
          <div className="loading-content">
            <div className="loading-spinner large"></div>
            <p>Analyzing image similarity...</p>
          </div>
        </div>
      )}
      {dataItems.length > 0 && !loading && (
        <>
          <div className="graph-toggle">
            <button 
              className={`toggle-btn ${!useThreeJS ? 'active' : ''}`}
              onClick={() => setUseThreeJS(false)}
              title="Use react-force-graph-3d library"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
                <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
                <line x1="12" y1="22.08" x2="12" y2="12"/>
              </svg>
              Force Graph 3D
            </button>
            <button 
              className={`toggle-btn ${useThreeJS ? 'active' : ''}`}
              onClick={() => setUseThreeJS(true)}
              title="Use Three.js implementation"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/>
                <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/>
                <path d="M2 12h20"/>
              </svg>
              Three.js
            </button>
          </div>
          {useThreeJS ? (
            <Graph3DThreeJS dataItems={dataItems} onNodeClick={onNodeClick} loading={loading} />
          ) : (
            <ForceGraph3DTemplate dataItems={dataItems} onNodeClick={onNodeClick} loading={loading} />
          )}
        </>
      )}
      {dataItems.length === 0 && !loading && (
        <div className="empty-state">
          <svg width="120" height="120" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="1" opacity="0.3">
            <circle cx="12" cy="12" r="3"/>
            <path d="M12 1v6m0 6v6m11-7h-6m-6 0H1"/>
            <path d="m20.5 7.5L16 12l4.5 4.5M3.5 7.5 8 12l-4.5 4.5"/>
          </svg>
          <p>Upload an image and click "Search Similar" to see the visualization</p>
        </div>
      )}
    </div>
  )
}