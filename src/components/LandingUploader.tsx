import React, { useState } from 'react'
import './LandingUploader.css'

interface Props {
  dragActive: boolean
  onDragOver: (e: React.DragEvent<HTMLDivElement>) => void
  onDragLeave: (e: React.DragEvent<HTMLDivElement>) => void
  onDrop: (e: React.DragEvent<HTMLDivElement>) => void
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void
}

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
      className="landing-uploader"
      onDragOver={onDragOver}
      onDragEnter={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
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
        <div className="upload-icon">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/>
            <line x1="12" y1="3" x2="12" y2="15"/>
          </svg>
        </div>
        <div className="landing-content">
          <h1 className="app-title">
            <span className="title-find">Find</span>
            <span className="title-it">It</span>
          </h1>
          <p className="app-subtitle">Visual Image Search Engine</p>
          <div className="upload-instructions">
            <p id="landing-upload-description" className="main-instruction">
              Drop an image here or click to browse
            </p>
            <p id="landing-upload-file-types" className="file-types">Supports: JPG, PNG, GIF, WebP</p>
            <p id="landing-upload-status" className="selected-file-status" aria-live="polite">
              {selectedFileName ? `Selected file: ${selectedFileName}` : 'No file selected'}
            </p>
            <p id="landing-upload-jsdom-note" className="sr-only">
              Native file-picker activation requires manual browser validation.
            </p>
          </div>
        </div>
      </label>
    </div>
  )
}
