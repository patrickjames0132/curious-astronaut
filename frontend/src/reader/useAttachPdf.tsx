/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Attaching your own PDF to a paper (v9.27.0): for a paywalled paper the
 * Reader can't download, or to replace a poor copy. From then on the
 * Reader's PDF view reads it.
 *
 * Since v9.30.0 the PDF is kept as the paper's attachment, not put in the
 * library: the PDFs the Reader downloads aren't embedded either (Patrick).
 * Adding it to the library, so Nova can search and cite it, is a choice
 * made afterwards, from the same line that replaces or removes it.
 *
 * The flow: choose a file → its first pages are read here for the paper's
 * title (`attachCheck.ts`) → a mismatch asks first ("Attach anyway") →
 * upload → the Reader is handed the attachment.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useRef, useState, type ReactNode } from 'react'

import {
  addAttachmentToLibrary,
  attachPdf,
  removeAttachment,
  type AttachedPaper,
  type Attachment,
  type IngestProgress,
} from '../api'
import { checkPdf, type PdfCheck } from './attachCheck'

/** Where an attachment is: nothing, reading the file, asking, uploading,
 *  the attachment's own line, adding it to the library, or failed. */
type Stage =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'confirm'; file: File; check: PdfCheck }
  | { kind: 'uploading' }
  | { kind: 'manage' }
  | { kind: 'adding'; progress: IngestProgress | null }
  | { kind: 'error'; message: string }

/** What the Reader places: the hidden file input, the ways to open it, and the status line. */
export interface AttachPdf {
  /** Open the file chooser. */
  pick: () => void
  /** Show the attachment's line: Replace, Add to library, Remove. */
  manage: () => void
  /** The hidden file input; render it once, anywhere. */
  input: ReactNode
  /** What the attachment is doing, as a line with its buttons; null when idle. */
  status: ReactNode
  /** Reading, uploading or adding: the button waits. */
  busy: boolean
}

/** What the attach flow reports back to the Reader. */
export interface AttachEvents {
  /** A PDF was attached (or one changed: added to the library). */
  onAttached: (attachment: Attachment) => void
  /** The attachment was removed: the paper's own PDF reads again. */
  onRemoved: () => void
}

/**
 * The attach flow for one paper.
 *
 * @param paper The paper to attach to (its ref and title), or null when the
 *        Reader has no paper ref.
 * @param attachment The paper's attachment, if any.
 * @param libraryAvailable The library can embed (the `sources` extra), so
 *        Add to library is offered.
 * @param events What to tell the Reader.
 * @returns The pieces the Reader places.
 */
export function useAttachPdf(
  paper: AttachedPaper | null,
  attachment: Attachment | null | undefined,
  libraryAvailable: boolean,
  events: AttachEvents,
): AttachPdf {
  const inputRef = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<Stage>({ kind: 'idle' })

  // Another paper starts afresh.
  const [shownRef, setShownRef] = useState(paper?.ref)
  if (shownRef !== paper?.ref) {
    setShownRef(paper?.ref)
    setStage({ kind: 'idle' })
  }

  const failed = (error: unknown, fallback: string) =>
    setStage({ kind: 'error', message: error instanceof Error ? error.message : fallback })

  const upload = async (file: File) => {
    if (!paper) return
    setStage({ kind: 'uploading' })
    try {
      const attached = await attachPdf(file, paper)
      setStage({ kind: 'idle' })
      events.onAttached(attached)
    } catch (error) {
      failed(error, 'Couldn’t attach that PDF.')
    }
  }

  const chosen = async (file: File) => {
    if (!paper) return
    setStage({ kind: 'checking' })
    const check = await checkPdf(file, paper.title)
    if (check && check.matches === false) setStage({ kind: 'confirm', file, check })
    else void upload(file)
  }

  const addToLibrary = async () => {
    if (!paper) return
    setStage({ kind: 'adding', progress: null })
    try {
      const added = await addAttachmentToLibrary(paper.ref, (progress) =>
        setStage({ kind: 'adding', progress }),
      )
      setStage({ kind: 'manage' })
      events.onAttached(added)
    } catch (error) {
      failed(error, 'Couldn’t add it to your library.')
    }
  }

  const remove = async () => {
    if (!paper) return
    if (await removeAttachment(paper.ref)) {
      setStage({ kind: 'idle' })
      events.onRemoved()
    } else {
      setStage({ kind: 'error', message: 'Couldn’t remove your PDF.' })
    }
  }

  const input = (
    <input
      ref={inputRef}
      type="file"
      accept="application/pdf,.pdf"
      hidden
      onChange={(event) => {
        const file = event.target.files?.[0]
        event.target.value = '' // the same file can be chosen again
        if (file) void chosen(file)
      }}
    />
  )
  const pick = () => inputRef.current?.click()

  let status: ReactNode = null
  if (stage.kind === 'checking') {
    status = <span>Reading the PDF…</span>
  } else if (stage.kind === 'uploading') {
    status = <span>Attaching it…</span>
  } else if (stage.kind === 'adding') {
    const { progress } = stage
    status = (
      <span>
        {progress && progress.total > 0
          ? `Adding it to your library… ${Math.round((100 * progress.done) / progress.total)}%`
          : 'Adding it to your library…'}
      </span>
    )
  } else if (stage.kind === 'manage' && attachment) {
    status = (
      <>
        <span>
          Reading your PDF, “{attachment.filename}”
          {attachment.in_library ? ', also in your library' : ''}.
        </span>
        <span className="reader-attach-actions">
          {!attachment.in_library && libraryAvailable && (
            <button
              type="button"
              className="reader-attach-go"
              onClick={() => void addToLibrary()}
              title="Add it to your library, so Nova can search it and cite it in any chat"
            >
              Add to library
            </button>
          )}
          <button type="button" onClick={pick} title="Upload another PDF to read instead">
            Replace
          </button>
          <button
            type="button"
            onClick={() => void remove()}
            title={
              attachment.in_library
                ? 'Go back to the paper’s own PDF. Your library keeps its copy'
                : 'Go back to the paper’s own PDF'
            }
          >
            Remove
          </button>
          <button type="button" onClick={() => setStage({ kind: 'idle' })}>
            Close
          </button>
        </span>
      </>
    )
  } else if (stage.kind === 'confirm') {
    const { file, check } = stage
    status = (
      <>
        <span>
          This doesn’t look like the paper: its title isn’t near the start.
          {check.opening ? ` It begins “${check.opening}”` : ''} ({check.pages} pages).
        </span>
        <span className="reader-attach-actions">
          <button type="button" className="reader-attach-go" onClick={() => void upload(file)}>
            Attach anyway
          </button>
          <button type="button" onClick={() => setStage({ kind: 'idle' })}>
            Cancel
          </button>
        </span>
      </>
    )
  } else if (stage.kind === 'error') {
    status = (
      <>
        <span>{stage.message}</span>
        <span className="reader-attach-actions">
          <button type="button" onClick={() => setStage({ kind: 'idle' })}>
            OK
          </button>
        </span>
      </>
    )
  }

  return {
    pick,
    manage: () => setStage(stage.kind === 'manage' ? { kind: 'idle' } : { kind: 'manage' }),
    input,
    status,
    busy: stage.kind === 'checking' || stage.kind === 'uploading' || stage.kind === 'adding',
  }
}
