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

import { request } from './fetch'
import { readSSE } from './sse'

/** Where passage boundaries fall — see the backend's `services/sources/chunking.py`. */
export type ChunkingStrategy = 'fixed' | 'sentence' | 'paragraph' | 'section'

/** What a chunk's size and overlap are counted in. */
export type ChunkingUnit = 'characters' | 'tokens'

/** How a source is cut into passages (the config's `sources.chunking` block). */
export interface ChunkSpec {
  strategy: ChunkingStrategy
  unit: ChunkingUnit
  size: number
  overlap: number
}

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
  /** The paper this PDF was attached to for its Reader, else null. Only
   *  v9.27.0 attached PDFs through the library; since v9.30.0 an attachment
   *  isn't a library source (`./attachments`). */
  paper: AttachedPaper | null
  /** The spec it was cut with — null for a source from before chunking strategies. */
  chunking: ChunkSpec | null
}

/** A paper a PDF is attached to: its ref (arXiv id or provider id) and title. */
export interface AttachedPaper {
  ref: string
  title: string
}

/** Why the library can't take sources: the `sources` extra isn't installed,
 *  semantic search is off in Settings, the embedding model didn't load, or
 *  sqlite-vec didn't. */
export type LibraryUnavailable = 'extra' | 'disabled' | 'model' | 'vec'

/** The `/api/sources` list response. */
export interface SourcesResponse {
  /** Local embeddings + sqlite-vec loaded — false disables the whole feature. */
  available: boolean
  /** Why not (v9.48.0), so the Library can say what to do; null when
   *  available, absent from an older server. */
  unavailable?: LibraryUnavailable | null
  sources: Source[]
  /** The spec new uploads are cut with (Settings › Library › Chunking). */
  default_chunking: ChunkSpec | null
  /** How many tokens of a passage the embedding model reads (254 for MiniLM):
   *  the cap on a size measured in tokens. Null when the model isn't loaded. */
  max_tokens: number | null
  /** Which model filled the library, and whether it needs re-embedding — null
   *  when that couldn't be checked. */
  embedding: EmbeddingStatus | null
  /** Whole-book figure scans in progress (v9.64.0), by source id: pages done
   *  of total. Absent from an older server. */
  figure_scans?: Record<string, FigureScan>
}

/** A whole-book figure scan's progress, in pages. */
export interface FigureScan {
  done: number
  total: number
}

/** The library's embedding: which model made its vectors, against the configured one. */
export interface EmbeddingStatus {
  /** The model that filled the vector table — null before the first ingest. */
  model: string | null
  /** Its vector size, read from the model — null before the first ingest. */
  dim: number | null
  /** The model in Settings, which new vectors are made with. */
  current: string
  /** The vectors came from another model: search there is by keywords only,
   *  and nothing new is added, until the library is re-embedded. */
  stale: boolean
  /** How many passages the library holds — what a re-embed would embed. */
  passages: number
}

/**
 * List the user's uploaded sources.
 *
 * Never throws — failures degrade to an unavailable, empty library so
 * the library panel can render a disabled state.
 *
 * @returns The source list, or the disabled shape on any failure.
 */
export async function listSources(): Promise<SourcesResponse> {
  try {
    const res = await request('/api/sources')
    if (!res.ok)
      return {
        available: false,
        sources: [],
        default_chunking: null,
        max_tokens: null,
        embedding: null,
      }
    return (await res.json()) as SourcesResponse
  } catch {
    return {
      available: false,
      sources: [],
      default_chunking: null,
      max_tokens: null,
      embedding: null,
    }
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
 * Shared by {@link uploadSource}, {@link ingestUrl}, {@link rechunkSource} and
 * (v9.30.0) adding an attached PDF to the library, whose `done` carries the
 * attachment.
 *
 * @param res        The ingestion endpoint's SSE response.
 * @param onProgress Called per embedding batch with `{done, total}` chunks.
 * @returns The stream's `done` record once it completes.
 */
export async function ingestResult<Done = Source>(
  res: Response,
  onProgress?: (progress: IngestProgress) => void,
): Promise<Done> {
  let source: Done | null = null
  let message: string | null = null
  await readSSE(res, (event, data) => {
    if (event === 'progress') onProgress?.(data as IngestProgress)
    else if (event === 'done') source = data as Done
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
 * @param ingestId   An id to cancel it by ({@link cancelIngest}), if wanted.
 * @returns The stored source record.
 * @throws With the server's error message when ingestion fails — or, once
 *   cancelled, with "Cancelled — nothing was added."
 */
export async function uploadSource(
  file: File,
  title?: string,
  onProgress?: (progress: IngestProgress) => void,
  ingestId?: string,
): Promise<Source> {
  const form = new FormData()
  form.append('file', file)
  if (title) form.append('title', title)
  if (ingestId) form.append('ingest_id', ingestId)
  return ingestResult(await request('/api/sources', { method: 'POST', body: form }), onProgress)
}

/**
 * Ingest a web page (or a PDF link) by URL into the library.
 *
 * @param url        The page or PDF URL.
 * @param title      Optional display title (defaults to the page title server-side).
 * @param onProgress Called per embedding batch with `{done, total}` chunks.
 * @param ingestId   An id to cancel it by ({@link cancelIngest}), if wanted.
 * @returns The stored source record.
 * @throws With the server's error message when ingestion fails.
 */
export async function ingestUrl(
  url: string,
  title?: string,
  onProgress?: (progress: IngestProgress) => void,
  ingestId?: string,
): Promise<Source> {
  return ingestResult(
    await request('/api/sources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, title, ingest_id: ingestId }),
    }),
    onProgress,
  )
}

/**
 * A fresh id to send an ingest with, so it can be cancelled. Not
 * `crypto.randomUUID`, which a page served over plain http on another
 * machine doesn't have.
 *
 * @returns An id of letters and digits, as the server accepts.
 */
export function newIngestId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
}

/**
 * Stop an ingest sent with this id before its next embedding batch (v9.66.0).
 * Nothing is written until every passage is embedded, so a stopped ingest
 * adds nothing, and its own stream then ends in an error saying so. A cancel
 * that comes too late leaves the stream to end in `done` as usual — the
 * stream, not this call, is the word on what happened.
 *
 * Never throws — a failed request just lets the ingest finish.
 *
 * @param ingestId The id the ingest was sent with.
 */
export async function cancelIngest(ingestId: string): Promise<void> {
  try {
    await request(`/api/sources/ingest/${encodeURIComponent(ingestId)}/cancel`, { method: 'POST' })
  } catch {
    // The ingest finishes instead.
  }
}

/**
 * Cut an existing source into passages again, another way. The server
 * re-extracts it (the stored PDF, or the URL fetched again), re-embeds it,
 * and swaps the passages in place — so it streams progress like an upload.
 *
 * @param id         The source's id.
 * @param spec       How to cut it now.
 * @param onProgress Called per embedding batch with `{done, total}` chunks.
 * @returns The updated source record.
 * @throws With the server's error message when re-chunking fails.
 */
export async function rechunkSource(
  id: string,
  spec: ChunkSpec,
  onProgress?: (progress: IngestProgress) => void,
): Promise<Source> {
  const res = await request(`/api/sources/${encodeURIComponent(id)}/rechunk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(spec),
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `Re-chunk failed (${res.status})`)
  }
  return ingestResult(res, onProgress)
}

/**
 * Re-embed every passage in the library with the configured model, after the
 * model changed. The passages stay as they are; only their vectors are remade.
 *
 * @param onProgress Called per embedding batch with `{done, total}` passages.
 * @returns The library's new embedding status.
 * @throws {Error} The server's message when re-embedding fails.
 */
export async function reembedLibrary(
  onProgress?: (progress: IngestProgress) => void,
): Promise<EmbeddingStatus> {
  const res = await request('/api/sources/reembed', { method: 'POST' })
  if (!res.ok) throw new Error(`Re-embed failed (${res.status})`)
  return ingestResult<EmbeddingStatus>(res, onProgress)
}

/**
 * Stop a running re-embed before its next batch. The library is left as it
 * was (every vector is made before anything is written); the re-embed's own
 * stream then ends in an error, which the caller expects.
 *
 * Never throws — a failed request just lets the re-embed finish.
 */
export async function cancelReembed(): Promise<void> {
  try {
    await request('/api/sources/reembed/cancel', { method: 'POST' })
  } catch {
    // The re-embed finishes instead.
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
    const res = await request(`/api/sources/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!res.ok) return false
    return ((await res.json()) as { deleted: boolean }).deleted
  } catch {
    return false
  }
}
