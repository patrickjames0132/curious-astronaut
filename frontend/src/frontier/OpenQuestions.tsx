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
 * (Patrick, 2026-12-22, bringing that view over; `ui/openInFull`'s
 * `FullView`, one component for both since v9.104.0).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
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
import { FullView } from '../ui/openInFull'
import QuoteTools from '../ui/QuoteTools'
import { QuestionSkeletons } from './skeletons'
import TabAction from './TabAction'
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
 * @returns E.g. "from 18 papers' limitations and future work (30 of 52 on
 *   arXiv read)", after the range line's count.
 */
function metaLine(answer: FrontierOpen): string {
  const read = `from ${counted(answer.read, 'paper')}’ limitations and future work`
  const reach =
    answer.tried < answer.arxiv
      ? `${answer.tried.toLocaleString()} of ${answer.arxiv.toLocaleString()} on arXiv read`
      : `the ${counted(answer.arxiv, 'paper')} on arXiv read`
  return `${read} (${reach})`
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

/** What a quoted paper's line can do, from the Frontier card. */
export interface QuoteActions {
  /** Open a paper as its own thread. */
  onOpen: (paper: FrontierPaper) => void
  /** Whether it can be shown in this paper's Citation Graph. */
  canShow: (paper: FrontierPaper) => boolean
  /** Show it there. */
  onShow: (paper: FrontierPaper) => void
  /** The Citation Graph button's tooltip: what it does, or why it can't. */
  showTitle: (paper: FrontierPaper) => string
  /** Open its Reader at a quote. */
  onRead: (paper: FrontierPaper, quote: string) => void
}

/**
 * One paper's quote, and the line that names it.
 *
 * @param props Component props.
 * @param props.raiser The paper and its sentence.
 * @param props.paper Its row, when the card has it.
 * @param props.actions What a quoted paper's line can do.
 * @returns The quote.
 */
function Quote({
  raiser,
  paper,
  actions,
}: {
  raiser: FrontierRaiser
  paper: FrontierPaper | undefined
  actions: QuoteActions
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
            onClick={() => actions.onOpen(paper)}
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
      {paper && (
        // As the Criticisms card's quotes have (Patrick, 2026-12-22: these
        // had none of the buttons).
        <QuoteTools
          paper={paper}
          show={{
            title: actions.showTitle(paper),
            onClick: actions.canShow(paper) ? () => actions.onShow(paper) : null,
          }}
          read={{
            title: 'Open this paper in the Reader, at this quote, lit',
            onClick: () => actions.onRead(paper, raiser.quote),
          }}
        />
      )}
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
 * @param props.actions What a quoted paper's line can do.
 * @returns The card's contents.
 */
function QuestionBody({
  number,
  question,
  byId,
  actions,
}: {
  number: number
  question: FrontierQuestion
  byId: Map<string, FrontierPaper>
  actions: QuoteActions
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
            actions={actions}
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
 * @param props.actions What a quoted paper's line can do.
 * @returns The question's card.
 */
function Question({
  number,
  question,
  byId,
  away,
  onFull,
  actions,
}: {
  number: number
  question: FrontierQuestion
  byId: Map<string, FrontierPaper>
  away: boolean
  onFull: () => void
  actions: QuoteActions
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
      <QuestionBody number={number} question={question} byId={byId} actions={actions} />
    </li>
  )
}

/**
 * The What's still open tab.
 *
 * @param props Component props.
 * @param props.query The paper and window.
 * @param props.papers The card's rows, to name the papers quoted.
 * @param props.actions What a quoted paper's line can do.
 * @returns The tab's body.
 */
export default function OpenQuestions({
  query,
  papers,
  actions,
  slot,
}: {
  query: FrontierQuery
  papers: FrontierPaper[]
  actions: QuoteActions
  slot: HTMLElement | null
}) {
  const key = keyOf(query)
  const ready = useFeatureReady('open')
  const [state, setState] = useState<
    | { status: 'idle' }
    // Asking the server quietly whether it kept an answer today: the
    // button holds its place until it knows which to say (v10.5.0).
    | { status: 'peeking' }
    | { status: 'asking' }
    | { status: 'ready'; answer: FrontierOpen }
    | { status: 'error'; message: string }
  >(() => {
    // A search still out wins over the answer it's replacing (Look again,
    // leave and come back), as the briefing's write does.
    if (ASKING.has(key)) return { status: 'asking' }
    const known = ANSWERS.get(key)
    if (known) return { status: 'ready', answer: known }
    return ready && !PEEKED.has(key) ? { status: 'peeking' } : { status: 'idle' }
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
        setState({ status: 'peeking' })
        const controller = new AbortController()
        // The peek never throws: anything wrong is "nothing kept".
        void peekFrontierOpen(query, controller.signal).then((found) => {
          if (found && !ANSWERS.has(key)) ANSWERS.set(key, found)
          const kept = ANSWERS.get(key)
          if (cancelled || ASKING.has(key)) return
          setState((prev) =>
            kept
              ? { status: 'ready', answer: kept }
              : prev.status === 'peeking'
                ? { status: 'idle' }
                : prev,
          )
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
      <TabAction
        slot={slot}
        checking={state.status === 'peeking'}
        working={
          state.status !== 'asking'
            ? null
            : !progress || progress.total === 0
              ? 'Gathering the papers'
              : fetched
                ? 'Finding the open questions'
                : `Reading papers, ${progress.read} of ${progress.total}`
        }
        label={answer ? 'Look again' : 'Find open questions'}
        again={Boolean(answer)}
        disabled={!ready}
        onClick={() => start(Boolean(answer))}
        title={
          !ready
            ? 'Set up a model for the researcher in Settings to find open questions'
            : answer
              ? 'Read the papers and group them again (a model call)'
              : 'Read the papers’ limitations and future work, and group them into open questions (a model call)'
        }
      />
      {!answer && state.status !== 'error' && state.status !== 'peeking' && (
        <p className="frontier-tab-intro">
          {state.status === 'asking'
            ? 'Reading this window’s papers’ limitations and future work…'
            : 'Find open questions (above) has Nova read this window’s papers’ own limitations and future work, and group the problems they left unsolved.'}
        </p>
      )}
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
      {/* Its list still to come while it reads, as Look again's loading
          shows the table's (v10.5.0, Patrick). */}
      {state.status === 'asking' && <QuestionSkeletons />}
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
              <p className="frontier-range-line">
                {rangeLine}
                <span className="frontier-range-more"> · {metaLine(answer)}</span>
              </p>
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
                  actions={actions}
                />
              ))}
            </ol>
          </>
        ))}
      {full !== null && answer?.questions[full - 1] && host() && (
        // One question in full over the darkened card (ui/openInFull, as the
        // Criticisms card's pairs open): it slides to the middle as it is,
        // then grows to its whole summary and every paper's quote.
        <FullView
          key={full}
          sourceId={questionDomId(full)}
          className="frontier-question"
          keep=".frontier-question"
          label={`Open question ${full}: ${answer.questions[full - 1].question}`}
          closeTitle="Back to every open question (Esc)"
          host={host()!}
          onClosed={closeFull}
        >
          <QuestionBody
            number={full}
            question={answer.questions[full - 1]}
            byId={byId}
            actions={actions}
          />
        </FullView>
      )}
    </section>
  )
}
