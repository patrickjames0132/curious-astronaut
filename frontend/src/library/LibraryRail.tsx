/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The library in the rail, under Explorations (v10.0.0, Patrick): where the
 * Library modal was, behind a button in the rail's bottom band. A source
 * already owned a space of chats, which is what an exploration is, so it is
 * listed the way one is:
 *
 *   • **a PDF's row** opens its home, Nova in its chats
 *     (`requestSourceSpaceOpen`), and its caret folds open to those chats
 *     (`shell/ThreadList` on its space, `ui/Fold`), as an exploration's
 *     does: opening it first, since a list shows only where Nova is;
 *   • **a web page's row** has no home yet (Patrick, v9.102.0), so it opens
 *     the page in the browser;
 *   • **each row's ⋮** holds Re-chunk (`RechunkDialog`) and Remove, as an
 *     exploration's holds Rename and Delete;
 *   • **the heading's ＋** opens the Add dialog (`AddSourceDialog`), and
 *     what it sends is a row here as it arrives, with its progress and a ✕
 *     (`store/library`'s `work`, run by `library/work.ts`);
 *   • **the heading** folds the section away (`shell/RailSection`), and
 *     shows the library at work: letters rise out of the 📚 and an
 *     Embedding… or Answering… runs after the name, in its small capitals.
 *
 * Settings → Library took the re-embed notice; a stale library says so
 * here, with a link.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState } from 'react'
import type { Source } from '../api'
import { useAppDispatch, useAppSelector } from '../store'
import {
  arrivalDropped,
  loadLibrary,
  selectLibrary,
  selectLibraryEmbedding,
  selectLibraryLocked,
  type LibraryArrival,
} from '../store/library'
import { needsExtra, useExtraReady } from '../setup/readiness'
import SessionRow from '../shell/SessionRow'
import ThreadList from '../shell/ThreadList'
import LibraryLetters from '../shell/LibraryLetters'
import Fold from '../ui/Fold'
import RailSection, { useRailSectionOpen } from '../shell/RailSection'
import AddSourceDialog from './AddSourceDialog'
import RechunkDialog from './RechunkDialog'
import { describeSpec } from './chunking'
import { requestSourceSpaceOpen } from './sourceRequest'
import { cancelArrival, removeSource } from './work'
import './sources.css'

/** How often the list reloads while a whole-book figure scan runs (ms). */
const SCAN_POLL_MS = 3000

/**
 * A source row's tooltip: its title and its counts, the modal's sub-line.
 *
 * @param source The source.
 * @param scan Its figure scan, when one runs.
 * @param scan.done Pages scanned.
 * @param scan.total Pages to scan.
 * @returns The tooltip.
 */
function sourceTooltip(source: Source, scan?: { done: number; total: number }): string {
  const parts = [
    source.pages ? `${source.pages} pages` : null,
    `${source.n_chunks} passages`,
    source.chunking ? describeSpec(source.chunking) : null,
    scan ? `finding figures, ${scan.done} of ${scan.total || source.pages || '?'} pages` : null,
    // A PDF attached to a paper for its Reader (v9.27.0).
    source.paper ? `for “${source.paper.title}”` : null,
  ].filter(Boolean)
  const action =
    source.kind === 'pdf'
      ? 'Open its home: read it, with Nova beside it'
      : 'Open the page in your browser (a web page has no home here yet)'
  return `${source.title}\n${parts.join(' · ')}\n${action}`
}

/**
 * One file or page on its way in: its name, its progress and ✕, or its
 * failure.
 *
 * @param props Component props.
 * @param props.arrival The file or page.
 * @returns The row.
 */
function ArrivalRow({ arrival }: { arrival: LibraryArrival }) {
  const dispatch = useAppDispatch()
  const ingesting = arrival.status === 'ingesting'
  return (
    <div className={`library-arrival ${arrival.status}`} role="status">
      <div className="rail-item library-arrival-row">
        <span className="rail-glyph" aria-hidden="true">
          {arrival.kind === 'url' ? '🔗' : '📄'}
        </span>
        <span className="rail-label" title={arrival.name}>
          {arrival.name}
        </span>
        <span className="library-arrival-status">
          {ingesting && arrival.cancelling
            ? 'cancelling…'
            : ingesting
              ? arrival.pct != null
                ? `${Math.round(arrival.pct * 100)}%`
                : 'reading…'
              : arrival.status === 'done'
                ? '✓ added'
                : 'failed'}
        </span>
        {ingesting && !arrival.cancelling && (
          <button
            type="button"
            className="rail-more"
            aria-label={`Cancel ${arrival.name}`}
            title="Cancel. Nothing is saved until every passage is embedded, so a cancelled one leaves nothing behind."
            onClick={() => dispatch(cancelArrival(arrival.id))}
          >
            ✕
          </button>
        )}
        {!ingesting && (
          <button
            type="button"
            className="rail-more"
            aria-label={`Dismiss ${arrival.name}`}
            title="Dismiss"
            onClick={() => dispatch(arrivalDropped(arrival.id))}
          >
            ✕
          </button>
        )}
      </div>
      {ingesting && (
        <div className="upload-bar">
          <div
            className="upload-bar-fill"
            style={{ width: `${Math.round((arrival.pct ?? 0) * 100)}%` }}
          />
        </div>
      )}
      {arrival.error && <div className="upload-err">{arrival.error}</div>}
      {arrival.note && <div className="upload-note">{arrival.note}</div>}
    </div>
  )
}

/**
 * Render the rail's Library section.
 *
 * @param props Component props.
 * @param props.sourceOnScreenId The source shown in the main pane, if any.
 * @param props.answeringSources Sources Nova is still answering about, in their chats.
 * @param props.onRemoving Called before a source is removed, to close it and drop its space.
 * @param props.onOpenSettings Open Settings at its Library section.
 * @param props.onNavigate Called after a row takes the reader somewhere (the folded rail's popover closes).
 * @param props.onClose Close the popover it's in, when it's in one: a ✕ on the heading.
 * @param props.onAdd Open the Add dialog somewhere else (the popover's owner),
 *        instead of here: a dialog inside the popover's modal opened within it.
 * @param props.onRechunk Open the Re-chunk dialog somewhere else, for the same reason.
 * @returns The section.
 */
export default function LibraryRail({
  sourceOnScreenId,
  answeringSources = [],
  onRemoving,
  onOpenSettings,
  onNavigate,
  onClose,
  onAdd,
  onRechunk,
}: {
  sourceOnScreenId?: string | null
  answeringSources?: string[]
  onRemoving?: (sourceId: string) => Promise<void>
  onOpenSettings?: () => void
  onNavigate?: () => void
  onClose?: () => void
  onAdd?: () => void
  onRechunk?: (source: Source) => void
}) {
  const dispatch = useAppDispatch()
  const { sources, loaded, loading, available, embedding, figureScans, work } =
    useAppSelector(selectLibrary)
  const embeddingNow = useAppSelector(selectLibraryEmbedding)
  const locked = useAppSelector(selectLibraryLocked)
  const ready = useExtraReady('sources')
  // Where Nova is, when that's a source's space: its row's list unfolds.
  const activeSpace = useAppSelector(
    (state) => state.explorations.byId[state.explorations.activeId],
  )
  const spaceSourceId = activeSpace?.library?.sourceId
  const [adding, setAdding] = useState(false)
  const [sectionOpen, setSectionOpen] = useRailSectionOpen('library')
  const [rechunking, setRechunking] = useState<Source | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(spaceSourceId ?? null)
  useEffect(() => setExpandedId(spaceSourceId ?? null), [spaceSourceId])

  useEffect(() => {
    if (!loaded && !loading) void dispatch(loadLibrary())
  }, [loaded, loading, dispatch])
  // A whole-book figure scan (v9.64.0) runs on the server after an upload:
  // the list reloads every few seconds while one does, so its row moves.
  const scanning = Object.keys(figureScans).length > 0
  useEffect(() => {
    if (!scanning) return
    const timer = window.setInterval(() => dispatch(loadLibrary()), SCAN_POLL_MS)
    return () => window.clearInterval(timer)
  }, [scanning, dispatch])

  const libraryWork = embeddingNow ? 'Embedding' : answeringSources.length > 0 ? 'Answering' : null
  const addTitle = !ready
    ? needsExtra('sources', 'Your library')
    : locked
      ? 'Add to your library (opens to say why nothing can be added right now)'
      : 'Add to your library: upload PDFs or paste a URL'

  /**
   * Open a source: a PDF on its home with Nova in its chats, a web page in
   * the browser.
   *
   * @param source The source.
   */
  const openSource = (source: Source) => {
    if (source.kind === 'pdf') requestSourceSpaceOpen(source.id)
    else if (source.origin) window.open(source.origin, '_blank', 'noopener')
    onNavigate?.()
  }

  return (
    <div className="rail-sessions rail-library-list" data-tour="rail-library">
      <RailSection
        title="Library"
        className="library-heading"
        glyph={libraryWork ? <LibraryLetters /> : '📚'}
        open={sectionOpen}
        // In the folded rail's popover it's just the list.
        onToggle={onClose ? undefined : () => setSectionOpen(!sectionOpen)}
        // What it's doing, in the heading's own small capitals (Patrick: a
        // pill looked out of place there), a light running through it.
        status={
          libraryWork && (
            <span
              className="rail-section-status"
              role="status"
              aria-label={`Library: ${libraryWork.toLowerCase()}`}
            >
              {libraryWork}…
            </span>
          )
        }
        tools={
          <>
            <button
              type="button"
              className={`rail-more rail-add${ready ? '' : ' is-locked'}`}
              data-tour="library-add-btn"
              aria-label="Add to your library"
              aria-disabled={!ready || undefined}
              title={addTitle}
              onClick={() => {
                if (!ready) return
                // What's sent shows as rows here, so a folded section opens.
                setSectionOpen(true)
                if (onAdd) onAdd()
                else setAdding(true)
              }}
            >
              {/* The popover's header: a plain + to match its × (Patrick). */}
              {onClose ? '+' : '＋'}
            </button>
            {onClose && (
              <button
                type="button"
                className="rail-more"
                aria-label="Close the library"
                onClick={onClose}
              >
                ×
              </button>
            )}
          </>
        }
      >
        {available && embedding?.stale && (
          <p className="rail-empty library-stale">
            Your library needs re-embedding for the new model before it takes more.{' '}
            <button type="button" className="link-btn" onClick={onOpenSettings}>
              Settings → Library
            </button>
          </p>
        )}
        {work.arrivals.map((arrival) => (
          <ArrivalRow key={arrival.id} arrival={arrival} />
        ))}
        {sources.map((source) => {
          const pdf = source.kind === 'pdf'
          const here = source.id === sourceOnScreenId || source.id === spaceSourceId
          const expanded = pdf && expandedId === source.id && spaceSourceId === source.id
          const space = pdf && spaceSourceId === source.id ? activeSpace : undefined
          const busyHere = work.rechunking?.id === source.id
          return (
            <div className="rail-sessions" key={source.id}>
              <SessionRow
                session={{ name: source.title }}
                active={here}
                working={
                  busyHere || !!figureScans[source.id] || answeringSources.includes(source.id)
                }
                expanded={expanded}
                onToggle={
                  pdf
                    ? () => {
                        if (spaceSourceId !== source.id) {
                          requestSourceSpaceOpen(source.id)
                          setExpandedId(source.id)
                        } else setExpandedId(expanded ? null : source.id)
                      }
                    : undefined
                }
                onOpen={() => openSource(source)}
                tooltip={sourceTooltip(source, figureScans[source.id])}
                menu={[
                  {
                    label: '✂ Re-chunk',
                    title: 'Cut this source into passages another way',
                    disabled: locked,
                    onSelect: () => (onRechunk ? onRechunk(source) : setRechunking(source)),
                  },
                  {
                    label: '🗑 Remove',
                    // Its figures already shown in lessons and answers are
                    // pinned (v9.56.0), so those stay.
                    title:
                      'Remove this source and its chats. Figures from it already shown in lessons and answers stay cached.',
                    danger: true,
                    disabled: busyHere,
                    onSelect: () =>
                      void dispatch(removeSource({ id: source.id, before: onRemoving })),
                  },
                ]}
              />
              {busyHere && (
                <div className="upload-bar library-row-bar">
                  <div
                    className="upload-bar-fill"
                    style={{ width: `${Math.round((work.rechunking?.pct ?? 0) * 100)}%` }}
                  />
                </div>
              )}
              {pdf && (
                <Fold open={!!expanded && !!space}>
                  {space && <ThreadList explorationId={space.id} onNavigate={onNavigate} />}
                </Fold>
              )}
            </div>
          )
        })}
        {loaded && sources.length === 0 && work.arrivals.length === 0 && (
          <p className="rail-empty">
            {ready
              ? 'Your books, PDFs and web pages appear here. Add one with ＋, and Nova can search it, cite it by page, and read it with you.'
              : needsExtra('sources', 'Your library')}
          </p>
        )}
      </RailSection>
      {!onAdd && <AddSourceDialog open={adding} onClose={() => setAdding(false)} />}
      {!onRechunk && <RechunkDialog source={rechunking} onClose={() => setRechunking(null)} />}
    </div>
  )
}
