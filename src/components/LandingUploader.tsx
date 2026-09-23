import React, { useState } from 'react'
import './LandingUploader.css'

interface Props {
  dragActive: boolean
  onDragOver: (e: React.DragEvent<HTMLDivElement>) => void
  onDragLeave: (e: React.DragEvent<HTMLDivElement>) => void
  onDrop: (e: React.DragEvent<HTMLDivElement>) => void
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void
}

const FORMATS = ['JPG', 'PNG', 'GIF', 'WebP']

export default function LandingUploader({
  dragActive,
  onDragOver,
  onDragLeave,
  onDrop,
  onFileChange,
}: Props) {
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null)

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSelectedFileName(e.target.files?.[0]?.name ?? null)
    onFileChange(e)
  }

  return (
    <div
      className={`landing${dragActive ? ' is-dragging' : ''}`}
      onDragOver={onDragOver}
      onDragEnter={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="landing-atmosphere" aria-hidden="true" />
      <div className="landing-shell">
        <header className="landing-brand">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="6" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </span>
          <div>
            <h1 className="app-title">
              <span className="title-find">Find</span>
              <span className="title-it">It</span>
            </h1>
            <p className="app-subtitle">Visual Image Search Engine</p>
          </div>
        </header>

        <div className="landing-layout">
          <section className="landing-intro">
            <p className="ui-kicker">Similarity explorer</p>
            <h2>Find images that look like yours.</h2>
            <p className="landing-lead">
              Upload a picture, rank the closest matches, and grow a similarity map from any result.
            </p>
            <ol className="landing-steps">
              <li>
                <span>1</span>
                Drop an image to start
              </li>
              <li>
                <span>2</span>
                Search for similar matches
              </li>
              <li>
                <span>3</span>
                Expand the map from any result
              </li>
            </ol>
          </section>

          <div className="landing-panel">
            <input
              id="landing-upload-input"
              className="sr-only landing-upload-input"
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              aria-describedby="landing-upload-description landing-upload-file-types landing-upload-status landing-upload-jsdom-note"
            />
            <label htmlFor="landing-upload-input" className={`upload-area${dragActive ? ' active' : ''}`}>
              <span className="sr-only">Upload image file</span>
              <span className="upload-icon" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                     strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="17 8 12 3 7 8"/>
                  <line x1="12" y1="3" x2="12" y2="15"/>
                </svg>
              </span>
              <span className="upload-copy">
                <span id="landing-upload-description" className="main-instruction">
                  Drop an image here or click to browse
                </span>
                <span id="landing-upload-file-types" className="file-types">
                  <span className="file-types-label">Supports</span>
                  {FORMATS.map(format => (
                    <span key={format} className="ui-chip">{format}</span>
                  ))}
                </span>
                <span
                  id="landing-upload-status"
                  className={`selected-file-status${selectedFileName ? ' is-set' : ''}`}
                  aria-live="polite"
                >
                  {selectedFileName ? `Selected file: ${selectedFileName}` : 'No file selected'}
                </span>
                <span id="landing-upload-jsdom-note" className="sr-only">
                  Native file-picker activation requires manual browser validation.
                </span>
              </span>
            </label>
          </div>
        </div>
      </div>
    </div>
  )
}
