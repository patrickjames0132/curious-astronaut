/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Add to the library (v10.0.0): upload PDFs, several at once or dropped,
 * or paste a web page's URL. The Library modal's top half, opened by the
 * ＋ on the rail's Library heading. It closes as soon as something is on its
 * way: each file or page is a row in the rail with its progress, a ✕ to
 * cancel it, and its error if it fails (`library/work.ts`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useRef, useState } from 'react'
import { useAppDispatch, useAppSelector } from '../store'
import { selectLibrary, selectLibraryEmbedding, selectLibraryLocked } from '../store/library'
import LibraryDialog from './LibraryDialog'
import UnavailableNote from './UnavailableNote'
import { addFiles, addUrl } from './work'

/**
 * Render the Add dialog.
 *
 * @param props Component props.
 * @param props.open Whether it's open.
 * @param props.onClose Close it.
 * @returns The dialog.
 */
export default function AddSourceDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dispatch = useAppDispatch()
  const { available, unavailable, embedding } = useAppSelector(selectLibrary)
  const locked = useAppSelector(selectLibraryLocked)
  const working = useAppSelector(selectLibraryEmbedding)
  const [url, setUrl] = useState('')
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  /**
   * Send files on their way, and close.
   *
   * @param files The files picked or dropped (non-PDFs are skipped).
   */
  const add = (files: File[]) => {
    if (locked || !files.length) return
    void dispatch(addFiles(files))
    onClose()
  }

  return (
    <LibraryDialog
      open={open}
      title="Add to your library"
      subtitle="A book or paper as a PDF, or a web page"
      icon="📚"
      label="Add to your library"
      tour="library-add"
      onClose={onClose}
    >
      <p className="sources-blurb">
        Upload a book/PDF or paste a link. It's chunked and embedded <b>locally</b> (nothing leaves
        your machine), so Nova can search it and cite it by page. It shows in the rail under Library
        as it arrives.
      </p>
      {!available && (
        <div className="sources-warn" role="note">
          <UnavailableNote reason={unavailable} model={embedding?.current} />
        </div>
      )}
      {available && embedding?.stale && (
        <div className="sources-warn" role="note">
          Your library was embedded with <b>{embedding.model}</b>, but Settings now use{' '}
          <b>{embedding.current}</b>. Re-embed it in Settings → Library before adding more.
        </div>
      )}
      {available && !embedding?.stale && working && (
        <div className="sources-warn" role="note">
          Your library is busy embedding. Add more once it's done.
        </div>
      )}
      {/* A drop zone with its button (Patrick: the controls looked
          unfinished), then the web page's line under a rule. */}
      <div
        className={`drop-zone${dragging ? ' dragging' : ''}${locked ? ' is-locked' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          if (!locked) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          add(Array.from(event.dataTransfer.files))
        }}
      >
        <svg className="drop-zone-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 16V4m0 0-4.5 4.5M12 4l4.5 4.5" />
          <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
        </svg>
        <div className="drop-zone-text">
          <b>Drop PDFs here</b>
          <span>several at once, if you like</span>
        </div>
        <button
          type="button"
          className="btn-primary"
          disabled={locked}
          onClick={() => fileRef.current?.click()}
        >
          Choose PDFs
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          onChange={(event) => {
            const files = event.target.files ? Array.from(event.target.files) : []
            event.target.value = '' // allow re-picking the same file(s)
            add(files)
          }}
        />
      </div>
      <div className="library-or" aria-hidden="true">
        or a web page
      </div>
      <form
        className="library-url"
        onSubmit={(event) => {
          event.preventDefault()
          if (locked || !url.trim()) return
          void dispatch(addUrl(url))
          setUrl('')
          onClose()
        }}
      >
        <input
          className="field"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://…"
          aria-label="Source URL"
          disabled={locked}
        />
        <button className="btn-secondary" type="submit" disabled={locked || !url.trim()}>
          Add
        </button>
      </form>
    </LibraryDialog>
  )
}
