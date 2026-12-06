/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Bring-your-own sources: the user's local semantic library.
 *
 * Sources are PDFs or web pages ingested server-side (chunked + embedded into
 * a sqlite-vec index) that the teacher can semantically search. Ingestion
 * streams SSE progress frames — embedding is where the time goes.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { Provider } from './graph'
import { readSSE } from './sse'

/** One ingested source in the library. */
export interface Source {
  id: string
  title: string
  kind: 'pdf' | 'url'
  /** Where it came from: the original filename or URL. */
  origin: string | null
  /** Page count (PDFs only). */
  pages: number | null
  /** How many chunks it was split into for the vector index. */
  n_chunks: number
  created_at: string
  /** The paper this PDF was attached to for its Reader (v9.27.0), else null. */
  paper: AttachedPaper | null
}

/** A paper a library PDF is attached to: its ref (arXiv id or provider id),
 *  title, and (v9.28.0) whose id the ref is, so the library can open it. */
export interface AttachedPaper {
  ref: string
  title: string
  /** Null for one attached before v9.28.0. */
  provider?: Provider | null
}

/** The `/api/sources` list response. */
export interface SourcesResponse {
  /** Local embeddings + sqlite-vec loaded — false disables the whole feature. */
  available: boolean
  sources: Source[]
}

/**
 * List the user's uploaded sources.
 *
 * Never throws — failures degrade to `{ available: false, sources: [] }` so
 * the library panel can render a disabled state.
 *
 * @returns The source list, or the disabled shape on any failure.
 */
export async function listSources(): Promise<SourcesResponse> {
  try {
    const res = await fetch('/api/sources')
    if (!res.ok) return { available: false, sources: [] }
    return (await res.json()) as SourcesResponse
  } catch {
    return { available: false, sources: [] }
  }
}

/** Embedding progress for an in-flight ingestion: chunks done / total. */
export interface IngestProgress {
  done: number
  total: number
}

/**
 * Consume an ingestion's SSE stream: `progress` frames feed the callback,
 * `done` resolves with the stored record, `error` rejects with the server's
 * message (a SourceError's text verbatim — written for users).
 * Shared by {@link uploadSource} and {@link ingestUrl}.
 *
 * @param res        The ingestion endpoint's SSE response.
 * @param onProgress Called per embedding batch with `{done, total}` chunks.
 * @returns The stored source record once the stream completes.
 */
async function ingestResult(
  res: Response,
  onProgress?: (progress: IngestProgress) => void,
): Promise<Source> {
  let source: Source | null = null
  let message: string | null = null
  await readSSE(res, (event, data) => {
    if (event === 'progress') onProgress?.(data as IngestProgress)
    else if (event === 'done') source = data as Source
    else if (event === 'error') message = (data as { message: string }).message
  })
  if (message) throw new Error(message)
  if (!source) throw new Error('Ingest failed (stream ended early)')
  return source
}

/**
 * Upload a PDF into the library. A big book takes a while as it chunks +
 * embeds — the server streams embedding progress so callers can render a
 * real bar, not just a spinner.
 *
 * @param file       The PDF file.
 * @param title      Optional display title (defaults to the filename server-side).
 * @param onProgress Called per embedding batch with `{done, total}` chunks.
 * @param paper      The paper to attach it to, for its Reader (v9.27.0): it
 *                   replaces any PDF attached to that paper before.
 * @returns The stored source record.
 * @throws With the server's error message when ingestion fails.
 */
export async function uploadSource(
  file: File,
  title?: string,
  onProgress?: (progress: IngestProgress) => void,
  paper?: AttachedPaper,
): Promise<Source> {
  const form = new FormData()
  form.append('file', file)
  if (title) form.append('title', title)
  if (paper) {
    form.append('paper_ref', paper.ref)
    form.append('paper_title', paper.title)
    if (paper.provider) form.append('paper_provider', paper.provider)
  }
  return ingestResult(await fetch('/api/sources', { method: 'POST', body: form }), onProgress)
}

/**
 * Ingest a web page (or a PDF link) by URL into the library.
 *
 * @param url        The page or PDF URL.
 * @param title      Optional display title (defaults to the page title server-side).
 * @param onProgress Called per embedding batch with `{done, total}` chunks.
 * @returns The stored source record.
 * @throws With the server's error message when ingestion fails.
 */
export async function ingestUrl(
  url: string,
  title?: string,
  onProgress?: (progress: IngestProgress) => void,
): Promise<Source> {
  return ingestResult(
    await fetch('/api/sources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, title }),
    }),
    onProgress,
  )
}

/**
 * The PDF attached to a paper for its Reader (v9.27.0), if any.
 *
 * @param ref    The paper's arXiv id, or its provider id.
 * @param signal Aborts the request when the paper changes.
 * @returns The source, or null when none is attached or the request fails.
 */
export async function fetchAttached(ref: string, signal?: AbortSignal): Promise<Source | null> {
  try {
    const res = await fetch(`/api/sources/attached?paper=${encodeURIComponent(ref)}`, { signal })
    if (!res.ok) return null
    return ((await res.json()) as { source: Source | null }).source
  } catch {
    return null
  }
}

/**
 * Remove a source and its chunks/vectors from the library.
 *
 * Never throws — returns false on any failure.
 *
 * @param id The source's id.
 * @returns True when the source existed and is now gone.
 */
export async function deleteSource(id: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/sources/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!res.ok) return false
    return ((await res.json()) as { deleted: boolean }).deleted
  } catch {
    return false
  }
}
