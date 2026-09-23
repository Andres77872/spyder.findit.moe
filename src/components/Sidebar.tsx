import { useEffect, useState } from 'react'
import type { ResultItem } from '../types'
import './Sidebar.css'

interface Props {
  file: File
  dataItems: ResultItem[]
  loading: boolean
  loadingStatus?: string | null
  error: string | null
  onUpload: () => void
  onClear: () => void
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }
  return `${(bytes / 1024).toFixed(1)} KB`
}

export default function Sidebar({
  file,
  dataItems,
  loading,
  loadingStatus,
  error,
  onUpload,
  onClear,
}: Props) {
  const uploadStatus = loadingStatus ?? 'Searching for similar images'
  const selectedFileStatus = `Selected image ${file.name} is ready to search`
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    if (typeof URL.createObjectURL !== 'function') return
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  return (
    <aside id="app-sidebar" className="sidebar" aria-busy={loading} aria-label="Query image">
      <div className="sidebar-body">
        <section className="query-card">
          <p className="ui-kicker">Query image</p>
          <div className="preview-frame">
            {previewUrl && (
              <img src={previewUrl} alt={`Preview of ${file.name}`} className="preview-image" />
            )}
          </div>
          <div className="image-info">
            <p className="file-name" title={file.name}>{file.name}</p>
            <p className="file-size">{formatFileSize(file.size)}</p>
          </div>
        </section>

        <div className="controls">
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            onClick={onUpload}
            disabled={loading}
            aria-describedby="sidebar-selected-file-status sidebar-operation-status"
            aria-label={loading ? uploadStatus : 'Search similar images for selected file'}
          >
            {loading ? (
              <>
                <span className="loading-spinner" />
                Searching
              </>
            ) : (
              <>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.35-4.35" />
                </svg>
                Search similar
              </>
            )}
          </button>
          <button
            type="button"
            className="ui-btn ui-btn-secondary"
            onClick={onClear}
            disabled={loading}
            aria-describedby="sidebar-operation-status"
            aria-label={loading ? 'Clear disabled while search is in progress' : 'Clear selected image and results'}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 6h18" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
            Clear
          </button>
        </div>

        <p id="sidebar-selected-file-status" className="sr-only" role="status" aria-live="polite">
          {selectedFileStatus}
        </p>
        <p
          id="sidebar-operation-status"
          className={loading ? 'rail-status' : 'sr-only'}
          role="status"
          aria-live="polite"
        >
          {loading
            ? uploadStatus
            : error
              ? 'Search stopped. Error details and retry are available in the results area.'
              : 'Search controls are ready.'}
        </p>

        {error && (
          <div className="ui-alert" role="alert">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <p>{error}</p>
          </div>
        )}

        {dataItems.length > 0 && (
          <section className="results-info">
            <div className="results-stat">
              <span className="results-stat-value">{dataItems.length}</span>
              <span className="results-stat-label">similar images loaded</span>
            </div>
            <p className="hint">Select a result, then expand the search from that match.</p>
          </section>
        )}
      </div>

      <footer className="sidebar-footer">
        <a
          href="https://github.com/Andres77872/spyder.findit.moe"
          target="_blank"
          rel="noopener noreferrer"
        >
          View on GitHub
        </a>
      </footer>
    </aside>
  )
}
