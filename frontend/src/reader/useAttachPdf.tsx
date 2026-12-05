/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Attaching your own PDF to a paper (v9.27.0): for a paywalled paper the
 * Reader can't download, or to replace a poor copy. The PDF goes into the
 * library like any upload (chunked, embedded, searchable by Nova) and is
 * linked to the paper, and from then on the Reader's PDF view reads it.
 *
 * The flow: choose a file → its first pages are read here for the paper's
 * title (`attachCheck.ts`) → a mismatch asks first ("Attach anyway") →
 * upload with live embedding progress → the Reader is handed the source.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useRef, useState, type ReactNode } from 'react'

import { uploadSource, type AttachedPaper, type IngestProgress, type Source } from '../api'
import { checkPdf, type PdfCheck } from './attachCheck'

/** Where an attachment is: nothing, reading the file, asking, uploading, or failed. */
type Stage =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'confirm'; file: File; check: PdfCheck }
  | { kind: 'uploading'; progress: IngestProgress | null }
  | { kind: 'error'; message: string }

/** What the Reader places: the hidden file input, the way to open it, and the status line. */
export interface AttachPdf {
  /** Open the file chooser. */
  pick: () => void
  /** The hidden file input; render it once, anywhere. */
  input: ReactNode
  /** What the attachment is doing, as a line with its buttons; null when idle. */
  status: ReactNode
  /** Reading or uploading: the button waits. */
  busy: boolean
}

/**
 * The attach flow for one paper.
 *
 * @param paper The paper to attach to (its ref and title), or null when the
 *        Reader has no paper ref.
 * @param onAttached Called with the stored source once it's attached.
 * @returns The pieces the Reader places.
 */
export function useAttachPdf(
  paper: AttachedPaper | null,
  onAttached: (source: Source) => void,
): AttachPdf {
  const inputRef = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<Stage>({ kind: 'idle' })

  const upload = async (file: File) => {
    if (!paper) return
    setStage({ kind: 'uploading', progress: null })
    try {
      const source = await uploadSource(
        file,
        undefined,
        (progress) => setStage({ kind: 'uploading', progress }),
        paper,
      )
      setStage({ kind: 'idle' })
      onAttached(source)
    } catch (error) {
      setStage({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Couldn’t attach that PDF.',
      })
    }
  }

  const chosen = async (file: File) => {
    if (!paper) return
    setStage({ kind: 'checking' })
    const check = await checkPdf(file, paper.title)
    if (check && check.matches === false) setStage({ kind: 'confirm', file, check })
    else void upload(file)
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

  let status: ReactNode = null
  if (stage.kind === 'checking') {
    status = <span>Reading the PDF…</span>
  } else if (stage.kind === 'uploading') {
    const { progress } = stage
    status = (
      <span>
        {progress && progress.total > 0
          ? `Adding it to your library… ${Math.round((100 * progress.done) / progress.total)}%`
          : 'Adding it to your library…'}
      </span>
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
    pick: () => inputRef.current?.click(),
    input,
    status,
    busy: stage.kind === 'checking' || stage.kind === 'uploading',
  }
}
