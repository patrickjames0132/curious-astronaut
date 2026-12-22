/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A paper thread's card home: the paper at the top, then one card per tool
 * that works on it — the citation graph, (Phase 5b) the knowledge network,
 * the Reader (the paper itself), and Criticisms (what the field objected
 * to). Opening a card switches the thread to that tool; clicking the
 * thread in the rail while it is on screen comes back here (`openThread`).
 * A fifth card, Skylab (v9.17.0), is a doorway rather than a tool: it opens
 * the one global Skylab at this paper's folder. Frontier (v9.90.0) is what's
 * new around the paper: who cited it recently.
 *
 * **A library source's home too** (2026-12-22): on a source's thread the
 * header is the source's title and counts, and only the cards that work on
 * a source show (`forSource`): the Knowledge Graph, the Reader and Skylab.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, type ReactNode } from 'react'
import { fetchPaperDetail, type PaperDetails } from '../api'
import { useAppDispatch, useAppSelector } from '../store'
import {
  threadPaperSet,
  threadSourceId,
  type ThreadRecord,
  type ThreadTool,
} from '../store/explorations'
import { selectLibrary } from '../store/library'
import { documentRef } from '../reader/askReader'
import AuthorList from '../ui/AuthorList'
import PaperLinks, { pdfUrl } from '../ui/PaperLinks'
import SkylabIcon from '../skylab/SkylabIcon'
import { useBusy } from './busy'
import { useOpening } from '../skylab/readerTrip'
import { useSkylabRunning } from '../skylab/useSkylabRunning'
import { NEEDS_AI, featureReady, useReadiness, type Feature } from '../setup/readiness'
import './tools.css'

/** One card on the home: what it opens and how it introduces itself. */
interface ToolCard {
  tool: Exclude<ThreadTool, 'cards'>
  title: string
  blurb: string
  /** What its corner says while it works in the background. */
  working: string
  icon: ReactNode
  /** Shown but not yet openable — its tool hasn't shipped. */
  soon?: boolean
  /** The model-backed feature it is, when it can't work without one: greyed
   *  out, with a tooltip saying how to turn it on, while no AI model is set
   *  up (v9.45.0). */
  needs?: Feature
  /** Shown on a library source's home too (2026-12-22), saying this: what
   *  the card does for a source rather than a paper. `soon` while its stage
   *  of the source home hasn't shipped. Absent, the card is a paper's alone. */
  forSource?: { blurb: string; soon?: boolean }
}

/** Skylab for a library source is stage 2 of the source home: shown, not
 *  yet openable. */
const SKYLAB_FOR_SOURCE_SOON = true

/** A small node-and-edge mark: the citation graph.
 * @returns The icon.
 */
function GraphIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M7 7l10 3M7 7l3 10M17 10l-7 7" />
      </g>
      <g fill="currentColor">
        <circle cx="7" cy="7" r="2.6" />
        <circle cx="17" cy="10" r="2.2" />
        <circle cx="10" cy="17" r="2.2" />
      </g>
    </svg>
  )
}

/** A root branching downward: prerequisites unfolding beneath a paper.
 * @returns The icon.
 */
function NetworkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M12 7.4V10M6 10h12M6 10v3.8M18 10v3.8M18 18.2v1" />
      </g>
      <g fill="currentColor">
        <circle cx="12" cy="5" r="2.4" />
        <circle cx="6" cy="16" r="2.2" />
        <circle cx="18" cy="16" r="2.2" />
        <circle cx="18" cy="20.5" r="1.6" />
      </g>
    </svg>
  )
}

/** An open book: the paper itself.
 * @returns The icon.
 */
function BookIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M12 6.5C10 5 7 4.6 4 5v13c3-.4 6 0 8 1.5 2-1.5 5-1.9 8-1.5V5c-3-.4-6 0-8 1.5Z" />
        <path d="M12 6.5v13" />
      </g>
    </svg>
  )
}

/** Two quotation marks: what later papers said about it.
 * @returns The icon.
 */
function QuoteIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <g fill="currentColor">
        <path d="M4 17.5c0-4.6 1.6-8 5.6-10.5l1 1.5C8.4 10.2 7.5 12 7.4 13H10v4.5H4Z" />
        <path d="M13.5 17.5c0-4.6 1.6-8 5.6-10.5l1 1.5c-2.2 1.7-3.1 3.5-3.2 4.5h2.6v4.5h-6Z" />
      </g>
    </svg>
  )
}

/** A sun rising over the horizon: what's new, past the edge of the field.
 * @returns The icon.
 */
function HorizonIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M3 17h18M6 20.5h12" />
        <path d="M7 17a5 5 0 0 1 10 0" />
        <path d="M12 5.5v2.2M5.2 9.2l1.6 1.4M18.8 9.2l-1.6 1.4" />
      </g>
    </svg>
  )
}

const CARDS: ToolCard[] = [
  {
    tool: 'graph',
    working: 'Building',
    title: 'Citation Graph',
    blurb:
      'The papers it built on and the papers it spawned, with Nova to narrate ' +
      'how the field got here.',
    icon: <GraphIcon />,
  },
  {
    tool: 'knowledge',
    working: 'Writing',
    title: 'Knowledge Graph',
    blurb:
      'A short course on what you need to know first: the ideas this paper rests on, ' +
      'broken down as far as you want to go.',
    icon: <NetworkIcon />,
    needs: 'knowledge',
    forSource: {
      blurb:
        'A short course on what you need to know first: the ideas this source rests on, ' +
        'broken down as far as you want to go.',
      soon: true,
    },
  },
  {
    tool: 'reader',
    working: 'Reading',
    title: 'Reader',
    blurb:
      'The paper itself, section by section, with its equations typeset and every ' +
      'citation one click from its reference.',
    icon: <BookIcon />,
    forSource: {
      blurb:
        'The PDF itself, page by page: highlight a passage or box a figure, and ask Nova ' +
        'about it.',
    },
  },
  {
    tool: 'reviews',
    working: 'Gathering',
    title: 'Criticisms',
    blurb:
      'What the field objected to, and how it has been addressed: the weaknesses later ' +
      'papers found, each quoted from the paper that raised it.',
    icon: <QuoteIcon />,
    needs: 'reviews',
  },
  {
    tool: 'frontier',
    working: 'Looking',
    title: 'Frontier',
    blurb:
      'What’s new around the paper: the papers that cited it recently, and related new work ' +
      'that didn’t, over a window you pick, in a table to sort, search and page through, ' +
      'with a briefing on where the field went, and what those papers say is still open.',
    icon: <HorizonIcon />,
  },
]

/**
 * Render a paper thread's card home.
 *
 * @param props Component props.
 * @param props.thread The active paper thread.
 * @param props.onOpen Switch the thread to a tool.
 * @param props.onOpenSkylab Open Skylab at this paper's folder.
 * @param props.onClose Close the home (✕): a library source's, which stands
 *        in front of the shell rather than being a place on the rail.
 * @param props.children The shell's floating overlays (loading, errors).
 * @returns The card home.
 */
export default function ToolCards({
  thread,
  onOpen,
  onOpenSkylab,
  onClose,
  children,
}: {
  thread: ThreadRecord
  onOpen: (tool: ThreadTool) => void
  onOpenSkylab?: () => void
  onClose?: () => void
  children?: ReactNode
}) {
  const dispatch = useAppDispatch()
  const sourceId = threadSourceId(thread)
  const source = useAppSelector((state) =>
    sourceId ? selectLibrary(state).sources.find((each) => each.id === sourceId) : undefined,
  )
  const seedRef = thread.data.graph_ref?.seed_ref
  const provider = thread.data.provider
  const missing = !thread.paper

  // Threads made by a graph build (or saved before the card home) carry no
  // hydrated paper; fetch it once, and keep it on the thread so it saves.
  useEffect(() => {
    if (!missing || !seedRef) return
    let cancelled = false
    void fetchPaperDetail(seedRef, provider)
      .then((paper) => {
        if (!cancelled) dispatch(threadPaperSet({ id: thread.id, paper }))
      })
      .catch(() => {}) // the title from the thread record still heads the page
    return () => {
      cancelled = true
    }
  }, [dispatch, missing, seedRef, provider, thread.id])

  const paper: Partial<PaperDetails> = thread.paper ?? {}
  const summary = paper.tldr || paper.abstract

  // A spinner on each card whose tool is still working in the background
  // (Patrick, 2026-11-06). The graph's build is a thunk on the workspace,
  // which is this (the active) thread's; the Knowledge Graph's breakdowns
  // and lessons, Criticisms' gathering and Frontier's looking (and its
  // briefing and open questions, under the same prefix) register in
  // `./busy`, the last two by the same paper id they fetch for; the Reader's reading-in of the
  // paper, by the ref it reads by (`documentRef`).
  const building = useAppSelector((state) => state.workspace.loading)
  const opening = useOpening()
  const learning = useBusy(`knowledge:${thread.id}:`)
  const reviewedId = thread.paper?.id ?? thread.data.graph_ref?.seed.id
  const gathering = useBusy(reviewedId ? `reviews:${reviewedId}:` : null)
  const looking = useBusy(reviewedId ? `frontier:${reviewedId}:` : null)
  const readRef = documentRef(thread)
  const reading = useBusy(readRef ? `reader:${readRef}:` : null)
  // A notebook in this paper's Skylab folder still running (stage 5): its
  // session registers the run, the reader's or Nova's, under its path.
  const notebookRunning = useSkylabRunning(reviewedId)
  const readiness = useReadiness()
  const busy: Record<ToolCard['tool'], boolean> = {
    graph: building,
    knowledge: learning,
    reader: reading,
    reviews: gathering,
    frontier: looking,
  }

  // A source has the Knowledge Graph and the Reader, each said its own way.
  const cards = sourceId
    ? CARDS.flatMap((card) => (card.forSource ? [{ ...card, ...card.forSource }] : []))
    : CARDS
  const skylabSoon = !!sourceId && SKYLAB_FOR_SOURCE_SOON

  return (
    <div className="tool-home" data-tour="tool-home">
      {onClose && (
        <button
          type="button"
          className="tool-home-close"
          onClick={onClose}
          title="Close (Esc)"
          aria-label="Close"
        >
          ✕
        </button>
      )}
      <div className="tool-home-inner">
        {sourceId ? (
          // A source: its title and its counts, the Library's own line.
          <header className="tool-home-paper">
            <h1 title={source?.origin ?? undefined}>{source?.title ?? thread.title}</h1>
            {source && (
              <p className="tool-home-meta">
                {source.pages ? `${source.pages} pages · ` : ''}
                {source.n_chunks} passages
                {source.paper ? ` · for “${source.paper.title}”` : ''}
              </p>
            )}
          </header>
        ) : (
          <header className="tool-home-paper">
            <h1>{paper.title ?? thread.data.graph_ref?.seed.title ?? thread.title}</h1>
            {(paper.authors || paper.year) && (
              <p className="tool-home-meta">
                {paper.authors && <AuthorList key={thread.id} authors={paper.authors} />}
                {paper.authors && paper.year ? ' · ' : ''}
                {paper.year}
              </p>
            )}
            {summary && (
              <p className="tool-home-summary">
                {paper.tldr && <span className="tool-home-label">TL;DR</span>}
                {summary}
              </p>
            )}
            {/* The paper itself, a click away (v9.24.0, Patrick): the same
              Abstract ↗ / PDF ↗ the Citation Graph's detail panel offers. */}
            {(paper.url || pdfUrl(paper)) && (
              <p className="tool-home-links">
                <PaperLinks paper={paper} />
              </p>
            )}
          </header>
        )}
        <div className="tool-cards" data-tour="tool-cards">
          {cards.map((card) => {
            // Not `disabled`: a disabled button swallows the hover its
            // tooltip needs in some browsers, and the tooltip is the point.
            const locked = !!card.needs && !featureReady(readiness, card.needs)
            return (
              <button
                key={card.tool}
                type="button"
                className={`tool-card tool-card-${card.tool}${busy[card.tool] ? ' is-working' : ''}${locked ? ' is-locked' : ''}`}
                disabled={card.soon}
                aria-disabled={locked || undefined}
                onClick={() => {
                  if (!locked) onOpen(card.tool)
                }}
                title={
                  card.soon
                    ? `${card.title} — coming soon`
                    : locked
                      ? `${card.title}: ${NEEDS_AI}`
                      : `Open the ${card.title.toLowerCase()}`
                }
              >
                <span className="tool-card-head">
                  <span className="tool-card-icon">{card.icon}</span>
                  <span className="tool-card-title">{card.title}</span>
                  {card.soon && <span className="tool-card-soon">Coming soon</span>}
                  {busy[card.tool] && (
                    <span
                      className="tool-card-status"
                      role="status"
                      aria-label={`${card.title}: still working`}
                      title="Still working in the background"
                    >
                      <span className="spin" aria-hidden="true" />
                      {card.working}
                    </span>
                  )}
                </span>
                <span className="tool-card-blurb">{card.blurb}</span>
                {locked && <span className="tool-card-needs">Needs an AI model</span>}
              </button>
            )
          })}
          {/* Not a tool of this thread (it has no ThreadTool and leaves the
              thread where it is): the one global Skylab, opened at this
              paper's folder, made the first time this is clicked. */}
          {(onOpenSkylab || skylabSoon) && (
            <button
              type="button"
              className={`tool-card tool-card-skylab${notebookRunning ? ' is-working' : ''}`}
              data-tour="skylab-card"
              disabled={skylabSoon}
              onClick={onOpenSkylab}
              title={skylabSoon ? 'Skylab — coming soon' : 'Open Skylab at this paper’s folder'}
            >
              <span className="tool-card-head">
                <span className="tool-card-icon">
                  <SkylabIcon />
                </span>
                <span className="tool-card-title">Skylab</span>
                {skylabSoon && <span className="tool-card-soon">Coming soon</span>}
                {/* A place link opening its paper (v9.21.0), seen from here
                    too, if the reader left Skylab meanwhile. */}
                {opening ? (
                  <span
                    className="tool-card-status"
                    role="status"
                    aria-label={`Skylab: opening ${opening} in the Reader`}
                    title={`Opening ${opening} in the Reader`}
                  >
                    <span className="spin" aria-hidden="true" />
                    Opening the Reader…
                  </span>
                ) : (
                  notebookRunning && (
                    <span
                      className="tool-card-status"
                      role="status"
                      aria-label="Skylab: a notebook is still running"
                      title="A notebook in this paper’s folder is still running"
                    >
                      <span className="spin" aria-hidden="true" />
                      Running…
                    </span>
                  )
                )}
              </span>
              <span className="tool-card-blurb">
                Your notes and Python notebooks on this {sourceId ? 'source' : 'paper'}, as files in
                its own folder on your machine, with the math typeset as you write.
              </span>
            </button>
          )}
        </div>
      </div>
      {children}
    </div>
  )
}
