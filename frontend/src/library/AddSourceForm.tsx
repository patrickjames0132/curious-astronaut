/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Add to the library: upload PDFs, several at once or dropped, or paste a
 * web page's URL. The Library modal's top half (v10.7.0; the Add dialog,
 * from the rail's Library ＋, in v10.0–v10.6, whose house-dialog look it
 * keeps: the drop zone, the field, the buttons). Each file or page is a row
 * in the modal with its progress, a ✕ to cancel it, and its error if it
 * fails (`library/work.ts`). Picking for an exploration, what it sends
 * joins the exploration as it lands (`into`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useRef, useState } from 'react'
import { useAppDispatch, useAppSelector } from '../store'
import { selectLibrary, selectLibraryEmbedding, selectLibraryLocked } from '../store/library'
import UnavailableNote from './UnavailableNote'
import { addFiles, addUrl } from './work'

/**
 * Render the Add form.
 *
 * @param props Component props.
 * @param props.into The exploration what's added joins, when picking for one.
 * @param props.onOpenSettings Open Settings at its Library section (a stale
 *        library is re-embedded there).
 * @returns The form.
 */
export default function AddSourceForm({
  into,
  onOpenSettings,
}: {
  into?: string
  onOpenSettings?: () => void
}) {
  const dispatch = useAppDispatch()
  const { available, unavailable, embedding } = useAppSelector(selectLibrary)
  const locked = useAppSelector(selectLibraryLocked)
  const working = useAppSelector(selectLibraryEmbedding)
  const [url, setUrl] = useState('')
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  /**
   * Send files on their way.
   *
   * @param files The files picked or dropped (non-PDFs are skipped).
   */
  const add = (files: File[]) => {
    if (locked || !files.length) return
    void dispatch(addFiles({ files, into }))
  }

  return (
    <div className="library-add" data-tour="library-add">
      {!available && (
        <div className="sources-warn" role="note">
          <UnavailableNote reason={unavailable} model={embedding?.current} />
        </div>
      )}
      {available && embedding?.stale && (
        <div className="sources-warn" role="note">
          Your library was embedded with <b>{embedding.model}</b>, but Settings now use{' '}
          <b>{embedding.current}</b>. Re-embed it in{' '}
          <button type="button" className="link-btn" onClick={onOpenSettings}>
            Settings → Library
          </button>{' '}
          before adding more.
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
          void dispatch(addUrl({ url, into }))
          setUrl('')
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
    </div>
  )
}
