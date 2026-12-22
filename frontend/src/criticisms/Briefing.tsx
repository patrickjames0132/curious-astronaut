/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Criticisms card's briefing (v9.97.0): the state of the critique in
 * Nova's lecture voice, what the field objects to most, what has been
 * addressed and at what cost, what stands open. It took the place of the
 * lane chart (Patrick, 2026-12-22). Frontier's briefing panel, in the card's
 * orange: one line until opened, written on the reader's word ("Write
 * briefing", one model call, kept with the card on the server), never on
 * its own, and streamed, the summary filling in as it's written. It cites
 * criticisms, not papers: each `[n]` is a button that opens that criticism
 * in full.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  fetchCriticismsBriefing,
  peekCriticismsBriefing,
  type CriticisedPaper,
  type Criticism,
  type CriticismsBriefing,
} from '../api'
import { useFeatureReady } from '../setup/readiness'
import Fold from '../ui/Fold'
import WorkingDots from '../ui/WorkingDots'

/** Briefings this session, by card, and the requests still out: leaving
 *  mid-write and coming back joins the same request. */
const BRIEFS = new Map<string, CriticismsBriefing>()
const WRITING = new Map<string, Promise<CriticismsBriefing>>()

/** The cards already asked whether the server kept a briefing. */
const PEEKED = new Set<string>()

/** Which briefings the reader has folded shut, so a fold survives a remount
 *  (a briefing opens unfolded: it's what the card leads with). */
const FOLDED = new Set<string>()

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
 * @param key The card's key.
 * @param text The summary so far.
 */
function setLive(key: string, text: string | null) {
  if (text === null) LIVE.delete(key)
  else LIVE.set(key, text)
  for (const listener of LIVE_LISTENERS) listener()
}

/** Forget every briefing (the tests' isolation). */
export function forgetCriticismsBriefings() {
  BRIEFS.clear()
  WRITING.clear()
  PEEKED.clear()
  FOLDED.clear()
  LIVE.clear()
}

/**
 * A card's key: its paper and its criticisms, so Gather again's new card
 * never shows the old card's briefing (the server keys it the same way).
 *
 * @param paper The card's paper.
 * @param criticisms Its criticisms.
 * @returns The key.
 */
function keyOf(paper: CriticisedPaper, criticisms: Criticism[]): string {
  return [paper.id, ...criticisms.map((item) => `${item.name}:${item.ways.length}`)].join('|')
}

/**
 * Ask for a card's briefing once (or again, when asked fresh).
 *
 * @param key The card's key.
 * @param paper The card's paper.
 * @param fresh Write it anew.
 * @returns The briefing.
 */
function write(key: string, paper: CriticisedPaper, fresh: boolean): Promise<CriticismsBriefing> {
  const out = WRITING.get(key)
  if (out && !fresh) return out
  setLive(key, '')
  const request = fetchCriticismsBriefing(paper, fresh, (text) => setLive(key, text))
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
 * A paragraph of the summary, each `[n]` a button that opens criticism n.
 *
 * @param props Component props.
 * @param props.text The paragraph.
 * @param props.criticisms The card's criticisms, for the buttons' titles.
 * @param props.onOpen Open a criticism in full, by number.
 * @param props.live Whether it's still streaming: numbers stay plain.
 * @returns The paragraph.
 */
function Cited({
  text,
  criticisms,
  onOpen,
  live = false,
}: {
  text: string
  criticisms: Criticism[]
  onOpen: (number: number) => void
  live?: boolean
}) {
  return (
    <p>
      {text.split(/(\[\d+\])/).map((part, index) => {
        const number = Number(/^\[(\d+)\]$/.exec(part)?.[1] ?? 0)
        if (!number) return part
        const criticism = criticisms[number - 1]
        if (live || !criticism)
          return (
            <span key={index} className="criticisms-cite pending">
              {number}
            </span>
          )
        return (
          <button
            key={index}
            type="button"
            className="criticisms-cite"
            onClick={() => onOpen(number)}
            title={`${number}. ${criticism.name}: open it in full`}
          >
            {number}
          </button>
        )
      })}
    </p>
  )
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
 * Render the briefing panel for a card.
 *
 * @param props Component props.
 * @param props.paper The card's paper.
 * @param props.criticisms Its criticisms, which the briefing cites.
 * @param props.onOpen Open a criticism in full, by number.
 * @returns The panel.
 */
export default function Briefing({
  paper,
  criticisms,
  onOpen,
}: {
  paper: CriticisedPaper
  criticisms: Criticism[]
  onOpen: (number: number) => void
}) {
  const key = keyOf(paper, criticisms)
  const ready = useFeatureReady('briefing')
  const [state, setState] = useState<
    | { status: 'idle' }
    | { status: 'writing' }
    | { status: 'ready'; briefing: CriticismsBriefing }
    | { status: 'error'; message: string }
  >(() => {
    const known = BRIEFS.get(key)
    if (known) return { status: 'ready', briefing: known }
    return WRITING.has(key) ? { status: 'writing' } : { status: 'idle' }
  })
  const [open, setOpen] = useState(() => !FOLDED.has(key))
  // The card on screen now, so a write that finishes after a regather
  // doesn't land on the new card (it's kept in BRIEFS for later).
  const shownKey = useRef(key)
  shownKey.current = key
  const paperRef = useRef(paper)
  paperRef.current = paper

  // A new card: its own briefing, if there is one, else the button; join a
  // write still out for it, or ask whether the server kept one.
  useEffect(() => {
    let cancelled = false
    const known = BRIEFS.get(key)
    setOpen(!FOLDED.has(key))
    if (known) setState({ status: 'ready', briefing: known })
    else if (WRITING.has(key)) {
      setState({ status: 'writing' })
      WRITING.get(key)!
        .then((found) => !cancelled && setState({ status: 'ready', briefing: found }))
        .catch(
          (error: Error) => !cancelled && setState({ status: 'error', message: error.message }),
        )
    } else {
      setState({ status: 'idle' })
      if (!PEEKED.has(key)) {
        PEEKED.add(key)
        const controller = new AbortController()
        peekCriticismsBriefing(paperRef.current, controller.signal).then((found) => {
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
  }, [key])

  const start = (fresh: boolean) => {
    setState({ status: 'writing' })
    FOLDED.delete(key)
    setOpen(true)
    write(key, paper, fresh)
      .then((found) => shownKey.current === key && setState({ status: 'ready', briefing: found }))
      .catch(
        (error: Error) =>
          shownKey.current === key && setState({ status: 'error', message: error.message }),
      )
  }
  const toggle = () => {
    if (open) FOLDED.add(key)
    else FOLDED.delete(key)
    setOpen(!open)
  }

  const live = useSyncExternalStore(subscribeLive, () => LIVE.get(key) ?? null)
  const briefing = state.status === 'ready' ? state.briefing : null
  const meta = briefing
    ? `from ${briefing.read} ${briefing.read === 1 ? 'criticism' : 'criticisms'}`
    : 'Where the critique stands: what’s been addressed, and what’s still open, by Nova'

  return (
    <section
      className={`criticisms-briefing${(open && briefing) || live ? ' open' : ''}`}
      data-tour="criticisms-briefing"
    >
      <div className="criticisms-briefing-head">
        <button
          type="button"
          className="criticisms-briefing-toggle"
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
          <span className="criticisms-briefing-title">Briefing</span>
          <span className="criticisms-briefing-meta">{meta}</span>
        </button>
        {state.status === 'writing' ? (
          <span className="criticisms-briefing-writing">
            <span className="spin" /> Writing
            <WorkingDots />
          </span>
        ) : (
          <button
            type="button"
            className={briefing ? 'criticisms-briefing-again' : 'criticisms-briefing-write'}
            disabled={!ready}
            onClick={() => start(Boolean(briefing))}
            title={
              !ready
                ? 'Set up a model for the researcher in Settings to write a briefing'
                : briefing
                  ? 'Write it again from these criticisms (a model call)'
                  : 'Have Nova sum up where the critique stands (one model call, kept with the card)'
            }
          >
            {briefing ? 'Write again' : 'Write briefing'}
          </button>
        )}
        {briefing && (
          <button
            type="button"
            className="criticisms-briefing-fold"
            onClick={toggle}
            aria-expanded={open}
            aria-label={open ? 'Fold the briefing' : 'Open the briefing'}
            title={open ? 'Fold the briefing' : 'Open the briefing'}
          >
            <span
              className={`criticisms-briefing-caret${open ? ' open' : ''}`}
              aria-hidden="true"
            />
          </button>
        )}
      </div>
      {state.status === 'error' && (
        <p className="criticisms-briefing-error">
          {state.message}{' '}
          <button type="button" onClick={() => start(false)}>
            Try again
          </button>
        </p>
      )}
      {state.status === 'writing' && live && (
        <div className="criticisms-briefing-body" aria-live="polite">
          {paragraphs(live).map((paragraph, index) => (
            <Cited key={index} text={paragraph} criticisms={criticisms} onOpen={onOpen} live />
          ))}
        </div>
      )}
      <Fold open={open && Boolean(briefing)}>
        {briefing && (
          <div className="criticisms-briefing-body">
            {paragraphs(briefing.summary).map((paragraph, index) => (
              <Cited key={index} text={paragraph} criticisms={criticisms} onOpen={onOpen} />
            ))}
          </div>
        )}
      </Fold>
    </section>
  )
}
