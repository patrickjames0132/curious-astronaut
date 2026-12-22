/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Frontier card's **What's still open** tab (stage 4, v9.101.0): the problems the
 * window's papers say they left unsolved, read from their own limitations
 * and future-work sections (arXiv papers only: their render has sections)
 * and grouped by the researcher's model into a few open questions. Found on
 * the reader's word ("Find open questions"), with progress while the papers
 * are fetched; kept for the day on the server, and asked for quietly on load
 * (`peek`) so a refresh doesn't lose them, as the briefing does.
 *
 * Each question shows who raises it, newest first, and quotes each paper's
 * own sentence (the server checked it's one it read), scrolling within a
 * card of one height, as the Criticisms card's do. A click on a question
 * opens it over the darkened card, as the Criticisms card's pairs open
 * (Patrick, 2026-12-22, bringing that view over; `ui/openInFull`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import {
  fetchFrontierOpen,
  peekFrontierOpen,
  type FrontierOpen,
  type FrontierOpenProgress,
  type FrontierPaper,
  type FrontierQuery,
  type FrontierQuestion,
  type FrontierRaiser,
} from '../api'
import { useFeatureReady } from '../setup/readiness'
import { trackBusy } from '../tools/busy'
import { Pager, PerPage, pageOf } from '../ui/Pager'
import { GROW_MS, MOVE_MS, OPEN_EASE, ResizeMark, canAnimate, shiftTo } from '../ui/openInFull'
import WorkingDots from '../ui/WorkingDots'
import { publishedOn } from './window'

/** Answers this session, by window, and the requests still out: leaving
 *  mid-search and coming back joins the same request. */
const ANSWERS = new Map<string, FrontierOpen>()
const ASKING = new Map<string, Promise<FrontierOpen>>()

/** The Per page choices, as the Criticisms card's (at most six questions
 *  come back, so the default gives a second page only past five). */
export const PER_PAGE_OPTIONS = [3, 5, 10] as const

/** Questions to a page, at first. */
export const DEFAULT_PER_PAGE = 5

/** Where the reader was in each window's questions this session. */
const PLACES = new Map<string, { page: number; perPage: number }>()

/** The windows already asked whether the server kept an answer. */
const PEEKED = new Set<string>()

/** Each search's progress, and who's listening: a remount mid-search
 *  picks the count up where it is. */
const PROGRESS = new Map<string, FrontierOpenProgress>()
const PROGRESS_LISTENERS = new Set<() => void>()

/**
 * Listen for progress.
 *
 * @param listener Called on each change.
 * @returns The unsubscribe.
 */
function subscribeProgress(listener: () => void): () => void {
  PROGRESS_LISTENERS.add(listener)
  return () => PROGRESS_LISTENERS.delete(listener)
}

/**
 * Set a search's progress, or clear it with null.
 *
 * @param key The window's key.
 * @param progress Papers fetched so far, of how many.
 */
function setProgress(key: string, progress: FrontierOpenProgress | null) {
  if (progress === null) PROGRESS.delete(key)
  else PROGRESS.set(key, progress)
  for (const listener of PROGRESS_LISTENERS) listener()
}

/** Forget every answer (the tests' isolation). */
export function forgetOpenQuestions() {
  ANSWERS.clear()
  ASKING.clear()
  PEEKED.clear()
  PROGRESS.clear()
  PLACES.clear()
}

/**
 * A window's key: what makes one answer differ from another.
 *
 * @param query The window.
 * @returns The key.
 */
function keyOf(query: FrontierQuery): string {
  return [query.provider, query.paper.id, query.since, query.until, query.related_from].join('|')
}

/**
 * Ask once per window (or again, when asked fresh).
 *
 * @param query The window.
 * @param fresh Ask anew.
 * @returns The answer.
 */
function ask(query: FrontierQuery, fresh: boolean): Promise<FrontierOpen> {
  const key = keyOf(query)
  const out = ASKING.get(key)
  if (out && !fresh) return out
  setProgress(key, { read: 0, total: 0 })
  // Registered with the card home's spinner and the tab's, by the paper id
  // Frontier's look uses (`tools/busy`).
  const request = trackBusy(
    `frontier:${query.paper.id}:open:${key}`,
    fetchFrontierOpen(query, fresh, (progress) => setProgress(key, progress)),
  )
  ASKING.set(key, request)
  request
    .then((found) => ANSWERS.set(key, found))
    .catch(() => {})
    .finally(() => {
      ASKING.delete(key)
      setProgress(key, null)
    })
  return request
}

/**
 * Plural nouns, said plainly.
 *
 * @param count How many.
 * @param noun The singular.
 * @returns E.g. "1 paper", "3 papers".
 */
function counted(count: number, noun: string): string {
  return `${count.toLocaleString()} ${count === 1 ? noun : `${noun}s`}`
}

/**
 * What the answer read, in a line.
 *
 * @param answer The answer.
 * @returns E.g. "4 open questions · from 18 papers' limitations and future
 *   work (30 of 52 on arXiv read)".
 */
function metaLine(answer: FrontierOpen): string {
  const questions = counted(answer.questions.length, 'open question')
  const read = `from ${counted(answer.read, 'paper')}’ limitations and future work`
  const reach =
    answer.tried < answer.arxiv
      ? `${answer.tried.toLocaleString()} of ${answer.arxiv.toLocaleString()} on arXiv read`
      : `the ${counted(answer.arxiv, 'paper')} on arXiv read`
  return `${questions} · ${read} (${reach})`
}

/**
 * Why there's nothing to show.
 *
 * @param answer The empty answer.
 * @returns The reason, plainly.
 */
function emptyReason(answer: FrontierOpen): string {
  if (answer.arxiv === 0)
    return 'None of this window’s papers is on arXiv, and only arXiv papers can be read section by section. Try a wider window.'
  if (answer.read === 0)
    return 'None of the papers read has a limitations, future work or conclusion section to read.'
  return 'The papers read don’t name anything they left open.'
}

/**
 * One paper's quote, and the line that names it.
 *
 * @param props Component props.
 * @param props.raiser The paper and its sentence.
 * @param props.paper Its row, when the card has it.
 * @param props.onOpen Open a paper as its own thread.
 * @returns The quote.
 */
function Quote({
  raiser,
  paper,
  onOpen,
}: {
  raiser: FrontierRaiser
  paper: FrontierPaper | undefined
  onOpen: (paper: FrontierPaper) => void
}) {
  const date = paper ? publishedOn(paper.pub_date, paper.year) : ''
  return (
    <figure className="frontier-quote">
      <blockquote>{raiser.quote}</blockquote>
      <figcaption>
        {paper ? (
          <button
            type="button"
            className="frontier-quote-paper"
            onClick={() => onOpen(paper)}
            title="Open this paper as its own exploration"
          >
            {paper.title}
          </button>
        ) : (
          <span className="frontier-quote-paper">A paper no longer in this window</span>
        )}
        <span className="frontier-quote-meta">
          {[date, raiser.section].filter(Boolean).join(' · ')}
        </span>
      </figcaption>
    </figure>
  )
}

/**
 * A question's DOM id, for the full view to fly from and back to.
 *
 * @param number Its place, from 1.
 * @returns The id.
 */
function questionDomId(number: number): string {
  return `frontier-question-${number}`
}

/**
 * What a question's card holds: what's left, who says so, and their words.
 * As the Criticisms card's cards (Patrick, 2026-12-22): on the page every
 * card is one height, its head put and its summary held to two lines (the
 * whole text its tooltip), the quotes scrolling beneath, fading at the
 * foot; in full, it grows to show them all.
 *
 * @param props Component props.
 * @param props.number Its place, from 1.
 * @param props.question The question.
 * @param props.byId The card's rows, by id.
 * @param props.onOpen Open a paper as its own thread.
 * @returns The card's contents.
 */
function QuestionBody({
  number,
  question,
  byId,
  onOpen,
}: {
  number: number
  question: FrontierQuestion
  byId: Map<string, FrontierPaper>
  onOpen: (paper: FrontierPaper) => void
}) {
  const latest = byId.get(question.raisers[0]?.paper_id ?? '')
  const latestOn = latest ? publishedOn(latest.pub_date, latest.year) : ''
  const quotes = question.raisers.length
  return (
    <>
      <header className="frontier-question-top">
        <div className="frontier-question-head">
          <span className="frontier-question-number" aria-hidden="true">
            {number}
          </span>
          <div>
            <h3>{question.question}</h3>
            <p className="frontier-question-who">
              Raised by {counted(quotes, 'paper')}
              {latestOn && ` · latest ${latestOn}`}
              {quotes > 1 && ` · ${quotes} quotes`}
            </p>
          </div>
        </div>
        <p className="frontier-question-summary" title={question.summary}>
          {question.summary}
        </p>
      </header>
      <div
        className="frontier-question-scroll"
        tabIndex={0}
        aria-label={`Quotes raising open question ${number}`}
      >
        {question.raisers.map((raiser) => (
          <Quote
            key={raiser.paper_id}
            raiser={raiser}
            paper={byId.get(raiser.paper_id)}
            onOpen={onOpen}
          />
        ))}
      </div>
    </>
  )
}

/**
 * One open question on the page. A click anywhere on it that isn't a
 * button (or a selection) opens it in full; from the keyboard, Enter.
 *
 * @param props Component props.
 * @param props.number Its place, from 1.
 * @param props.question The question.
 * @param props.byId The card's rows, by id.
 * @param props.away Whether it's lifted into the full view (left as a gap).
 * @param props.onFull Open it in full.
 * @param props.onOpen Open a paper as its own thread.
 * @returns The question's card.
 */
function Question({
  number,
  question,
  byId,
  away,
  onFull,
  onOpen,
}: {
  number: number
  question: FrontierQuestion
  byId: Map<string, FrontierPaper>
  away: boolean
  onFull: () => void
  onOpen: (paper: FrontierPaper) => void
}) {
  const onClick = (event: ReactMouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement
    if (target.closest('button, a') || window.getSelection?.()?.toString()) return
    onFull()
  }
  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    onFull()
  }
  return (
    <li
      id={questionDomId(number)}
      className={`frontier-question${away ? ' away' : ''}`}
      tabIndex={0}
      aria-label={`Open question ${number} in full: ${question.question}`}
      onClick={onClick}
      onKeyDown={onKeyDown}
    >
      <QuestionBody number={number} question={question} byId={byId} onOpen={onOpen} />
    </li>
  )
}

/**
 * One question in full, over the darkened card, in two steps each way as
 * the Criticisms card's pairs open: the card first slides from its place
 * on the page to the middle as it is, then grows to show its whole summary
 * and every paper's quote, never taller than the window less a margin (past that, it
 * scrolls). A click on the dark, Esc, or the collapse mark plays it
 * backwards: it folds to its page height in place, then slides home.
 *
 * @param props Component props.
 * @param props.number Its place, from 1.
 * @param props.question The question.
 * @param props.byId The card's rows, by id.
 * @param props.host Where the view covers: the Frontier card's main area.
 * @param props.onOpen Open a paper as its own thread.
 * @param props.onClosed Called once it is back on the page.
 * @returns The view.
 */
function FullQuestion({
  number,
  question,
  byId,
  host,
  onOpen,
  onClosed,
}: {
  number: number
  question: FrontierQuestion
  byId: Map<string, FrontierPaper>
  host: HTMLElement
  onOpen: (paper: FrontierPaper) => void
  onClosed: () => void
}) {
  const card = useRef<HTMLDivElement>(null)
  const source = useCallback(() => document.getElementById(questionDomId(number)), [number])
  // The card as it sits on the page, kept: only the height changes.
  const [frame] = useState(() => {
    const box = source()?.getBoundingClientRect()
    return box ? { width: box.width, height: box.height } : null
  })
  const [expanded, setExpanded] = useState(false)
  const [closing, setClosing] = useState(false)
  // Whether a step is under way (a close waits for the opening to finish).
  const busy = useRef(true)
  // The height before it grows, glided from; and what to do once it has
  // grown or folded.
  const heightBefore = useRef<number | null>(null)
  const afterGlide = useRef<(() => void) | null>(null)

  // First step in: slide, as it is, from the page to the middle; then grow.
  useLayoutEffect(() => {
    const element = card.current
    const from = source()
    const grow = () => {
      heightBefore.current = card.current?.getBoundingClientRect().height ?? null
      setExpanded(true)
    }
    if (!canAnimate(element) || !from) {
      grow()
      return
    }
    element
      .animate([{ transform: shiftTo(from, element) }, { transform: 'none' }], {
        duration: MOVE_MS,
        easing: OPEN_EASE,
      })
      .finished.then(grow, grow)
    // Once, as it opens: the view is keyed by its question.
  }, [source])

  // Growing: from its page height to what it holds.
  useLayoutEffect(() => {
    const before = heightBefore.current
    const after = afterGlide.current
    heightBefore.current = null
    afterGlide.current = null
    if (before === null) {
      after?.()
      return
    }
    const finish = () => {
      busy.current = false
    }
    const element = card.current
    if (!canAnimate(element)) {
      finish()
      return
    }
    element
      .animate(
        [{ height: `${before}px` }, { height: `${element.getBoundingClientRect().height}px` }],
        { duration: GROW_MS, easing: OPEN_EASE },
      )
      .finished.then(finish, finish)
  }, [expanded])

  const close = useCallback(() => {
    if (busy.current) return
    busy.current = true
    setClosing(true)
    const element = card.current
    const from = source()
    // Second step out, once folded back to its page height: slide home.
    const slideHome = () => {
      if (!canAnimate(element) || !from) {
        onClosed()
        return
      }
      element
        .animate([{ transform: 'none' }, { transform: shiftTo(from, element) }], {
          duration: MOVE_MS,
          easing: OPEN_EASE,
          fill: 'forwards',
        })
        .finished.then(onClosed, onClosed)
    }
    // First step out: fold, in place, to the page height.
    const fold =
      canAnimate(element) && frame
        ? element.animate(
            [
              { height: `${element.getBoundingClientRect().height}px` },
              { height: `${frame.height}px` },
            ],
            { duration: GROW_MS, easing: OPEN_EASE, fill: 'forwards' },
          )
        : null
    const collapse = () => {
      afterGlide.current = () => {
        fold?.cancel()
        slideHome()
      }
      setExpanded(false)
    }
    if (!fold) collapse()
    else fold.finished.then(collapse, collapse)
  }, [frame, onClosed, source])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      close()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [close])

  return createPortal(
    <div
      className={`frontier-full${closing ? ' closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Open question ${number}: ${question.question}`}
    >
      <div className="frontier-full-dim" aria-hidden="true" />
      <div
        className="frontier-full-stage"
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest('.frontier-question, button, a')) close()
        }}
      >
        <div
          ref={card}
          className={`frontier-question full${expanded ? ' expanded' : ''}`}
          style={
            frame ? { width: frame.width, height: expanded ? undefined : frame.height } : undefined
          }
        >
          <QuestionBody number={number} question={question} byId={byId} onOpen={onOpen} />
        </div>
      </div>
      <button
        type="button"
        className="frontier-full-close"
        onClick={close}
        title="Back to every open question (Esc)"
        aria-label="Close"
        autoFocus
      >
        <ResizeMark collapse />
      </button>
    </div>,
    host,
  )
}

/**
 * The What's still open tab.
 *
 * @param props Component props.
 * @param props.query The paper and window.
 * @param props.papers The card's rows, to name the papers quoted.
 * @param props.onOpen Open a paper as its own thread.
 * @returns The tab's body.
 */
export default function OpenQuestions({
  query,
  papers,
  onOpen,
}: {
  query: FrontierQuery
  papers: FrontierPaper[]
  onOpen: (paper: FrontierPaper) => void
}) {
  const key = keyOf(query)
  const ready = useFeatureReady('open')
  const [state, setState] = useState<
    | { status: 'idle' }
    | { status: 'asking' }
    | { status: 'ready'; answer: FrontierOpen }
    | { status: 'error'; message: string }
  >(() => {
    // A search still out wins over the answer it's replacing (Find again,
    // leave and come back), as the briefing's write does.
    if (ASKING.has(key)) return { status: 'asking' }
    const known = ANSWERS.get(key)
    return known ? { status: 'ready', answer: known } : { status: 'idle' }
  })
  // The window on screen now, so an answer that lands after the reader moved
  // on doesn't show on the new window (it's kept in ANSWERS for later).
  const shownKey = useRef(key)
  shownKey.current = key

  // A new window: join a search still out, else its own answer, else ask
  // the server quietly whether it kept one today.
  useEffect(() => {
    let cancelled = false
    const known = ANSWERS.get(key)
    if (ASKING.has(key)) {
      setState({ status: 'asking' })
      ASKING.get(key)!
        .then((found) => !cancelled && setState({ status: 'ready', answer: found }))
        .catch(
          (error: Error) => !cancelled && setState({ status: 'error', message: error.message }),
        )
    } else if (known) setState({ status: 'ready', answer: known })
    else {
      setState({ status: 'idle' })
      if (ready && !PEEKED.has(key)) {
        PEEKED.add(key)
        const controller = new AbortController()
        peekFrontierOpen(query, controller.signal).then((found) => {
          if (!found || ANSWERS.has(key)) return
          ANSWERS.set(key, found)
          if (!cancelled && !ASKING.has(key)) setState({ status: 'ready', answer: found })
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
    setState({ status: 'asking' })
    movePlace({ ...place, page: 1 })
    ask(query, fresh)
      .then((found) => shownKey.current === key && setState({ status: 'ready', answer: found }))
      .catch(
        (error: Error) =>
          shownKey.current === key && setState({ status: 'error', message: error.message }),
      )
  }

  // The question open in full, by number: a moment's view, never
  // remembered. It covers the Frontier card's main area, not just the tab.
  const [full, setFull] = useState<number | null>(null)
  const closeFull = useCallback(() => setFull(null), [])
  const section = useRef<HTMLElement>(null)
  const host = () => section.current?.closest<HTMLElement>('.frontier-main') ?? null

  // Paged as the Criticisms card's pairs are (Patrick, 2026-12-22), with
  // the shared Pager and Per page, kept per window for the session.
  const [place, setPlace] = useState(
    () => PLACES.get(key) ?? { page: 1, perPage: DEFAULT_PER_PAGE },
  )
  useEffect(() => {
    setPlace(PLACES.get(key) ?? { page: 1, perPage: DEFAULT_PER_PAGE })
  }, [key])
  const movePlace = (next: { page: number; perPage: number }) => {
    PLACES.set(key, next)
    setPlace(next)
  }
  // The list's top, under the sticky bar: where a new page starts reading.
  const listTop = useRef<HTMLDivElement>(null)
  const goTo = (page: number) => {
    movePlace({ ...place, page })
    const scroller = section.current?.closest<HTMLElement>('.frontier-page')
    const top = listTop.current
    if (!scroller || !top) return
    const above = top.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    if (above < 0) scroller.scrollTop += above
  }

  const progress = useSyncExternalStore(subscribeProgress, () => PROGRESS.get(key) ?? null)
  const byId = new Map(papers.map((paper) => [paper.id, paper]))
  const answer = state.status === 'ready' ? state.answer : null
  const fetched = progress && progress.total > 0 && progress.read >= progress.total
  const numbered = (answer?.questions ?? []).map((question, index) => ({
    question,
    number: index + 1,
  }))
  const shown = pageOf(numbered, place.page, place.perPage)
  const rangeLine = `${shown.first + 1}–${shown.first + shown.items.length} of ${counted(numbered.length, 'open question')}`

  return (
    <section className="frontier-open" data-tour="frontier-open" ref={section}>
      <div className="frontier-open-head">
        <p className="frontier-open-meta">
          {answer
            ? metaLine(answer)
            : 'The problems this window’s papers say they left unsolved, read from their own limitations and future work, by Nova.'}
        </p>
        {state.status === 'asking' ? (
          <span className="frontier-briefing-writing" aria-live="polite">
            <span className="spin" />
            {!progress || progress.total === 0
              ? 'Gathering the papers'
              : fetched
                ? 'Finding the open questions'
                : `Reading papers, ${progress.read} of ${progress.total}`}
            <WorkingDots />
          </span>
        ) : (
          <button
            type="button"
            className={answer ? 'frontier-briefing-again' : 'frontier-briefing-write'}
            disabled={!ready}
            onClick={() => start(Boolean(answer))}
            title={
              !ready
                ? 'Set up a model for the researcher in Settings to find open questions'
                : answer
                  ? 'Read the papers and group them again (a model call)'
                  : 'Read the papers’ limitations and future work, and group them into open questions (a model call)'
            }
          >
            {answer ? 'Find again' : 'Find open questions'}
          </button>
        )}
      </div>
      {state.status === 'asking' && progress && progress.total > 0 && (
        <div
          className="frontier-open-progress"
          role="progressbar"
          aria-label="Papers read"
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.read}
        >
          <span style={{ width: `${(100 * progress.read) / progress.total}%` }} />
        </div>
      )}
      {state.status === 'error' && (
        <p className="frontier-error frontier-open-error">
          {state.message}{' '}
          <button type="button" onClick={() => start(false)}>
            Try again
          </button>
        </p>
      )}
      {answer &&
        (answer.questions.length === 0 ? (
          <p className="frontier-empty">{emptyReason(answer)}</p>
        ) : (
          <>
            <div className="frontier-open-top" ref={listTop} />
            <div className="frontier-open-bar" data-tour="frontier-open-pager">
              <p className="frontier-range-line">{rangeLine}</p>
              <div className="frontier-paging">
                <Pager page={shown.page} pages={shown.pages} onGo={goTo} />
                <PerPage
                  value={place.perPage}
                  options={PER_PAGE_OPTIONS}
                  onChange={(perPage) => movePlace({ page: 1, perPage })}
                />
              </div>
            </div>
            <ol className="frontier-questions" start={shown.first + 1}>
              {shown.items.map(({ question, number }) => (
                <Question
                  key={question.question}
                  number={number}
                  question={question}
                  byId={byId}
                  away={full === number}
                  onFull={() => setFull(number)}
                  onOpen={onOpen}
                />
              ))}
            </ol>
          </>
        ))}
      {full !== null && answer?.questions[full - 1] && host() && (
        <FullQuestion
          key={full}
          number={full}
          question={answer.questions[full - 1]}
          byId={byId}
          host={host()!}
          onOpen={onOpen}
          onClosed={closeFull}
        />
      )}
    </section>
  )
}
