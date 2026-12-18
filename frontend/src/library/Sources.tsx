/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Library modal: manage the user's local semantic library — upload PDFs /
 * books (several at once, embedded in parallel) or paste a URL, list what's
 * loaded, re-chunk a source another way, remove sources. The library is global and persistent; the AI teacher
 * searches it during Q&A (Phase 3d). The list itself lives in the library
 * slice — every mutation here re-loads it THROUGH the store, so the teacher
 * panel's source-scope picker updates the moment an upload lands (it used to
 * need a page reload).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  cancelIngest,
  deleteSource,
  ingestUrl,
  newIngestId,
  cancelReembed,
  rechunkSource,
  reembedLibrary,
  uploadSource,
  type ChunkSpec,
  type LibraryUnavailable,
  type Source,
} from '../api'
import { useAppDispatch, useAppSelector } from '../store'
import { loadLibrary, selectLibrary } from '../store/library'
import { requestSourceSpaceOpen } from './viewerRequest'
import { markBusy } from '../tools/busy'
import { usePresence } from '../ui/usePresence'
import { describeSpec } from './chunking'
import RechunkForm from './RechunkForm'
import './sources.css'

/** The busy registry's key while the library embeds (the rail's Library item reads it). */
export const LIBRARY_EMBEDDING_BUSY = 'library:embedding'

/** One file in an in-flight upload batch, tracked for per-file progress.
 * `pct` is embedding progress 0–1 (undefined until the first progress frame —
 * extraction/chunking happens before the bar starts moving). A cancelled file
 * leaves the list; one that finished before the cancel could stop it stays,
 * saying so, like a failure does. */
type Upload = {
  name: string
  status: 'ingesting' | 'done' | 'error'
  error?: string
  pct?: number
  /** The id it's sent with, to cancel it by (v9.66.0). */
  id: string
  /** Cancel was clicked; it goes once its stream says it stopped. */
  cancelling?: boolean
  /** Said under a row that stays: a cancel that came too late. */
  note?: string
}

/**
 * Run `worker` over `items` with at most `limit` in flight at once.
 *
 * @param items  The work items.
 * @param limit  The concurrency cap.
 * @param worker Processes one item (called with the item and its index).
 */
async function runPool<Item>(
  items: Item[],
  limit: number,
  worker: (item: Item, index: number) => Promise<void>,
): Promise<void> {
  let next = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      await worker(items[index], index)
    }
  })
  await Promise.all(runners)
}

/**
 * Render the Library modal: upload/paste, per-file progress, the source list.
 *
 * A centred dialog over the workspace, the same shell Settings uses. It was
 * a right-hand drawer to v7.8.0 and a main-pane view that hid the workspace
 * from then to v7.32.0; the modal keeps the view's one virtue — the graph and
 * the conversation stay mounted and untouched behind it — while the rail's
 * two management entries, Library and Settings, now open the same kind of
 * thing.
 *
 * @param props Component props.
 * @param props.open Whether the modal is open.
 * @param props.onClose Close it.
 * @param props.onRemoving Called before a source is removed, to drop its
 *        space (v9.31.0).
 * @returns The modal, or null while closed.
 */
export default function Sources({
  open,
  onClose,
  onRemoving,
}: {
  open: boolean
  onClose: () => void
  onRemoving?: (sourceId: string) => Promise<void>
}) {
  const dispatch = useAppDispatch()
  const {
    available,
    unavailable,
    sources: items,
    loading,
    defaultChunking,
    maxTokens,
    embedding,
    figureScans,
  } = useAppSelector(selectLibrary)
  const [busy, setBusy] = useState<string | null>(null) // label of the in-flight URL ingest
  const [busyPct, setBusyPct] = useState<number | null>(null) // its embedding progress (0-1)
  // Per-file progress for a multi-file upload batch (parallel, capped).
  const [uploads, setUploads] = useState<Upload[]>([])
  const [dragging, setDragging] = useState(false)
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)
  // The source whose re-chunk form is open, the one being re-chunked (with
  // its embedding progress), and a failed re-chunk's message, under its row.
  const [editing, setEditing] = useState<string | null>(null)
  const [rechunking, setRechunking] = useState<{ id: string; pct?: number } | null>(null)
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null)
  // A library re-embed after the model changed: its progress (0-1; null
  // before the first frame, undefined when not running) and a failure.
  const [reembedding, setReembedding] = useState<number | null | undefined>(undefined)
  const [reembedError, setReembedError] = useState<string | null>(null)
  // Cancel was clicked: the stream's closing error is expected, not a failure.
  const cancelledRef = useRef(false)
  // Uploads (by id) and the URL ingest whose Cancel was clicked (v9.66.0).
  const cancelledUploads = useRef(new Set<string>())
  const busyId = useRef<string | null>(null)
  const [busyCancelling, setBusyCancelling] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const uploading = uploads.some((upload) => upload.status === 'ingesting')
  // A source is on its way: a file still reading or embedding, one added
  // but not yet in the reloaded list, or a web page being ingested. The
  // empty list's "No sources yet." would contradict the rows above it
  // (Patrick, 2026-12-15). A failed file isn't on its way, so failures
  // alone still let it show.
  const arriving =
    !!busy || uploads.some((upload) => upload.status !== 'error' && !upload.cancelling)
  // A stale library takes nothing new until it's re-embedded: its vectors and
  // the new passages' would come from two models (the backend refuses too).
  const stale = !!embedding?.stale
  const locked =
    !!busy || uploading || !!rechunking || reembedding !== undefined || stale || !available

  // Embedding, in any of its four ways: told to the busy registry, so the
  // rail's Library item shows it with the modal closed (Patrick, 2026-12-17).
  // The modal stays mounted when closed, so this state outlives it.
  const embeddingNow = !!busy || uploading || !!rechunking || reembedding !== undefined
  useEffect(() => (embeddingNow ? markBusy(LIBRARY_EMBEDDING_BUSY) : undefined), [embeddingNow])

  const refresh = useCallback(async () => {
    await dispatch(loadLibrary())
  }, [dispatch])

  /**
   * Open a source (v9.31.0): a PDF in the library's viewer, a web page in a
   * new tab.
   *
   * @param source The source.
   */
  const openSource = (source: Source) => {
    if (source.kind === 'url') {
      if (source.origin) window.open(source.origin, '_blank', 'noreferrer')
      return
    }
    onClose()
    requestSourceSpaceOpen(source.id)
  }

  useEffect(() => {
    if (open) refresh()
  }, [open, refresh])

  // A whole-book figure scan (Settings → Library → Figures, v9.64.0) runs on
  // the server after an upload; while one does and the drawer is open, the
  // list is reloaded every few seconds so its row's page count moves.
  const scanning = Object.keys(figureScans).length > 0
  useEffect(() => {
    if (!open || !scanning) return
    const timer = window.setInterval(() => dispatch(loadLibrary()), 3000)
    return () => window.clearInterval(timer)
  }, [open, scanning, dispatch])

  // Ingest a batch of PDFs in parallel (capped), tracking each file's progress.
  // Succeeded rows drop out once they land in the list below; failures linger so
  // the user sees which file broke and why.
  const onFiles = useCallback(
    async (files: File[]) => {
      const pdfs = files.filter(
        (file) => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'),
      )
      if (!pdfs.length || uploading) return
      setError(null)
      const ids = pdfs.map(() => newIngestId())
      cancelledUploads.current = new Set()
      setUploads(
        pdfs.map((file, index) => ({ name: file.name, status: 'ingesting', id: ids[index] })),
      )
      const update = (id: string, change: Partial<Upload>) =>
        setUploads((prev) =>
          prev.map((upload) => (upload.id === id ? { ...upload, ...change } : upload)),
        )
      const drop = (id: string) => setUploads((prev) => prev.filter((upload) => upload.id !== id))
      await runPool(pdfs, 3, async (file, index) => {
        const id = ids[index]
        // Cancelled while it waited its turn: it never goes up.
        if (cancelledUploads.current.has(id)) return drop(id)
        try {
          await uploadSource(
            file,
            undefined,
            (progress) => update(id, { pct: progress.total ? progress.done / progress.total : 0 }),
            id,
          )
          // A cancel that came too late: it's in, and the row says so.
          update(
            id,
            cancelledUploads.current.has(id)
              ? {
                  status: 'done',
                  cancelling: false,
                  note: 'It finished before it could stop, so it was added. Remove it below if you don’t want it.',
                }
              : { status: 'done' },
          )
        } catch (err) {
          if (cancelledUploads.current.has(id)) return drop(id)
          update(id, { status: 'error', error: err instanceof Error ? err.message : String(err) })
        }
      })
      await refresh()
      setUploads((prev) => prev.filter((upload) => upload.status === 'error' || upload.note))
    },
    [refresh, uploading],
  )

  // Stop one file of the batch (v9.66.0): one waiting its turn never goes up;
  // one on its way stops before its next batch of passages, leaving nothing.
  const onCancelUpload = useCallback((id: string) => {
    cancelledUploads.current.add(id)
    setUploads((prev) =>
      prev.map((upload) => (upload.id === id ? { ...upload, cancelling: true } : upload)),
    )
    void cancelIngest(id)
  }, [])

  const onPick = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = event.target.files ? Array.from(event.target.files) : []
      if (fileRef.current) fileRef.current.value = '' // allow re-picking the same file(s)
      onFiles(files)
    },
    [onFiles],
  )

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault()
      setDragging(false)
      if (locked) return
      onFiles(Array.from(event.dataTransfer.files))
    },
    [locked, onFiles],
  )

  const onAddUrl = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault()
      const trimmedUrl = url.trim()
      if (!trimmedUrl || locked) return
      setError(null)
      setBusy(trimmedUrl)
      setBusyPct(null)
      const id = newIngestId()
      busyId.current = id
      setBusyCancelling(false)
      try {
        await ingestUrl(
          trimmedUrl,
          undefined,
          (progress) => setBusyPct(progress.total ? progress.done / progress.total : 0),
          id,
        )
        setUrl('')
        // Cancel was clicked, but it came too late: say so.
        if (busyId.current === null) setError('It finished before it could stop, so it was added.')
        await refresh()
      } catch (err) {
        if (busyId.current !== null) setError(err instanceof Error ? err.message : String(err))
      } finally {
        busyId.current = null
        setBusy(null)
        setBusyPct(null)
        setBusyCancelling(false)
      }
    },
    [url, locked, refresh],
  )

  // Re-chunk one source in place; the form closes on success and stays open
  // (with the server's message under the row) on failure, to adjust and retry.
  const onRechunk = useCallback(
    async (id: string, spec: ChunkSpec) => {
      setRowError(null)
      setRechunking({ id })
      try {
        await rechunkSource(id, spec, (progress) =>
          setRechunking({ id, pct: progress.total ? progress.done / progress.total : 0 }),
        )
        setEditing(null)
        await refresh()
      } catch (err) {
        setRowError({ id, message: err instanceof Error ? err.message : String(err) })
      } finally {
        setRechunking(null)
      }
    },
    [refresh],
  )

  // Re-embed the whole library with the configured model.
  const onReembed = useCallback(async () => {
    setReembedError(null)
    setReembedding(null)
    cancelledRef.current = false
    try {
      await reembedLibrary((progress) =>
        setReembedding(progress.total ? progress.done / progress.total : 0),
      )
    } catch (err) {
      if (!cancelledRef.current) {
        setReembedError(err instanceof Error ? err.message : String(err))
      }
    } finally {
      setReembedding(undefined)
      await refresh()
    }
  }, [refresh])

  const onRemove = useCallback(
    async (id: string) => {
      // Its space first (v9.31.0): left if open, and its pending saves
      // settled, so none lands after the server deletes it with the source.
      await onRemoving?.(id).catch(() => {})
      await deleteSource(id)
      await refresh()
    },
    [onRemoving, refresh],
  )

  // Fades out rather than vanishing (ui/usePresence).
  const presence = usePresence(open)
  if (!presence.present) return null

  return (
    <div
      className={`library-backdrop${presence.closing ? ' closing' : ''}`}
      onClick={onClose}
      onAnimationEnd={presence.onAnimationEnd}
    >
      <section
        className="library-modal"
        data-tour="library-panel"
        role="dialog"
        aria-label="Your library"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="sources-head">
          <span>Your library</span>
          <button type="button" className="link-btn" onClick={onClose} aria-label="Close">
            {'\u2715'}
          </button>
        </header>

        <p className="sources-blurb">
          Upload a book/PDF or paste a link. It's chunked and embedded <b>locally</b> (nothing
          leaves your machine), so the teacher can search it during Q&amp;A. Open a PDF to read it
          here, with Nova beside it.
        </p>

        {!available && (
          <div className="sources-warn" role="note">
            <UnavailableNote reason={unavailable} model={embedding?.current} />
          </div>
        )}

        {available && embedding?.stale && (
          <div className="sources-warn reembed-warn">
            Your library was embedded with <b>{embedding.model}</b>, but Settings now use{' '}
            <b>{embedding.current}</b>. Until it's re-embedded, search here goes by keywords only,
            and nothing new can be added.
            <div className="reembed-row">
              <button
                type="button"
                className="src-btn"
                disabled={reembedding !== undefined || !!busy || uploading || !!rechunking}
                onClick={() => void onReembed()}
                title="Embed every passage again with the new model. The passages themselves stay as they are."
              >
                Re-embed {embedding.passages.toLocaleString()} passages
              </button>
              {reembedding !== undefined && (
                <span className="reembed-progress">
                  <span className="spin" />{' '}
                  {reembedding === null ? 'starting…' : `${Math.round(reembedding * 100)}%`}
                  <span className="upload-bar">
                    <span
                      className="upload-bar-fill"
                      style={{ width: `${Math.round((reembedding ?? 0) * 100)}%` }}
                    />
                  </span>
                  <button
                    type="button"
                    className="link-btn"
                    title="Stop re-embedding. Nothing is written until every passage is done, so your library stays as it was."
                    onClick={() => {
                      cancelledRef.current = true
                      void cancelReembed()
                    }}
                  >
                    Cancel
                  </button>
                </span>
              )}
            </div>
            {reembedError && <div className="upload-err">{reembedError}</div>}
          </div>
        )}

        <div
          className={`sources-add ${dragging ? 'dragging' : ''}`}
          onDragOver={(event) => {
            event.preventDefault()
            if (!locked) setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <button
            type="button"
            className="src-btn"
            disabled={locked}
            onClick={() => fileRef.current?.click()}
          >
            ⬆ Upload PDFs
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            hidden
            onChange={onPick}
          />
          <form className="src-url" onSubmit={onAddUrl}>
            <input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="…or paste a URL"
              aria-label="Source URL"
              disabled={locked}
            />
            <button className="src-btn" type="submit" disabled={locked || !url.trim()}>
              Add
            </button>
          </form>
          <div className="drop-hint">Pick several at once, or drop PDFs here</div>
        </div>

        {uploads.length > 0 && (
          <div className="upload-list">
            {uploads.map((upload) => (
              <div key={upload.id} className={`upload-row ${upload.status}`}>
                <span className="upload-name" title={upload.name}>
                  {upload.name}
                </span>
                <span className="upload-status">
                  {upload.status === 'ingesting' && upload.cancelling ? (
                    <span className="upload-cancelling">cancelling…</span>
                  ) : upload.status === 'ingesting' ? (
                    <>
                      <span className="spin" />{' '}
                      {upload.pct != null
                        ? `embedding ${Math.round(upload.pct * 100)}%`
                        : 'reading…'}
                      <button
                        type="button"
                        className="link-btn upload-dismiss"
                        aria-label={`Cancel ${upload.name}`}
                        title="Cancel. Nothing is saved until every passage is embedded, so a cancelled file leaves nothing behind."
                        onClick={() => onCancelUpload(upload.id)}
                      >
                        ✕
                      </button>
                    </>
                  ) : upload.status === 'done' ? (
                    '✓ added'
                  ) : (
                    'failed'
                  )}
                  {(upload.status === 'error' || upload.note) && (
                    <button
                      type="button"
                      className="link-btn upload-dismiss"
                      aria-label={`Dismiss ${upload.name}`}
                      title="Dismiss"
                      onClick={() =>
                        setUploads((prev) => prev.filter((other) => other.id !== upload.id))
                      }
                    >
                      ✕
                    </button>
                  )}
                </span>
                {upload.status === 'ingesting' && (
                  <div className="upload-bar">
                    <div
                      className="upload-bar-fill"
                      style={{ width: `${Math.round((upload.pct ?? 0) * 100)}%` }}
                    />
                  </div>
                )}
                {upload.status === 'error' && upload.error && (
                  <div className="upload-err">{upload.error}</div>
                )}
                {upload.note && <div className="upload-note">{upload.note}</div>}
              </div>
            ))}
          </div>
        )}

        {busy && (
          <div className="sources-busy">
            Ingesting <b>{busy}</b>… <span className="spin" />{' '}
            {busyPct != null && `${Math.round(busyPct * 100)}%`}{' '}
            {busyCancelling ? (
              <span className="upload-cancelling">cancelling…</span>
            ) : (
              <button
                type="button"
                className="link-btn upload-dismiss"
                aria-label="Cancel"
                title="Cancel. Nothing is saved until every passage is embedded, so it leaves nothing behind."
                onClick={() => {
                  const id = busyId.current
                  if (!id) return
                  busyId.current = null // marks it cancelled for the handler
                  setBusyCancelling(true)
                  void cancelIngest(id)
                }}
              >
                ✕
              </button>
            )}
            <div className="upload-bar">
              <div
                className="upload-bar-fill"
                style={{ width: `${Math.round((busyPct ?? 0) * 100)}%` }}
              />
            </div>
          </div>
        )}
        {error && <div className="sources-error">{error}</div>}

        <div className="sources-list">
          {loading && items.length === 0 ? (
            <div className="sources-empty">Loading…</div>
          ) : items.length === 0 ? (
            !arriving && <div className="sources-empty">No sources yet.</div>
          ) : (
            items.map((source) => (
              <div key={source.id} className="source-row">
                <div className="source-meta">
                  <div className="source-title" title={source.origin || source.title}>
                    {source.kind === 'url' ? '🔗' : '📄'} {source.title}
                  </div>
                  <div className="source-sub">
                    {source.pages ? `${source.pages} pages · ` : ''}
                    {source.n_chunks} passages
                    {source.chunking ? ` · ${describeSpec(source.chunking)}` : ''}
                    {figureScans[source.id] && (
                      <span title="Finding the figures on every page with the vision model, in the background (Settings → Library → Figures). Nova can use the book meanwhile.">
                        {` · finding figures, ${figureScans[source.id].done} of ${figureScans[source.id].total || source.pages || '?'} pages`}
                      </span>
                    )}
                    {/* A PDF attached to a paper for its Reader (v9.27.0). */}
                    {source.paper && (
                      <span title="Attached to this paper: its Reader shows this PDF. Removing it here detaches it.">
                        {' · for '}“{source.paper.title}”
                      </span>
                    )}
                  </div>
                </div>
                <div className="source-actions">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => openSource(source)}
                    title={
                      source.kind === 'url'
                        ? 'Open the page in a new tab'
                        : 'Read it here, with Nova beside it'
                    }
                    aria-label={`Open ${source.title}`}
                  >
                    {source.kind === 'url' ? 'Open ↗' : 'Open'}
                  </button>
                  <button
                    type="button"
                    className="link-btn"
                    disabled={locked}
                    onClick={() => {
                      setRowError(null)
                      setEditing(editing === source.id ? null : source.id)
                    }}
                    title="Cut this source into passages another way"
                  >
                    Re-chunk
                  </button>
                  <button
                    type="button"
                    className="link-btn"
                    disabled={rechunking?.id === source.id}
                    onClick={() => onRemove(source.id)}
                    aria-label={`Remove ${source.title}`}
                    // Its figures already shown in lessons and answers are
                    // pinned (v9.56.0), so those stay.
                    title="Remove this source. Figures from it already shown in lessons and answers stay cached."
                  >
                    Remove
                  </button>
                </div>
                {editing === source.id && (
                  <RechunkForm
                    initial={
                      source.chunking ??
                      defaultChunking ?? {
                        strategy: 'fixed',
                        unit: 'characters',
                        size: 900,
                        overlap: 150,
                      }
                    }
                    maxTokens={maxTokens}
                    disabled={!!rechunking}
                    onSubmit={(spec) => onRechunk(source.id, spec)}
                    onCancel={() => setEditing(null)}
                  />
                )}
                {rechunking?.id === source.id && (
                  <div className="rechunk-progress">
                    <span className="spin" />{' '}
                    {rechunking.pct != null
                      ? `embedding ${Math.round(rechunking.pct * 100)}%`
                      : 'reading…'}
                    <div className="upload-bar">
                      <div
                        className="upload-bar-fill"
                        style={{ width: `${Math.round((rechunking.pct ?? 0) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}
                {rowError?.id === source.id && <div className="upload-err">{rowError.message}</div>}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  )
}

/**
 * Why the library can't take sources, and what to do about it (v9.48.0):
 * one sentence per cause, since "isn't available" alone left the reader to
 * guess. Until then it asked "Is the embedding model able to load?" whatever
 * the cause, and the usual one, an install without the `sources` extra,
 * isn't a model failing at all.
 *
 * @param props Component props.
 * @param props.reason Why, as `/api/sources` says (null: not known).
 * @param props.model The embedding model Settings name, when known.
 * @returns The message.
 */
function UnavailableNote({ reason, model }: { reason: LibraryUnavailable | null; model?: string }) {
  switch (reason) {
    case 'extra':
      return (
        <>
          Your library needs the “sources” add-on, which this install doesn’t have. Add it with{' '}
          <code>pip install 'curious-astronaut[sources]'</code> (or{' '}
          <code>uv sync --extra sources</code> in a checkout), then restart the app.
        </>
      )
    case 'disabled':
      return (
        <>
          Semantic search is off (Settings → Library → Semantic search), so nothing new can be
          added. What’s already here is still searched, by exact words.
        </>
      )
    case 'vec':
      return (
        <>
          The vector index (sqlite-vec) didn’t load on this machine, so nothing can be added. The
          log, <code>data/curious-astronaut.log</code>, says why.
        </>
      )
    default:
      return (
        <>
          The embedding model
          {model ? (
            <>
              {' '}
              (<code>{model}</code>)
            </>
          ) : null}{' '}
          didn’t load, so nothing can be added or searched by meaning. Check its name in Settings →
          Library, and the log, <code>data/curious-astronaut.log</code>, for why.
        </>
      )
  }
}
