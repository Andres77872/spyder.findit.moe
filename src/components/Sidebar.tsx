import { useEffect, useRef, useState } from 'react'
import './Sidebar.css'

interface Props {
  hasMap?: boolean
  file: File
  catalog: string[] | null
  selectedPools?: string[]
  activePools?: string[]
  onPoolsChange: (pools: string[] | undefined) => void
  retryAfter: number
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
  hasMap = false,
  file,
  catalog,
  selectedPools,
  activePools,
  onPoolsChange,
  retryAfter,
  loading,
  loadingStatus,
  error,
  onUpload,
  onClear,
}: Props) {
  const uploadStatus = loadingStatus ?? 'Searching for similar images'
  const selectedFileStatus = `Selected image ${file.name} is ready to search`
  const [dimensions, setDimensions] = useState('')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const Region = hasMap ? 'aside' : 'main'
  const intro = useRef<HTMLHeadingElement>(null)
  const selected = selectedPools ?? catalog ?? []
  const changed = activePools && catalog?.length && (
    activePools.length !== selected.length || activePools.some(pool => !selected.includes(pool))
  )

  useEffect(() => {
    intro.current?.focus({ preventScroll: true })
    if (typeof URL.createObjectURL !== 'function') return
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  return (
    <Region id="app-sidebar" className="sidebar" aria-busy={loading} aria-label="Query image">
      <div className="sidebar-body">
        <section className="query-card">
          <p className="ui-kicker">Query image</p>
          <div className="preview-frame">
            {previewUrl && (
              <img src={previewUrl} alt={`Preview of ${file.name}`} className="preview-image"
                onLoad={event => {
                  const { naturalWidth, naturalHeight } = event.currentTarget
                  setDimensions(`${naturalWidth} × ${naturalHeight} px`)
                }} />
            )}
          </div>
          <div className="image-info">
            <p className="file-name" title={file.name}>{file.name}</p>
            <p className="file-size">{formatFileSize(file.size)}{dimensions && ` · ${dimensions}`}</p>
          </div>
        </section>

        {!hasMap && <div className="query-intro">
          <h2 ref={intro} tabIndex={-1}>Search this image</h2>
          <p>Choose sources to explore. Your image is sent when you start the search.</p>
        </div>}

        {catalog?.length ? (
          <div className="source-picker">
            <details onKeyDown={event => {
              if (event.key === 'Escape') {
                event.currentTarget.open = false
                event.currentTarget.querySelector('summary')?.focus()
              }
            }} onBlur={event => {
              if (hasMap && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
                event.currentTarget.open = false
              }
            }}>
              <summary>
                Sources
                <span>{selected.length === catalog.length ? `All ${catalog.length}` : `${selected.length} of ${catalog.length}`}</span>
              </summary>
              <fieldset disabled={loading}>
                <legend className="sr-only">Sources for the next image search</legend>
                <button
                  type="button"
                  onClick={() => onPoolsChange(selected.length === catalog.length ? [] : undefined)}
                >
                  {selected.length === catalog.length ? 'Deselect all' : 'Select all'}
                </button>
                {catalog.map(pool => (
                  <label key={pool}>
                    <input
                      type="checkbox"
                      checked={selected.includes(pool)}
                      onChange={event => onPoolsChange(event.target.checked
                        ? [...selected, pool]
                        : selected.filter(name => name !== pool))}
                    />
                    {pool}
                  </label>
                ))}
              </fieldset>
            </details>
            {selected.length === 0 ? (
              <p className="hint" role="status">Select at least one source.</p>
            ) : changed ? (
              <p className="hint" role="status">Search again to apply. The current map uses {activePools.join(', ')}.</p>
            ) : null}
          </div>
        ) : (
          <p className="hint" role="status">
            {catalog === null ? 'Loading sources…' : 'Source list unavailable. Search will use all sources.'}
          </p>
        )}

        <div className="controls">
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            onClick={onUpload}
            disabled={loading || retryAfter > 0 || selectedPools?.length === 0}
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
            aria-describedby="sidebar-operation-status"
            aria-label={loading && !hasMap ? 'Cancel search and clear selected image' : 'Clear selected image and results'}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 6h18" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
            {loading && !hasMap ? 'Cancel' : 'Clear'}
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

        {error && <p className="sr-only">{error}</p>}
        {!hasMap && <p className="query-ratings">General and Sensitive ratings · Up to 128 matches</p>}
      </div>
    </Region>
  )
}
