/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The briefing panel Frontier (v9.95.0) and the Criticisms card (v9.98.0)
 * both carry, one component since v9.104.0 so a fix to one is a fix to both
 * (Patrick, 2026-12-22: Frontier's "leave mid-write and come back" fix
 * hadn't reached the Criticisms copy). A panel folded to one line until
 * opened (the caret at the bar's far end); written on the reader's word
 * ("Write briefing", one model call, kept on the server), never on its own;
 * **streamed**, the summary filling in as it's written, its numbers turning
 * into buttons once the whole arrives.
 *
 * The card says what's different: how to write and peek, what a `[n]` is
 * (a paper for Frontier, a criticism for Criticisms: `renderCite`), its
 * words, whether it opens unfolded, and anything under the summary
 * (Frontier's theme chips: `extra`). The panel owns the rest: the session's
 * briefings and writes by key, so leaving mid-write and coming back joins
 * the same request **and shows it's still writing** (a write still out wins
 * over the briefing it's replacing); the summary so far, shared across a
 * remount; the fold, remembered; a quiet `peek` on load so a briefing the
 * server kept survives a refresh; and the card home's spinner
 * (`tools/busy`), by the key the card gives.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { trackBusy } from '../tools/busy'
import Fold from './Fold'
import WorkingDots from './WorkingDots'
import './skeleton.css'
import './workingRing.css'
import './briefingPanel.css'

/** What every briefing has: its summary, citations as `[n]`. */
export interface BriefingLike {
  summary: string
}

/** Briefings this session, and the writes still out, by key (each card's
 *  keys carry its own prefix): leaving mid-write and coming back joins the
 *  same request. */
const BRIEFS = new Map<string, BriefingLike>()
const WRITING = new Map<string, Promise<BriefingLike>>()

/** How to stop each write still out (v10.5.0, Patrick: stop a briefing
 *  mid-write): its request's abort. */
const STOPS = new Map<string, AbortController>()

/**
 * Whether a write failed because it was stopped.
 *
 * @param error What it failed with.
 * @returns Whether it was an abort.
 */
function wasStopped(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

/** The keys already asked whether the server kept a briefing. */
const PEEKED = new Set<string>()

/** The reader's fold, by key, where they've chosen one. */
const FOLDS = new Map<string, boolean>()

/** The summary so far of each briefing still being written, and who's
 *  listening: a remount mid-write picks the stream up where it is. */
const LIVE = new Map<string, string>()
const LIVE_LISTENERS = new Set<() => void>()

/**
 * Listen for the live summaries.
 *
 * @param listener Called on each change.
 * @returns The unsubscribe.
 */
function subscribeLive(listener: () => void): () => void {
  LIVE_LISTENERS.add(listener)
  return () => LIVE_LISTENERS.delete(listener)
}

/**
 * Set a briefing's summary so far, or clear it with null.
 *
 * @param key The briefing's key.
 * @param text The summary so far.
 */
function setLive(key: string, text: string | null) {
  if (text === null) LIVE.delete(key)
  else LIVE.set(key, text)
  for (const listener of LIVE_LISTENERS) listener()
}

/**
 * Forget the briefings whose keys start with a prefix (the tests'
 * isolation), or every one.
 *
 * @param prefix A card's key prefix; omitted, all of them.
 */
export function forgetBriefingPanels(prefix = '') {
  const doomed = (key: string) => key.startsWith(prefix)
  for (const [key, stop] of STOPS) if (doomed(key)) stop.abort()
  for (const store of [BRIEFS, WRITING, FOLDS, LIVE, STOPS] as Map<string, unknown>[])
    for (const key of [...store.keys()]) if (doomed(key)) store.delete(key)
  for (const key of [...PEEKED]) if (doomed(key)) PEEKED.delete(key)
}

/** How a card writes and finds its briefing. */
export interface BriefingSource<Brief extends BriefingLike> {
  /** What makes one briefing differ from another, prefixed by the card. */
  key: string
  /** Held busy while a write is out, for the card home's spinner. */
  busyKey: string
  /** Write it: `fresh` anew; `onSummary` with the summary so far; stopped
   *  by `signal` (the request aborted, which ends the model call). */
  write: (fresh: boolean, onSummary: (text: string) => void, signal: AbortSignal) => Promise<Brief>
  /** The one the server kept, if any; never writes. */
  peek: (signal: AbortSignal) => Promise<Brief | null>
}

/**
 * Write a briefing once per key (or again, when asked fresh).
 *
 * @param source The card's source.
 * @param fresh Write it anew.
 * @returns The briefing.
 */
function write<Brief extends BriefingLike>(
  source: BriefingSource<Brief>,
  fresh: boolean,
): Promise<Brief> {
  const { key } = source
  const out = WRITING.get(key)
  if (out && !fresh) return out as Promise<Brief>
  setLive(key, '')
  const stop = new AbortController()
  STOPS.set(key, stop)
  const request = trackBusy(
    source.busyKey,
    source.write(fresh, (text) => setLive(key, text), stop.signal),
  )
  WRITING.set(key, request)
  request
    .then((found) => BRIEFS.set(key, found))
    .catch(() => {})
    .finally(() => {
      if (WRITING.get(key) === request) WRITING.delete(key)
      if (STOPS.get(key) === stop) STOPS.delete(key)
      setLive(key, null)
    })
  return request
}

/**
 * Stop the write still out for a key, if any. Nothing of it is kept: the
 * server caches a briefing only once it's whole.
 *
 * @param key The briefing's key.
 */
function stopWrite(key: string) {
  STOPS.get(key)?.abort()
}

/**
 * Split a summary into its paragraphs.
 *
 * @param text The summary.
 * @returns Its paragraphs, blank ones dropped.
 */
function paragraphs(text: string): string[] {
  return text.split(/\n\s*\n/).filter(Boolean)
}

/**
 * A paragraph of the summary, each `[n]` what the card makes of it.
 *
 * @param props Component props.
 * @param props.text The paragraph.
 * @param props.renderCite The card's citation: its button, or null to drop it.
 * @param props.live Whether it's still streaming: numbers stay plain.
 * @returns The paragraph.
 */
function Cited({
  text,
  renderCite,
  live,
}: {
  text: string
  renderCite: (number: number) => ReactNode
  live: boolean
}) {
  return (
    <p>
      {text.split(/(\[\d+\])/).map((part, index) => {
        const number = Number(/^\[(\d+)\]$/.exec(part)?.[1] ?? 0)
        if (!number) return part
        // Still streaming: the number, not yet a button (what it cites comes
        // with the whole briefing).
        if (live) return <CitePending key={index} number={number} />
        return <Fragment key={index}>{renderCite(number)}</Fragment>
      })}
    </p>
  )
}

/**
 * A number that isn't (yet) a button: what it cites isn't known.
 *
 * @param props Component props.
 * @param props.number The `n`.
 * @returns The number, styled as a citation.
 */
export function CitePending({ number }: { number: number }) {
  return <span className="briefing-cite pending">{number}</span>
}

/**
 * A citation's button, in the panel's style.
 *
 * @param props Component props.
 * @param props.number The `n`.
 * @param props.title Its tooltip: what it opens.
 * @param props.onClick Open it.
 * @returns The button.
 */
export function CiteButton({
  number,
  title,
  onClick,
}: {
  number: number
  title: string
  onClick: () => void
}) {
  return (
    <button type="button" className="briefing-cite" onClick={onClick} title={title}>
      {number}
    </button>
  )
}

/**
 * The briefing bar while its card is still loading (v10.5.0): there, in
 * its place, so the card loads composed (Patrick), its words shimmering
 * where what it will read goes, and Write briefing waiting for the papers.
 *
 * @param props Component props.
 * @param props.className The card's own class, for its ink and place.
 * @returns The bar.
 */
export function BriefingSkeleton({ className }: { className: string }) {
  return (
    <section className={`briefing ${className} is-waiting`} aria-hidden="true">
      <div className="briefing-head">
        <span className="briefing-toggle">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M3 3.5h10M3 6.5h10M3 9.5h6M3 12.5h8"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
          <span className="briefing-title">Briefing</span>
          <span className="skel briefing-meta-skel" />
        </span>
        <span className="briefing-write is-waiting">Write briefing</span>
      </div>
    </section>
  )
}

/**
 * Render a card's briefing panel.
 *
 * @param props Component props.
 * @param props.source How to write and find it.
 * @param props.ready Whether a model is set up to write it.
 * @param props.tour Its `data-tour` anchor.
 * @param props.className The card's own class, for its ink (`--briefing-ink`).
 * @param props.defaultOpen Whether it opens unfolded until the reader folds it.
 * @param props.meta The line beside the title, for the briefing or none yet.
 * @param props.writeTitle Write briefing's tooltip.
 * @param props.againTitle Write again's tooltip.
 * @param props.emptyText What a briefing with no summary says.
 * @param props.renderCite What a `[n]` is: its button, or null to drop it.
 * @param props.extra Anything under the summary (Frontier's themes).
 * @returns The panel.
 */
export default function BriefingPanel<Brief extends BriefingLike>({
  source,
  ready,
  tour,
  className,
  defaultOpen,
  meta,
  writeTitle,
  againTitle,
  emptyText,
  renderCite,
  extra,
}: {
  source: BriefingSource<Brief>
  ready: boolean
  tour: string
  className: string
  defaultOpen: boolean
  meta: (briefing: Brief | null) => string
  writeTitle: string
  againTitle: string
  emptyText: string
  renderCite: (number: number, briefing: Brief) => ReactNode
  extra?: (briefing: Brief) => ReactNode
}) {
  const { key } = source
  const [state, setState] = useState<
    | { status: 'idle' }
    | { status: 'writing' }
    | { status: 'ready'; briefing: Brief }
    | { status: 'error'; message: string }
  >(() => {
    // A write still out wins over the briefing it's replacing (Patrick,
    // 2026-12-22: Write again, leave and come back showed the old text,
    // and no sign it was writing).
    if (WRITING.has(key)) return { status: 'writing' }
    const known = BRIEFS.get(key) as Brief | undefined
    return known ? { status: 'ready', briefing: known } : { status: 'idle' }
  })
  // A write that failed says why; one stopped goes back to the briefing it
  // was replacing, or to Write briefing (nothing of it was kept).
  const failed = (
    error: Error,
  ):
    | { status: 'idle' }
    | { status: 'ready'; briefing: Brief }
    | { status: 'error'; message: string } => {
    if (!wasStopped(error)) return { status: 'error', message: error.message }
    const kept = BRIEFS.get(key) as Brief | undefined
    return kept ? { status: 'ready', briefing: kept } : { status: 'idle' }
  }
  const isOpen = () => FOLDS.get(key) ?? defaultOpen
  const [open, setOpen] = useState(isOpen)
  // The key on screen now, so a write that finishes after the reader moved
  // on doesn't land on the new one (it's kept in BRIEFS for later).
  const shownKey = useRef(key)
  shownKey.current = key
  const sourceRef = useRef(source)
  sourceRef.current = source

  // A new key: join a write still out for it, else its briefing, else the
  // button, asking quietly whether the server kept one.
  useEffect(() => {
    let cancelled = false
    const known = BRIEFS.get(key) as Brief | undefined
    setOpen(isOpen())
    const out = WRITING.get(key) as Promise<Brief> | undefined
    if (out) {
      setState({ status: 'writing' })
      out
        .then((found) => !cancelled && setState({ status: 'ready', briefing: found }))
        .catch((error: Error) => !cancelled && setState(failed(error)))
    } else if (known) setState({ status: 'ready', briefing: known })
    else {
      setState({ status: 'idle' })
      if (ready && !PEEKED.has(key)) {
        PEEKED.add(key)
        const controller = new AbortController()
        sourceRef.current.peek(controller.signal).then((found) => {
          if (!found || BRIEFS.has(key)) return
          BRIEFS.set(key, found)
          if (!cancelled && !WRITING.has(key)) setState({ status: 'ready', briefing: found })
        })
        return () => {
          cancelled = true
          controller.abort()
          PEEKED.delete(key)
        }
      }
    }
    return () => {
      cancelled = true
    }
    // The source is the key's: a new key is a new source.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready])

  const start = (fresh: boolean) => {
    setState({ status: 'writing' })
    FOLDS.set(key, true)
    setOpen(true)
    write(source, fresh)
      .then((found) => shownKey.current === key && setState({ status: 'ready', briefing: found }))
      .catch((error: Error) => shownKey.current === key && setState(failed(error)))
  }
  const toggle = () => {
    FOLDS.set(key, !open)
    setOpen(!open)
  }

  const live = useSyncExternalStore(subscribeLive, () => LIVE.get(key) ?? null)
  const briefing = state.status === 'ready' ? state.briefing : null
  const writing = state.status === 'writing'

  return (
    <section
      className={`briefing ${className}${(open && briefing) || live ? ' open' : ''}${writing ? ' is-writing working-ring' : ''}`}
      aria-busy={writing || undefined}
      data-tour={tour}
    >
      <div className="briefing-head">
        <button
          type="button"
          className="briefing-toggle"
          onClick={toggle}
          disabled={!briefing}
          aria-expanded={briefing ? open : undefined}
          title={briefing ? (open ? 'Fold the briefing' : 'Open the briefing') : undefined}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M3 3.5h10M3 6.5h10M3 9.5h6M3 12.5h8"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
          <span className="briefing-title">Briefing</span>
          <span className="briefing-meta">{meta(briefing)}</span>
        </button>
        {state.status === 'writing' ? (
          <>
            <span className="briefing-writing">
              <span className="spin" /> Writing
              <WorkingDots />
            </span>
            {/* Stop, as a lesson's is (v10.5.0, Patrick): the request
                aborted, the model call ended, nothing of it kept. */}
            <button
              type="button"
              className="briefing-stop"
              onClick={() => stopWrite(key)}
              title="Stop writing. Nothing of it is kept"
            >
              <span className="stop-glyph" aria-hidden="true" />
              Stop
            </button>
          </>
        ) : (
          <button
            type="button"
            className={briefing ? 'briefing-again' : 'briefing-write'}
            disabled={!ready}
            onClick={() => start(Boolean(briefing))}
            title={
              !ready
                ? 'Set up a model for the researcher in Settings to write a briefing'
                : briefing
                  ? againTitle
                  : writeTitle
            }
          >
            {briefing ? 'Write again' : 'Write briefing'}
          </button>
        )}
        {briefing && (
          <button
            type="button"
            className="briefing-fold"
            onClick={toggle}
            aria-expanded={open}
            aria-label={open ? 'Fold the briefing' : 'Open the briefing'}
            title={open ? 'Fold the briefing' : 'Open the briefing'}
          >
            <span className={`briefing-caret${open ? ' open' : ''}`} aria-hidden="true" />
          </button>
        )}
      </div>
      {state.status === 'error' && (
        <p className="briefing-error">
          {state.message}{' '}
          <button type="button" onClick={() => start(false)}>
            Try again
          </button>
        </p>
      )}
      {/* Folding eases open and shut (ui/Fold; Patrick, 2026-12-21). The
          summary streams into the same fold the briefing lands in, so it
          stays open when the write ends (Patrick, 2026-12-22: it shut and
          eased open again as the stream gave way to the briefing). */}
      <Fold open={writing ? Boolean(live) : open && Boolean(briefing)}>
        {writing && live && (
          <div className="briefing-body" aria-live="polite">
            {paragraphs(live).map((paragraph, index) => (
              <Cited key={index} text={paragraph} renderCite={() => null} live />
            ))}
          </div>
        )}
        {!writing && briefing && (
          <div className="briefing-body">
            {briefing.summary ? (
              paragraphs(briefing.summary).map((paragraph, index) => (
                <Cited
                  key={index}
                  text={paragraph}
                  renderCite={(number) => renderCite(number, briefing)}
                  live={false}
                />
              ))
            ) : (
              <p className="briefing-empty">{emptyText}</p>
            )}
            {extra?.(briefing)}
          </div>
        )}
      </Fold>
    </section>
  )
}
