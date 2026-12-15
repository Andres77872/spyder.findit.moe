import React, { useEffect, useState } from 'react'
import Brand from './Brand'
import Icon from './Icon'
import './LandingUploader.css'

interface Props {
  error?: string | null
  dragActive: boolean
  onDragOver: (e: React.DragEvent<HTMLElement>) => void
  onDragLeave: (e: React.DragEvent<HTMLElement>) => void
  onDrop: (e: React.DragEvent<HTMLElement>) => void
  onPasteFile?: (file: File) => void
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void
}

export default function LandingUploader({
  error,
  dragActive,
  onDragOver,
  onDragLeave,
  onDrop,
  onFileChange,
  onPasteFile,
}: Props) {
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null)

  useEffect(() => {
    if (!onPasteFile) return
    function paste(event: ClipboardEvent) {
      const file = event.clipboardData?.files[0]
      if (file?.type.startsWith('image/')) onPasteFile?.(file)
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  }, [onPasteFile])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSelectedFileName(e.target.files?.[0]?.name ?? null)
    onFileChange(e)
  }

  return (
    <main
      className={`landing${dragActive ? ' is-dragging' : ''}`}
      onDragOver={onDragOver}
      onDragEnter={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <header>
        <Brand />
        <a href="https://github.com/Andres77872/spyder.findit.moe" target="_blank" rel="noopener noreferrer">
          View on GitHub <Icon name="external" size={15} />
        </a>
      </header>
      <div className="landing-shell">
        <img src="/map-preview.svg" className="landing-illustration" alt="" width="432" height="165" />
        <h2>Find images that <span>look alike.</span></h2>
        <p className="landing-lead">Start with one image. Compare matches, inspect their sources and follow connections across a visual map.</p>
        <div className="landing-panel">
          <input id="landing-upload-input" className="sr-only landing-upload-input"
            type="file" accept="image/jpeg,image/png,image/gif,image/webp"
            onChange={handleFileChange} aria-label="Upload image file"
            aria-describedby="landing-upload-description landing-upload-file-types landing-upload-status" />
          <label htmlFor="landing-upload-input" className="upload-area">
            <span className="ui-btn ui-btn-primary"><Icon name="upload" /> Choose image</span>
            <span id="landing-upload-description">
              {dragActive ? 'Drop your image here' : 'Drag and drop or paste an image'}
            </span>
          </label>
        </div>
        <p id="landing-upload-file-types">JPG, PNG, GIF or WebP · Up to 16 megapixels · Under 8 MiB</p>
        <p id="landing-upload-status" aria-live="polite">
          {error ? <span role="alert">{error}</span> : selectedFileName && `Selected file: ${selectedFileName}`}
        </p>
      </div>
    </main>
  )
}
