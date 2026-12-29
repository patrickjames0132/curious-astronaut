/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Library modal (v10.7.0, Patrick): where every source a reader has is
 * managed, as it was in 9.x behind the rail's 📚 (the rail's Library
 * section stood in for it in v10.0–v10.6), now in the house dialog's look
 * (`LibraryDialog`, `ui/DialogHeader`): its tile and header, the drop zone,
 * the field, the buttons.
 *
 *   • **the top** adds: PDFs dropped or picked, or a web page's URL
 *     (`AddSourceForm`), each a row with its progress and a ✕ while it
 *     embeds (`ArrivalRow`, run by `library/work.ts`);
 *   • **the list** has a row per source, its pages, passages and how it was
 *     cut, with **Re-chunk** (the form opens under the row) and
 *     **Remove**, which takes it out of the library and every exploration
 *     holding it.
 *
 * **Picking for an exploration** (`pickFor`: an exploration's Sources ＋,
 * or the composer's ＋ Sources chip) each row offers **Add** alone (and
 * once added, ✓ Added with a ✕ taking it out of the exploration), and what
 * is uploaded joins the exploration once it lands. Re-chunk and Remove stay
 * in the Library opened from the rail (Patrick): beside Add, Remove read as
 * taking the source out of the exploration, when it deletes it everywhere. A source's home, Reader,
 * Knowledge Graph and Skylab are reached through an exploration only
 * (Patrick): there is no Open here.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import NovaWaiting from '../ui/NovaWaiting'
import { useEffect, useState } from 'react'
import type { Source } from '../api'
import { useAppDispatch, useAppSelector } from '../store'
import { loadLibrary, selectLibrary, selectLibraryLocked } from '../store/library'
import { sourceLeft, sourcesAdded } from '../store/explorations'
import AddSourceForm from './AddSourceForm'
import ArrivalRow from './ArrivalRow'
import LibraryDialog from './LibraryDialog'
import RechunkForm from './RechunkForm'
import { describeSpec } from './chunking'
import { rechunk, removeSource } from './work'
import './sources.css'

/** How often the list reloads while a whole-book figure scan runs (ms). */
const SCAN_POLL_MS = 3000

/** What a source with no spec of its own, and no default known, starts from. */
const FALLBACK_SPEC = { strategy: 'fixed', unit: 'characters', size: 900, overlap: 150 } as const

/** The exploration the modal picks sources for. */
export interface LibraryPick {
  id: string
  title: string
  /** The sources it holds already. */
  held: string[]
}

/**
 * A source row's second line: its pages, passages, how it was cut, and
 * what's happening to it.
 *
 * @param source The source.
 * @param scan Its figure scan, when one runs.
 * @param scan.done Pages scanned.
 * @param scan.total Pages to scan.
 * @returns The line.
 */
function sourceLine(source: Source, scan?: { done: number; total: number }): string {
  return [
    source.pages ? `${source.pages} pages` : null,
    `${source.n_chunks} passages`,
    source.chunking ? describeSpec(source.chunking) : null,
    scan ? `finding figures, ${scan.done} of ${scan.total || source.pages || '?'} pages` : null,
    // A PDF attached to a paper for its Reader (v9.27.0).
    source.paper ? `for “${source.paper.title}”` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * Render the Library modal.
 *
 * @param props Component props.
 * @param props.open Whether it's open.
 * @param props.pickFor The exploration it picks for, if it does.
 * @param props.onRemoving Called before a source is removed: the shell closes
 *        it and takes it out of the explorations in memory.
 * @param props.onOpenSettings Open Settings at its Library section.
 * @param props.onClose Close it.
 * @returns The modal.
 */
export default function LibraryModal({
  open,
  pickFor,
  onRemoving,
  onOpenSettings,
  onClose,
}: {
  open: boolean
  pickFor?: LibraryPick | null
  onRemoving?: (sourceId: string) => Promise<void>
  onOpenSettings?: () => void
  onClose: () => void
}) {
  const dispatch = useAppDispatch()
  const { sources, loaded, loading, figureScans, work, defaultChunking, maxTokens } =
    useAppSelector(selectLibrary)
  const locked = useAppSelector(selectLibraryLocked)
  const [editing, setEditing] = useState<string | null>(null)

  useEffect(() => {
    if (open && !loaded && !loading) void dispatch(loadLibrary())
  }, [open, loaded, loading, dispatch])
  // A whole-book figure scan (v9.64.0) runs on the server after an upload:
  // the list reloads every few seconds while one does, so its row moves.
  // Closed too (v10.31.0): the source's row on the rail says Scanning….
  const scanning = Object.keys(figureScans).length > 0
  useEffect(() => {
    if (!scanning) return
    const timer = window.setInterval(() => dispatch(loadLibrary()), SCAN_POLL_MS)
    return () => window.clearInterval(timer)
  }, [scanning, dispatch])

  const held = new Set(pickFor?.held ?? [])
  // Once loaded, and through a reload, or Nova would blink at each.
  const holdsAny = sources.length > 0 || work.arrivals.length > 0
  const empty = loaded && !holdsAny
  return (
    <LibraryDialog
      open={open}
      wide
      title={pickFor ? 'Add sources' : 'Your library'}
      subtitle={
        pickFor
          ? `to “${pickFor.title}”: pick from your library, or add something new`
          : 'Books, papers and web pages Nova can search, cite by page and read with you'
      }
      icon="📚"
      // Not while the list loads: an empty one would have Nova flash by the ✕.
      art={holdsAny ? '/nova-library.webp' : undefined}
      label={pickFor ? 'Add sources to this exploration' : 'Your library'}
      tour="library"
      onClose={onClose}
    >
      <p className="sources-blurb">
        A book or paper as a PDF, or a web page. It's chunked and embedded <b>locally</b> (nothing
        leaves your machine).{' '}
        {pickFor
          ? 'What you add here joins this exploration as it arrives.'
          : 'Add one to an exploration (its Sources ＋) to read it there and ask Nova about it.'}
        {pickFor && (
          <>
            {' '}
            Re-chunk or remove a source from <b>📚 Library</b> in the rail.
          </>
        )}
      </p>
      <AddSourceForm into={pickFor?.id} onOpenSettings={onOpenSettings} />
      {/* The modal holds its height; the arrivals and sources scroll
          here, under the adding, which stays (Patrick). */}
      <div className="library-scroll">
        {work.arrivals.length > 0 && (
          <div className="library-arrivals">
            {work.arrivals.map((arrival) => (
              <ArrivalRow key={arrival.id} arrival={arrival} />
            ))}
          </div>
        )}
        {empty && (
          <NovaWaiting picture="/nova-library.webp" className="dialog-empty">
            No sources yet.
          </NovaWaiting>
        )}
        <div className="sources-list">
          {!loaded && sources.length === 0 ? (
            <div className="sources-empty">Loading…</div>
          ) : (
            sources.map((source) => {
              const rechunking = work.rechunking?.id === source.id
              const failure = work.rechunkError?.id === source.id ? work.rechunkError.message : null
              const isHeld = held.has(source.id)
              return (
                <div key={source.id} className={`source-row${isHeld ? ' is-held' : ''}`}>
                  <div className="source-meta">
                    <div className="source-title" title={source.origin || source.title}>
                      {source.kind === 'url' ? '🔗' : '📄'} {source.title}
                    </div>
                    <div className="source-sub">{sourceLine(source, figureScans[source.id])}</div>
                  </div>
                  <div className="source-actions">
                    {pickFor &&
                      (isHeld ? (
                        <>
                          <span className="source-held" title="This exploration holds it">
                            ✓ Added
                          </span>
                          {/* Out of this exploration alone: the source stays
                            in the library (Patrick). */}
                          <button
                            type="button"
                            className="btn-ghost btn-small source-unadd"
                            aria-label={`Take ${source.title} out of this exploration`}
                            title={`Take it out of “${pickFor.title}”. It stays in your library, and its chats stay.`}
                            onClick={() =>
                              dispatch(
                                sourceLeft({ explorationId: pickFor.id, sourceId: source.id }),
                              )
                            }
                          >
                            ✕
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn-primary btn-small"
                          aria-label={`Add ${source.title}`}
                          title={`Add it to “${pickFor.title}”: read it there, and Nova searches it`}
                          onClick={() =>
                            dispatch(
                              sourcesAdded({
                                explorationId: pickFor.id,
                                sources: [{ id: source.id, title: source.title }],
                              }),
                            )
                          }
                        >
                          Add
                        </button>
                      ))}
                    {!pickFor && (
                      <>
                        <button
                          type="button"
                          className="btn-ghost btn-small"
                          disabled={locked}
                          onClick={() => setEditing(editing === source.id ? null : source.id)}
                          title="Cut this source into passages another way"
                        >
                          Re-chunk
                        </button>
                        <button
                          type="button"
                          className="btn-ghost btn-small is-danger"
                          disabled={rechunking}
                          onClick={() =>
                            void dispatch(removeSource({ id: source.id, before: onRemoving }))
                          }
                          aria-label={`Remove ${source.title}`}
                          // Its figures already shown in lessons and answers are
                          // pinned (v9.56.0), so those stay.
                          title="Remove it from your library and from every exploration holding it. Their chats stay; figures from it already shown in lessons and answers stay cached."
                        >
                          Remove
                        </button>
                      </>
                    )}
                  </div>
                  {editing === source.id && (
                    <RechunkForm
                      initial={source.chunking ?? defaultChunking ?? FALLBACK_SPEC}
                      maxTokens={maxTokens}
                      disabled={!!work.rechunking}
                      onSubmit={(spec) => {
                        void dispatch(rechunk({ id: source.id, spec }))
                          .unwrap()
                          .then((done) => {
                            if (done) setEditing(null)
                          })
                      }}
                      onCancel={() => setEditing(null)}
                    />
                  )}
                  {rechunking && (
                    <div className="rechunk-progress">
                      <span className="spin" />{' '}
                      {work.rechunking?.pct != null
                        ? `embedding ${Math.round(work.rechunking.pct * 100)}%`
                        : 'reading…'}
                      <div className="upload-bar">
                        <div
                          className="upload-bar-fill"
                          style={{ width: `${Math.round((work.rechunking?.pct ?? 0) * 100)}%` }}
                        />
                      </div>
                    </div>
                  )}
                  {failure && <div className="upload-err">{failure}</div>}
                </div>
              )
            })
          )}
        </div>
      </div>
    </LibraryDialog>
  )
}
