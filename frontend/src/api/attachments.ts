/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A PDF attached to a paper for its Reader (v9.30.0): the paper's copy, for
 * one paywalled or poorly rendered. It isn't a library source, so nothing
 * is embedded until the reader adds it to the library themselves.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { request } from './fetch'
import { ingestResult, type AttachedPaper, type IngestProgress } from './sources'

/** A paper's attached PDF. */
export interface Attachment {
  /** New with each upload; it goes in the PDF's URL, so a replaced PDF is
   *  never served from the browser's cache. */
  id: string
  /** The upload's own filename. */
  filename: string
  /** Page count, when the server can read PDFs. */
  pages: number | null
  paper: AttachedPaper
  /** Also in the library, searchable and citable by Nova. */
  in_library: boolean
  /** Attached under v9.27.0, as a library source: in the library already,
   *  and removing it only unlinks it from the paper. */
  legacy: boolean
}

/**
 * A paper's attached PDF, if any.
 *
 * @param ref    The paper's arXiv id, or its provider id.
 * @param signal Aborts the request when the paper changes.
 * @returns The attachment, or null when none is attached or the request fails.
 */
export async function fetchAttachment(
  ref: string,
  signal?: AbortSignal,
): Promise<Attachment | null> {
  try {
    const res = await request(`/api/attachments?paper=${encodeURIComponent(ref)}`, { signal })
    if (!res.ok) return null
    return ((await res.json()) as { attachment: Attachment | null }).attachment
  } catch {
    return null
  }
}

/**
 * Attach a PDF to a paper, replacing any it had.
 *
 * @param file  The PDF.
 * @param paper The paper: its ref and title.
 * @returns The attachment.
 * @throws With the server's message (e.g. the file isn't a PDF).
 */
export async function attachPdf(file: File, paper: AttachedPaper): Promise<Attachment> {
  const form = new FormData()
  form.append('file', file)
  form.append('paper_ref', paper.ref)
  form.append('paper_title', paper.title)
  const res = await request('/api/attachments', { method: 'POST', body: form })
  const body = (await res.json().catch(() => ({}))) as { attachment?: Attachment; error?: string }
  if (!res.ok || !body.attachment) throw new Error(body.error ?? 'Couldn’t attach that PDF.')
  return body.attachment
}

/**
 * Remove a paper's attachment; the Reader goes back to the paper's own PDF.
 * A library copy of it stays in the library.
 *
 * @param ref The paper's arXiv id, or its provider id.
 * @returns True when there was one to remove.
 */
export async function removeAttachment(ref: string): Promise<boolean> {
  try {
    const res = await request(`/api/attachments?paper=${encodeURIComponent(ref)}`, {
      method: 'DELETE',
    })
    if (!res.ok) return false
    return ((await res.json()) as { removed: boolean }).removed
  } catch {
    return false
  }
}

/**
 * Add a paper's attachment to the library, with live embedding progress.
 *
 * @param ref        The paper's arXiv id, or its provider id.
 * @param onProgress Called per embedding batch with `{done, total}` chunks.
 * @returns The attachment, now in the library.
 * @throws With the server's message when ingestion fails.
 */
export async function addAttachmentToLibrary(
  ref: string,
  onProgress?: (progress: IngestProgress) => void,
): Promise<Attachment> {
  const res = await request(`/api/attachments/library?paper=${encodeURIComponent(ref)}`, {
    method: 'POST',
  })
  if (!res.ok) throw new Error('This paper has no attached PDF.')
  return ingestResult<Attachment>(res, onProgress)
}
