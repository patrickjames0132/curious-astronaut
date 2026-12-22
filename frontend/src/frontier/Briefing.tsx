/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Frontier card's briefing (stage 3, v9.95.0): the window's papers
 * summarized in Nova's lecture voice and grouped into a few labelled themes,
 * every claim cited. A panel over the table, folded to one line until
 * opened (the caret at the bar's far end); written on the reader's word
 * ("Write briefing", one model call per window, kept for a day on the
 * server), never on its own, and **streamed**: the summary fills in as it's
 * written (Patrick, 2026-12-21), its numbers turning into buttons once the
 * whole arrives. Each citation is a numbered button that opens its paper;
 * each theme a chip that narrows the table to its papers, so the themes
 * double as filters.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  fetchFrontierBriefing,
  peekFrontierBriefing,
  type FrontierBriefing,
  type FrontierPaper,
  type FrontierQuery,
  type FrontierTheme,
} from '../api'
import { useFeatureReady } from '../setup/readiness'
import { trackBusy } from '../tools/busy'
import Fold from '../ui/Fold'
import WorkingDots from '../ui/WorkingDots'

/** Briefings this session, by window, and the requests still out: leaving
 *  mid-write and coming back joins the same request. */
const BRIEFS = new Map<string, FrontierBriefing>()
const WRITING = new Map<string, Promise<FrontierBriefing>>()

/** The windows already asked whether the server kept a briefing, so a
 *  remount doesn't ask again. */
const PEEKED = new Set<string>()

/** Which briefings the reader has opened, so a fold survives a remount. */
const OPENED = new Set<string>()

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
 * @param key The window's key.
 * @param text The summary so far.
 */
function setLive(key: string, text: string | null) {
  if (text === null) LIVE.delete(key)
  else LIVE.set(key, text)
  for (const listener of LIVE_LISTENERS) listener()
}

/** Forget every briefing (the tests' isolation). */
export function forgetBriefings() {
  BRIEFS.clear()
  WRITING.clear()
  OPENED.clear()
  LIVE.clear()
  PEEKED.clear()
}

/**
 * A window's key: what makes one briefing differ from another.
 *
 * @param query The window.
 * @returns The key.
 */
function keyOf(query: FrontierQuery): string {
  return [query.provider, query.paper.id, query.since, query.until, query.related_from].join('|')
}

/**
 * Ask for a briefing once per window (or again, when asked fresh).
 *
 * @param query The window.
 * @param fresh Write it anew.
 * @returns The briefing.
 */
function write(query: FrontierQuery, fresh: boolean): Promise<FrontierBriefing> {
  const key = keyOf(query)
  const out = WRITING.get(key)
  if (out && !fresh) return out
  setLive(key, '')
  // Registered with the card home's spinner and the tab's, by the paper id
  // Frontier's look uses (`tools/busy`).
  const request = trackBusy(
    `frontier:${query.paper.id}:briefing:${key}`,
    fetchFrontierBriefing(query, fresh, (text) => setLive(key, text)),
  )
  WRITING.set(key, request)
  request
    .then((found) => BRIEFS.set(key, found))
    .catch(() => {})
    .finally(() => {
      WRITING.delete(key)
      setLive(key, null)
    })
  return request
}

/**
 * The summary's text with each `[n]` a button that opens its paper.
 *
 * @param props Component props.
 * @param props.text One paragraph of the summary.
 * @param props.sources Each cited `n` to a row's id.
 * @param props.byId The card's rows, by id.
 * @param props.onOpen Open a paper as its own thread.
 * @param props.live Whether it's still streaming: numbers stay plain.
 * @returns The paragraph.
 */
function Cited({
  text,
  sources,
  byId,
  onOpen,
  live = false,
}: {
  text: string
  sources: Record<string, string>
  byId: Map<string, FrontierPaper>
  onOpen: (paper: FrontierPaper) => void
  live?: boolean
}) {
  const parts = text.split(/(\[\d+\])/)
  return (
    <p>
      {parts.map((part, index) => {
        const number = /^\[(\d+)\]$/.exec(part)?.[1]
        const paper = number ? byId.get(sources[number] ?? '') : undefined
        if (!number) return part
        // Still streaming: the number, not yet a button (its paper comes
        // with the whole briefing).
        if (live)
          return (
            <span key={index} className="frontier-cite pending">
              {number}
            </span>
          )
        if (!paper) return null
        return (
          <button
            key={index}
            type="button"
            className="frontier-cite"
            onClick={() => onOpen(paper)}
            title={`${paper.title}: open it as its own thread`}
          >
            {number}
          </button>
        )
      })}
    </p>
  )
}

/**
 * Render the briefing panel for the card's window.
 *
 * @param props Component props.
 * @param props.query The window it's for.
 * @param props.papers The card's rows, which the briefing cites.
 * @param props.theme The theme the table is narrowed to, by label, if any.
 * @param props.onTheme Narrow the table to a theme, or clear it with null.
 * @param props.onOpen Open a paper as its own thread.
 * @returns The panel.
 */
export default function Briefing({
  query,
  papers,
  theme,
  onTheme,
  onOpen,
}: {
  query: FrontierQuery
  papers: FrontierPaper[]
  theme: string | null
  onTheme: (theme: FrontierTheme | null) => void
  onOpen: (paper: FrontierPaper) => void
}) {
  const key = keyOf(query)
  const ready = useFeatureReady('briefing')
  const [state, setState] = useState<
    | { status: 'idle' }
    | { status: 'writing' }
    | { status: 'ready'; briefing: FrontierBriefing }
    | { status: 'error'; message: string }
  >(() => {
    // A write still out wins over the briefing it's replacing (Patrick,
    // 2026-12-22: Write again, leave and come back showed the old text,
    // and no sign it was writing).
    if (WRITING.has(key)) return { status: 'writing' }
    const known = BRIEFS.get(key)
    return known ? { status: 'ready', briefing: known } : { status: 'idle' }
  })
  const [open, setOpen] = useState(() => OPENED.has(key))
  // The window on screen now, so a write that finishes after the reader
  // moved on doesn't land on the new window (it's kept in BRIEFS for later).
  const shownKey = useRef(key)
  shownKey.current = key

  // A new window: its own briefing, if there is one, else the button again;
  // and join a write still out for it.
  useEffect(() => {
    let cancelled = false
    const known = BRIEFS.get(key)
    setOpen(OPENED.has(key))
    if (WRITING.has(key)) {
      setState({ status: 'writing' })
      WRITING.get(key)!
        .then((found) => !cancelled && setState({ status: 'ready', briefing: found }))
        .catch(
          (error: Error) => !cancelled && setState({ status: 'error', message: error.message }),
        )
    } else if (known) setState({ status: 'ready', briefing: known })
    else {
      setState({ status: 'idle' })
      // After a page refresh this module has forgotten, but the server kept
      // the day's briefing: ask for it, folded, so the caret and Write again
      // are there without a click (Patrick, 2026-12-21).
      if (ready && !PEEKED.has(key)) {
        PEEKED.add(key)
        const controller = new AbortController()
        peekFrontierBriefing(query, controller.signal).then((found) => {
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
    // The query is the key's: a new key is a new query.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready])

  const start = (fresh: boolean) => {
    setState({ status: 'writing' })
    OPENED.add(key)
    setOpen(true)
    write(query, fresh)
      .then((found) => shownKey.current === key && setState({ status: 'ready', briefing: found }))
      .catch(
        (error: Error) =>
          shownKey.current === key && setState({ status: 'error', message: error.message }),
      )
  }
  const toggle = () => {
    if (open) OPENED.delete(key)
    else OPENED.add(key)
    setOpen(!open)
  }

  const live = useSyncExternalStore(subscribeLive, () => LIVE.get(key) ?? null)
  const byId = new Map(papers.map((paper) => [paper.id, paper]))
  const briefing = state.status === 'ready' ? state.briefing : null
  const themes = briefing?.themes ?? []
  const meta = briefing
    ? [
        `${themes.length} ${themes.length === 1 ? 'theme' : 'themes'}`,
        briefing.read < briefing.total
          ? `from ${briefing.read.toLocaleString()} of ${briefing.total.toLocaleString()} papers`
          : `from ${briefing.read.toLocaleString()} ${briefing.read === 1 ? 'paper' : 'papers'}`,
      ].join(' · ')
    : 'A short summary of these papers and the directions they took, by Nova'

  return (
    <section
      className={`frontier-briefing${(open && briefing) || live ? ' open' : ''}`}
      data-tour="frontier-briefing"
    >
      <div className="frontier-briefing-head">
        <button
          type="button"
          className="frontier-briefing-toggle"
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
          <span className="frontier-briefing-title">Briefing</span>
          <span className="frontier-briefing-meta">{meta}</span>
        </button>
        {state.status === 'writing' ? (
          <span className="frontier-briefing-writing">
            <span className="spin" /> Writing
            <WorkingDots />
          </span>
        ) : (
          <button
            type="button"
            className={briefing ? 'frontier-briefing-again' : 'frontier-briefing-write'}
            disabled={!ready}
            onClick={() => start(Boolean(briefing))}
            title={
              !ready
                ? 'Set up a model for the researcher in Settings to write a briefing'
                : briefing
                  ? 'Write it again from these papers (a model call)'
                  : 'Have Nova summarize this window and group its papers into themes (one model call, kept for the day)'
            }
          >
            {briefing ? 'Write again' : 'Write briefing'}
          </button>
        )}
        {briefing && (
          <button
            type="button"
            className="frontier-briefing-fold"
            onClick={toggle}
            aria-expanded={open}
            aria-label={open ? 'Fold the briefing' : 'Open the briefing'}
            title={open ? 'Fold the briefing' : 'Open the briefing'}
          >
            <span className={`frontier-briefing-caret${open ? ' open' : ''}`} aria-hidden="true" />
          </button>
        )}
      </div>
      {state.status === 'error' && (
        <p className="frontier-error frontier-briefing-error">
          {state.message}{' '}
          <button type="button" onClick={() => start(false)}>
            Try again
          </button>
        </p>
      )}
      {state.status === 'writing' && live && (
        <div className="frontier-briefing-body" aria-live="polite">
          {live
            .split(/\n\s*\n/)
            .filter(Boolean)
            .map((paragraph, index) => (
              <Cited key={index} text={paragraph} sources={{}} byId={byId} onOpen={onOpen} live />
            ))}
        </div>
      )}
      {/* Folding eases open and shut (ui/Fold; Patrick, 2026-12-21). */}
      <Fold open={open && Boolean(briefing)}>
        {briefing && (
          <div className="frontier-briefing-body">
            {briefing.summary ? (
              briefing.summary
                .split(/\n\s*\n/)
                .filter(Boolean)
                .map((paragraph, index) => (
                  <Cited
                    key={index}
                    text={paragraph}
                    sources={briefing.sources}
                    byId={byId}
                    onOpen={onOpen}
                  />
                ))
            ) : (
              <p className="frontier-briefing-empty">Nothing to brief in this window.</p>
            )}
            {themes.length > 0 && (
              <div className="frontier-themes" role="group" aria-label="Themes">
                {themes.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className="frontier-chip frontier-theme"
                    aria-pressed={theme === item.label}
                    onClick={() => onTheme(theme === item.label ? null : item)}
                    title={`${item.summary} Click to show only its papers.`}
                  >
                    {item.label}
                    <span className="frontier-theme-count">{item.paper_ids.length}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Fold>
    </section>
  )
}
