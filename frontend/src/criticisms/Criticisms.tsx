/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Criticisms card: what the field objected to in a paper, and how it has
 * been addressed. Each criticism is a pair: the problem (numbered, how many
 * papers raise it and when, a summary, and its quotes word for word) beside
 * the ways papers raising it addressed it, each with its trade-off, or a
 * dashed "Not yet addressed". Every pair is the same height, its quotes and
 * ways scrolling within it. Addressed isn't settled
 * (Patrick): a way has its own downsides, and a criticism can be met several
 * ways and stay live. A click on a pair opens it in full; above the pairs,
 * Nova's briefing (`Briefing`) says where the critique stands. Every paper on the
 * card opens in a new Exploration by its title, with Abstract, PDF and Show
 * in Citation Graph beside it. Not conference reviews: the card reads the
 * literature, and says where its critiques come from.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react'
import {
  fetchCriticisms,
  type CitingPaper,
  type CriticisedPaper,
  type Criticism,
  type CriticismQuote,
  type CriticismsCard,
  type CriticismWay,
} from '../api'
import { usePinnedEntry } from '../contents/ContentsRail'
import { useAppDispatch, useAppSelector } from '../store'
import { threadReturnSet, type ThreadRecord } from '../store/explorations'
import { openPaper, showCiterInGraph } from '../store/workspace'
import ScrollNav, { useAtTop } from '../tools/ScrollNav'
import { trackBusy } from '../tools/busy'
import { Pager, PerPage, pageOf } from '../ui/Pager'
import PaperLinks from '../ui/PaperLinks'
import Briefing from './Briefing'
import { takeFocus } from './focus'
import './criticisms.css'

/** How long the pair takes to slide between the page and the full view:
 *  unhurried (Patrick: slow it down). */
const MOVE_MS = 760

/** How long the cards take to grow or fold, there. */
const GROW_MS = 600

/** Ease in and out (cubic): a slow start up to speed, then a slow settle,
 *  for the slide and the growing alike. */
const OPEN_EASE = 'cubic-bezier(0.65, 0, 0.35, 1)'

/** Room left above a criticism a Reader note lands on. */
const HEADING_ROOM = 24

/** Which criticisms show: every one, those addressed, or those not yet. */
export type CriticismsFilter = 'all' | 'addressed' | 'unaddressed'

/**
 * A criticism's DOM id, by its number.
 *
 * @param number Its number, from 1.
 * @returns The id of its pair.
 */
function criticismDomId(number: number): string {
  return `criticism-${number}`
}

/**
 * Whether a criticism passes a filter.
 *
 * @param criticism The criticism.
 * @param filter The filter.
 * @returns Whether it shows.
 */
export function passes(criticism: Criticism, filter: CriticismsFilter): boolean {
  if (filter === 'all') return true
  return filter === 'addressed' ? criticism.ways.length > 0 : criticism.ways.length === 0
}

/**
 * Cards gathered (or being gathered) this session, by paper id. Module-level so
 * leaving the card mid-gather and coming back joins the same request instead
 * of starting a second one; the server caches the finished card for a month.
 */
const GATHERED = new Map<string, Promise<CriticismsCard>>()

/**
 * Gather a paper's card once per session (or again, when asked fresh).
 *
 * @param paper The paper.
 * @param fresh Skip both caches.
 * @returns The card.
 */
function gather(paper: CriticisedPaper, fresh: boolean) {
  const known = GATHERED.get(paper.id)
  if (known && !fresh) return known
  // Held busy for the card home's spinner, since leaving doesn't stop it.
  const request = trackBusy(`reviews:${paper.id}:`, fetchCriticisms(paper, fresh))
  GATHERED.set(paper.id, request)
  // A failure isn't remembered, so "Try again" asks again.
  request.catch(() => GATHERED.delete(paper.id))
  return request
}

/** Where the reader was in a paper's card: how far down, the filter, and
 *  the page. */
interface Place {
  scrollTop: number
  filter: CriticismsFilter
  page: number
  perPage: number
}

/** The Per page choices: at most eight criticisms come back
 *  (`reviewer.MAX_THEMES`), so small pages. */
export const PER_PAGE_OPTIONS = [3, 5, 10] as const

/** Criticisms to a page when a card opens. */
export const DEFAULT_PER_PAGE = 5

/**
 * Where the reader was in each paper's card this session. "Show in Citation
 * Graph" offers a way back here, and back should mean the same place, as the
 * Reader's does.
 */
const PLACES = new Map<string, Place>()

/** A card not yet visited: at the top, every criticism. */
const START: Place = { scrollTop: 0, filter: 'all', page: 1, perPage: DEFAULT_PER_PAGE }

/** Forget every gathered card and place (the tests' isolation). */
export function forgetGathered() {
  GATHERED.clear()
  PLACES.clear()
}

/**
 * What a card read, and from where, in a sentence.
 *
 * @param card The card.
 * @returns The provenance line.
 */
export function provenance(card: CriticismsCard): string {
  const read = `Read from ${card.sentences} ${card.sentences === 1 ? 'sentence' : 'sentences'} that cite this paper.`
  const one = card.citers === 1
  if (card.source === 'live')
    return (
      `${read} They come from the ${one ? 'most recent paper' : `${card.citers} most recent papers`} ` +
      'to do so: the recent conversation rather than the field’s settled verdict, since this ' +
      'paper isn’t in the offline corpus, which ranks every citing paper.'
    )
  return `${read} They come from the ${one ? 'most-cited paper' : `${card.citers} most-cited papers`} to do so.`
}

/**
 * Why a card has no criticisms, in a sentence.
 *
 * @param card A card with none.
 * @returns The empty state's text.
 */
export function emptyReason(card: CriticismsCard): string {
  if (card.source === null)
    return 'Semantic Scholar doesn’t know this paper, so there are no citing sentences to read.'
  if (card.citers === 0)
    return (
      'No paper cited widely enough to be read here cites this one yet. New papers ' +
      'gather a literature slowly; check back once the field has had time to answer.'
    )
  return (
    `None of the ${card.sentences} sentences from ${card.citers} citing papers criticises ` +
    'this paper. They use it, extend it or describe it.'
  )
}

/**
 * The years a criticism was raised in, as a span.
 *
 * @param criticism The criticism.
 * @returns "2020–2023", "2021", or "" when no paper raising it has a year.
 */
export function raisedSpan(criticism: Criticism): string {
  const years = criticism.quotes.flatMap((quote) => (quote.paper.year ? [quote.paper.year] : []))
  if (years.length === 0) return ''
  const first = Math.min(...years)
  const last = Math.max(...years)
  return first === last ? `${first}` : `${first}–${last}`
}

/** What a paper line can do with its paper. */
interface PaperActions {
  /** Whether this paper's Citation Graph draws a paper (undefined while no
   *  graph is built). */
  drawn: (paper: CitingPaper) => boolean | undefined
  /** Open a paper in a new Exploration. */
  onOpen: (paper: CitingPaper) => void
  /** Show a paper in this paper's Citation Graph. */
  onShow: (paper: CitingPaper) => void
}

/**
 * A paper on the card, raising or addressing a criticism: its title (which
 * opens it in a new Exploration, as Frontier's titles do), year and
 * citations, then Abstract, PDF and Show in Citation Graph.
 *
 * @param props Component props.
 * @param props.paper The paper.
 * @param props.actions What the line can do.
 * @param props.tour Its `data-tour` anchor, on the first one.
 * @returns The line.
 */
function PaperLine({
  paper,
  actions,
  tour,
}: {
  paper: CitingPaper
  actions: PaperActions
  tour?: string
}) {
  const meta = [
    paper.year,
    paper.citation_count != null && `${paper.citation_count.toLocaleString()} citations`,
  ]
    .filter(Boolean)
    .join(' · ')
  const drawn = actions.drawn(paper)
  return (
    <div className="criticism-paper">
      <p className="criticism-paper-name">
        <button
          type="button"
          className="criticism-paper-title"
          onClick={() => actions.onOpen(paper)}
          title="Open this paper in a new Exploration"
        >
          {paper.title}
        </button>
        {meta && <span className="criticism-paper-meta"> · {meta}</span>}
      </p>
      <p className="criticism-paper-actions" data-tour={tour}>
        <PaperLinks paper={paper} small />
        <button
          type="button"
          className="criticism-graph"
          onClick={() => actions.onShow(paper)}
          title={
            drawn === false
              ? 'Add this paper to this paper’s Citation Graph, among the papers citing it, and show it there'
              : 'Show this paper in this paper’s Citation Graph'
          }
        >
          Show in Citation Graph
        </button>
      </p>
    </div>
  )
}

/**
 * One quote, word for word, with the paper that wrote it.
 *
 * @param props Component props.
 * @param props.quote The quote.
 * @param props.actions What its paper line can do.
 * @param props.tour Its paper line's `data-tour` anchor, on the first one.
 * @returns The quote.
 */
function Quote({
  quote,
  actions,
  tour,
}: {
  quote: CriticismQuote
  actions: PaperActions
  tour?: string
}) {
  return (
    <figure className="criticism-quote">
      <blockquote>“{quote.text}”</blockquote>
      <figcaption>
        <PaperLine paper={quote.paper} actions={actions} tour={tour} />
      </figcaption>
    </figure>
  )
}

/**
 * One way a criticism was addressed: the approach, how, its trade-off (only
 * where a source states one), and the paper.
 *
 * @param props Component props.
 * @param props.way The way.
 * @param props.actions What its paper line can do.
 * @returns The way.
 */
function Way({ way, actions }: { way: CriticismWay; actions: PaperActions }) {
  return (
    <div className="criticism-way">
      <h3>{way.approach}</h3>
      <p className="criticism-way-how">{way.how}</p>
      {way.tradeoff && (
        <p className="criticism-tradeoff">
          <span>Trade-off:</span> {way.tradeoff}
        </p>
      )}
      <PaperLine paper={way.paper} actions={actions} />
    </div>
  )
}

/**
 * The expand or collapse mark, as the Knowledge Graph's pyramid cards draw
 * it: two chevrons on the diagonal, no shafts, pointing out to the corners
 * (expand) or in to the centre (collapse).
 *
 * @param props Component props.
 * @param props.collapse Point the chevrons in.
 * @returns The mark.
 */
function ResizeMark({ collapse }: { collapse: boolean }) {
  const centre = 8
  const reach = 5.5
  const gap = 1.5
  const head = 3.5
  const path = [-1, 1]
    .map((sign) => {
      // Each chevron's tip where it points, its arms back along the axes.
      const tip = centre + sign * (collapse ? gap : reach)
      const back = collapse ? sign : -sign
      return `M${tip + back * head} ${tip}L${tip} ${tip}L${tip} ${tip + back * head}`
    })
    .join('')
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d={path}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * The cards of one criticism: the problem, an arrow, and the ways it was
 * addressed (or not yet). The same markup on the page, where every pair is
 * one height and each card's list scrolls, and in the full view, where the
 * cards show everything with their middles level, so the arrow runs centre
 * to centre.
 *
 * @param props Component props.
 * @param props.criticism The concern.
 * @param props.number Its number, from 1.
 * @param props.first Whether it heads the list (the tour's stops).
 * @param props.actions What its paper lines can do.
 * @returns The cards.
 */
function PairCards({
  criticism,
  number,
  first,
  actions,
}: {
  criticism: Criticism
  number: number
  first: boolean
  actions: PaperActions
}) {
  const span = raisedSpan(criticism)
  const papers = `${criticism.papers} ${criticism.papers === 1 ? 'paper' : 'papers'}`
  const quotes = criticism.quotes.length
  const addressed = criticism.ways.length > 0
  return (
    <>
      <div className="criticism-cell">
        <section className="criticism-card criticism-problem">
          <header className="criticism-side-head">
            <h2>
              <span className="criticism-number">{number}</span>
              {criticism.name}
            </h2>
            <p className="criticism-count">
              Raised by {papers}
              {span && `, ${span}`}
              {quotes > 1 && ` · ${quotes} quotes`}
            </p>
            <p className="criticism-summary" title={criticism.summary}>
              {criticism.summary}
            </p>
          </header>
          <div
            className="criticism-scroll"
            tabIndex={0}
            aria-label={`Quotes raising criticism ${number}`}
            data-tour={first ? 'criticism-quotes' : undefined}
          >
            {criticism.quotes.map((quote, index) => (
              <Quote
                key={`${quote.paper.id}:${index}`}
                quote={quote}
                actions={actions}
                tour={first && index === 0 ? 'criticism-actions' : undefined}
              />
            ))}
          </div>
        </section>
      </div>
      <div className="criticism-link">
        {/* The shaft and the head apart, so an unaddressed pair's dashes stop
            short of a whole head. */}
        <svg
          className="criticism-arrow"
          viewBox="0 0 40 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path className="criticism-arrow-shaft" d="M4 12h28" />
          <path d="M27 5l7 7-7 7" />
        </svg>
      </div>
      <div className="criticism-cell">
        {addressed ? (
          <section
            className="criticism-card criticism-ways"
            data-tour={first ? 'criticism-ways' : undefined}
          >
            <p className="criticism-ways-kicker">
              {criticism.ways.length === 1
                ? 'One way it was addressed'
                : `${criticism.ways.length} ways it was addressed`}
            </p>
            <div
              className="criticism-scroll"
              tabIndex={0}
              aria-label={`Ways criticism ${number} was addressed`}
            >
              {criticism.ways.map((way) => (
                <Way key={way.paper.id} way={way} actions={actions} />
              ))}
            </div>
          </section>
        ) : (
          <section
            className="criticism-card criticism-open"
            data-tour={first ? 'criticism-ways' : undefined}
          >
            <p className="criticism-ways-kicker">Not yet addressed</p>
            <p>
              None of the papers raising it shows a way around it: they name the weakness and work
              within it.
            </p>
          </section>
        )}
      </div>
    </>
  )
}

/**
 * One criticism on the page, as a pair of cards. Every pair is the same
 * height (Patrick: cards of different sizes were "wonky"), each card's list
 * scrolling inside it. A click anywhere on it that isn't a link or button
 * (or a selection) opens it in the full view. Hovered, it wears the orange
 * outline; from the keyboard, an "Open in full" pill on its edge.
 *
 * @param props Component props.
 * @param props.criticism The concern.
 * @param props.number Its number, from 1.
 * @param props.first Whether it heads the list (the tour's stops).
 * @param props.lit Whether a Reader note just asked for it.
 * @param props.away Whether it's lifted into the full view (left as a gap).
 * @param props.actions What its paper lines can do.
 * @param props.onOpen Open it in the full view.
 * @returns The pair.
 */
function CriticismPair({
  criticism,
  number,
  first,
  lit,
  away,
  actions,
  onOpen,
}: {
  criticism: Criticism
  number: number
  first: boolean
  lit: boolean
  away: boolean
  actions: PaperActions
  onOpen: () => void
}) {
  const addressed = criticism.ways.length > 0
  const onClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement
    if (target.closest('button, a') || window.getSelection?.()?.toString()) return
    onOpen()
  }
  return (
    <article
      className={`criticism${lit ? ' lit' : ''}${addressed ? '' : ' unaddressed'}${away ? ' away' : ''}`}
      id={criticismDomId(number)}
      data-tour={first ? 'criticism-first' : undefined}
      onClick={onClick}
    >
      <PairCards criticism={criticism} number={number} first={first} actions={actions} />
      <button
        type="button"
        className="criticism-open-full"
        onClick={onOpen}
        title="See all of this criticism and the ways it was addressed"
        aria-label={`Open criticism ${number} in full`}
      >
        <ResizeMark collapse={false} />
        <span aria-hidden="true">Open in full</span>
      </button>
    </article>
  )
}

/**
 * Whether an element can be animated: not under reduced motion, and only
 * where the Web Animations API is there (not jsdom).
 *
 * @param element The element.
 * @returns Whether to animate it.
 */
function canAnimate(element: HTMLElement | null): element is HTMLElement {
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  return !!element && !still && typeof element.animate === 'function'
}

/**
 * The move that puts an element where another is, as a transform.
 *
 * @param from Where it should seem to be.
 * @param to The element as laid out.
 * @returns The translation.
 */
function shiftTo(from: HTMLElement, to: HTMLElement): string {
  const source = from.getBoundingClientRect()
  const box = to.getBoundingClientRect()
  return `translate(${source.left - box.left}px, ${source.top - box.top}px)`
}

/**
 * One criticism in full, over the darkened card (Patrick: "sort of like a
 * full screen view"), in two steps each way: the pair first slides from its
 * place on the page to the middle as it is, collapsed, then its cards grow
 * to show everything, from their middles, which stay level so the arrow
 * runs centre to centre. A click on the dark, Esc, or the collapse mark
 * plays it backwards: the cards fold, then the pair slides home.
 *
 * @param props Component props.
 * @param props.criticism The concern.
 * @param props.number Its number, from 1.
 * @param props.actions What its paper lines can do.
 * @param props.onClosed Called once it is back on the page.
 * @returns The view.
 */
function FullView({
  criticism,
  number,
  actions,
  onClosed,
}: {
  criticism: Criticism
  number: number
  actions: PaperActions
  onClosed: () => void
}) {
  const pair = useRef<HTMLElement>(null)
  const source = useCallback(() => document.getElementById(criticismDomId(number)), [number])
  // The page pair's width, kept: only the height changes as it opens.
  const [width] = useState(() => source()?.getBoundingClientRect().width ?? null)
  const [expanded, setExpanded] = useState(false)
  const [closing, setClosing] = useState(false)
  // Whether a step is under way (a close waits for the opening to finish).
  const busy = useRef(true)
  // The cards' heights before they grow or fold, glided from; and what to
  // do once they have.
  const heightsBefore = useRef<number[] | null>(null)
  const afterGlide = useRef<(() => void) | null>(null)
  const cards = () =>
    Array.from(pair.current?.querySelectorAll<HTMLElement>('.criticism-card') ?? [])
  const heights = () => cards().map((card) => card.getBoundingClientRect().height)

  // First step in: slide, collapsed, from the page to the middle; then grow.
  useLayoutEffect(() => {
    const element = pair.current
    const from = source()
    const grow = () => {
      heightsBefore.current = heights()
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
    // Once, as it opens: the view is keyed by its criticism.
  }, [source])

  // The cards growing (or folding): each glides from its old height.
  useLayoutEffect(() => {
    const before = heightsBefore.current
    const after = afterGlide.current
    heightsBefore.current = null
    afterGlide.current = null
    if (!before) {
      after?.()
      return
    }
    const finish = () => {
      busy.current = false
      after?.()
    }
    const glides = canAnimate(pair.current)
      ? cards().map((card, index) =>
          card.animate(
            [
              { height: `${before[index]}px` },
              { height: `${card.getBoundingClientRect().height}px` },
            ],
            { duration: GROW_MS, easing: OPEN_EASE },
          ),
        )
      : []
    if (!glides.length) finish()
    else Promise.all(glides.map((glide) => glide.finished)).then(finish, finish)
  }, [expanded])

  const close = useCallback(() => {
    if (busy.current) return
    busy.current = true
    setClosing(true)
    // First step out: the cards fold to their page height where they are,
    // still laid out expanded (middles level, centred), so they shrink in
    // place: the growing, backwards. Folding in the collapsed layout would
    // jump each card's top to its row's first.
    const from = source()
    const pageHeights = Array.from(
      from?.querySelectorAll<HTMLElement>('.criticism-card') ?? [],
      (card) => card.getBoundingClientRect().height,
    )
    const folds =
      canAnimate(pair.current) && pageHeights.length
        ? cards().map((card, index) =>
            card.animate(
              [
                { height: `${card.getBoundingClientRect().height}px` },
                { height: `${pageHeights[index]}px` },
              ],
              { duration: GROW_MS, easing: OPEN_EASE, fill: 'forwards' },
            ),
          )
        : []
    // Second step out, once folded and laid out collapsed again: slide home.
    afterGlide.current = () => {
      busy.current = true
      folds.forEach((fold) => fold.cancel())
      const element = pair.current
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
    const collapse = () => setExpanded(false)
    if (!folds.length) collapse()
    else Promise.all(folds.map((fold) => fold.finished)).then(collapse, collapse)
  }, [onClosed, source])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      close()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [close])
  const addressed = criticism.ways.length > 0
  return (
    <div
      className={`criticisms-full${closing ? ' closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Criticism ${number}: ${criticism.name}`}
    >
      <div className="criticisms-full-dim" aria-hidden="true" />
      <div
        className="criticisms-full-stage"
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest('.criticism-card, button, a')) close()
        }}
      >
        <article
          ref={pair}
          className={`criticism full${expanded ? ' expanded' : ''}${addressed ? '' : ' unaddressed'}`}
          style={width ? { width } : undefined}
        >
          <PairCards criticism={criticism} number={number} first={false} actions={actions} />
        </article>
      </div>
      <button
        type="button"
        className="criticisms-full-close"
        onClick={close}
        title="Back to every criticism (Esc)"
        aria-label="Close"
        autoFocus
      >
        <ResizeMark collapse />
      </button>
    </div>
  )
}

/**
 * Render a paper thread's Criticisms card.
 *
 * @param props Component props.
 * @param props.thread The active paper thread.
 * @param props.children The shell's floating overlays (loading, errors).
 * @returns The card.
 */
export default function Criticisms({
  thread,
  children,
}: {
  thread: ThreadRecord
  children?: ReactNode
}) {
  const dispatch = useAppDispatch()
  const graph = useAppSelector((state) => state.workspace.graph)
  const discovered = useAppSelector((state) => state.workspace.discoveredNodes)
  const seed = thread.data.graph_ref?.seed
  const details = thread.paper
  const provider = thread.data.provider
  // The thread's hydrated paper, else its graph's seed: what the server reads.
  const id = details?.id ?? seed?.id
  const arxivId = details?.arxiv_id ?? seed?.arxiv_id ?? null
  const title = details?.title ?? seed?.title ?? null
  const authors = details?.authors ?? null
  const year = details?.year ?? null
  const url = details?.url ?? null
  const paper = useMemo<CriticisedPaper | null>(
    () => (id ? { id, arxiv_id: arxivId, title, authors, year, url } : null),
    [id, arxivId, title, authors, year, url],
  )
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'ready'; card: CriticismsCard }
    | { status: 'error'; message: string }
  >({ status: 'loading' })
  const surface = useRef<HTMLDivElement>(null)
  const start = (id && PLACES.get(id)) || START
  const [filter, setFilter] = useState<CriticismsFilter>(start.filter)
  const remember = useCallback(
    (place: Partial<Place>) => {
      if (!id) return
      PLACES.set(id, { ...(PLACES.get(id) ?? START), ...place })
    },
    [id],
  )
  // The criticism open in the full view, by number: a moment's view,
  // never remembered.
  const [full, setFull] = useState<number | null>(null)
  const closeFull = useCallback(() => setFull(null), [])
  const [page, setPage] = useState(start.page)
  const [perPage, setPerPage] = useState(start.perPage)
  const pickFilter = (next: CriticismsFilter) => {
    setFilter(next)
    setPage(1)
    remember({ filter: next, page: 1 })
  }
  // Back where the reader left off, once the card is on the page.
  const ready = state.status === 'ready'
  const atTop = useAtTop(surface)
  useLayoutEffect(() => {
    const top = id ? PLACES.get(id)?.scrollTop : undefined
    if (ready && top && surface.current) surface.current.scrollTop = top
  }, [ready, id])

  const criticisms = state.status === 'ready' ? state.card.themes : null
  // The page holding a criticism, by number, showing every criticism first
  // if the filter hid it: what the Reader's notes and the briefing's
  // citations go to.
  const reveal = useCallback(
    (number: number) => {
      const criticism = criticisms?.[number - 1]
      if (!criticisms || !criticism) return
      const shownFilter = passes(criticism, filter) ? filter : 'all'
      const listed = criticisms.filter((item) => passes(item, shownFilter))
      const onPage = Math.floor(listed.indexOf(criticism) / perPage) + 1
      setFilter(shownFilter)
      setPage(onPage)
      remember({ filter: shownFilter, page: onPage })
    },
    [criticisms, filter, perPage, remember],
  )
  // The criticism a Reader note asked for, lit until the reader
  // scrolls by hand.
  const [pinnedId, setPinnedId] = usePinnedEntry(surface)
  const jump = useCallback(
    (number: number) => {
      const target = criticismDomId(number)
      setPinnedId(target)
      reveal(number)
      // After the page's render, so the pair is on it.
      requestAnimationFrame(() => {
        const page = surface.current
        const pair = document.getElementById(target)
        if (!page || !pair) return
        const offset = pair.getBoundingClientRect().top - page.getBoundingClientRect().top
        const top = page.scrollTop + offset - HEADING_ROOM
        const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        if (typeof page.scrollTo === 'function')
          page.scrollTo({ top, behavior: still ? 'auto' : 'smooth' })
        else page.scrollTop = top
      })
    },
    [setPinnedId, reveal],
  )
  // A briefing's citation opens its criticism in full, on its page first
  // (every criticism shown if the filter hid it), so the pair is there to
  // fly from.
  const openFromBriefing = useCallback(
    (number: number) => {
      reveal(number)
      setFull(number)
    },
    [reveal],
  )
  // The list's top, under the sticky pager: where a new page starts reading.
  const listTop = useRef<HTMLDivElement>(null)
  const goTo = (next: number) => {
    setPage(next)
    remember({ page: next })
    const scroller = surface.current
    const top = listTop.current
    if (!scroller || !top) return
    const above = top.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    if (above < 0) scroller.scrollTop += above
  }
  // Opened from a Reader note's card ("Read in Criticisms"): at that
  // criticism, once the criticisms are on the page.
  useEffect(() => {
    if (!ready || !id) return
    const number = takeFocus(id)
    if (number) jump(number)
  }, [ready, id, jump])

  const load = useCallback(
    (fresh: boolean) => {
      if (!paper) return () => {}
      let cancelled = false
      setState({ status: 'loading' })
      gather(paper, fresh)
        .then((card) => !cancelled && setState({ status: 'ready', card }))
        .catch(
          (error: Error) => !cancelled && setState({ status: 'error', message: error.message }),
        )
      return () => {
        cancelled = true
      }
    },
    [paper],
  )
  useEffect(() => load(false), [load])

  const drawn = useCallback(
    (citer: CitingPaper) =>
      graph
        ? [...graph.nodes, ...discovered].some(
            (node) =>
              node.id === citer.id || (!!citer.arxiv_id && node.arxiv_id === citer.arxiv_id),
          )
        : undefined,
    [graph, discovered],
  )
  const onOpen = useCallback(
    (citer: CitingPaper) => {
      // A citer is a Semantic Scholar paper: an arXiv id opens under any
      // provider, a corpus id only under S2's.
      void dispatch(
        citer.arxiv_id
          ? openPaper({ seed: citer.arxiv_id, provider })
          : openPaper({ seed: citer.id, provider: 's2' }),
      )
    },
    [dispatch, provider],
  )
  const onShow = useCallback(
    (citer: CitingPaper) => {
      // The Citation Graph then offers the way back here, in the ↑'s place.
      dispatch(threadReturnSet({ id: thread.id, returnTo: { tool: 'reviews', from: 'graph' } }))
      void dispatch(
        showCiterInGraph({
          ...citer,
          title: citer.title || '(untitled)',
          abstract: null,
          rels: ['citation'],
          is_seed: false,
        }),
      )
    },
    [dispatch, thread.id],
  )
  const actions = useMemo<PaperActions>(() => ({ drawn, onOpen, onShow }), [drawn, onOpen, onShow])

  const listed = (criticisms ?? [])
    .map((criticism, index) => ({ criticism, number: index + 1 }))
    .filter(({ criticism }) => passes(criticism, filter))
  const shown = pageOf(listed, page, perPage)
  const rangeLine =
    listed.length === 0
      ? ''
      : `${shown.first + 1}–${shown.first + shown.items.length} of ${listed.length} ${listed.length === 1 ? 'criticism' : 'criticisms'}`
  const addressedCount = (criticisms ?? []).filter((criticism) => criticism.ways.length > 0).length
  const filters: [CriticismsFilter, string, number][] = [
    ['all', 'All', criticisms?.length ?? 0],
    ['addressed', 'Addressed', addressedCount],
    ['unaddressed', 'Not yet addressed', (criticisms?.length ?? 0) - addressedCount],
  ]

  return (
    <div className="criticisms" data-tour="criticisms">
      {/* The overlays and the button over the page go over the page, so the
          ↑ stays put while the page scrolls under it. */}
      <div className="criticisms-main">
        <div
          className="criticisms-page"
          ref={surface}
          onScroll={(event) => remember({ scrollTop: event.currentTarget.scrollTop })}
        >
          <div className="criticisms-inner">
            <header className="criticisms-head">
              <p className="criticisms-kicker">Criticisms</p>
              <h1>What the field objected to, and how it has been addressed</h1>
              <p className="criticisms-paper">{paper?.title ?? thread.title}</p>
              <p className="criticisms-hint">
                Not conference reviews: the later literature’s objections, each quoted from the
                paper that raised it, beside the ways papers raising it addressed it. Addressed
                isn’t settled: each way has its own trade-offs, and a criticism can be met several
                ways and stay live.
              </p>
            </header>
            {state.status === 'loading' && (
              <p className="criticisms-loading">
                <span className="spin" /> Reading what later papers said about it… this takes about
                half a minute. Feel free to explore elsewhere and come back: it keeps going without
                you.
              </p>
            )}
            {state.status === 'error' && (
              <p className="criticisms-error">
                {state.message}{' '}
                <button type="button" onClick={() => load(true)}>
                  Try again
                </button>
              </p>
            )}
            {state.status === 'ready' && (
              <>
                {/* What was read on the left, Gather again at the right end,
                    as Frontier's Look again sits (Patrick). */}
                <div className="criticisms-top">
                  {state.card.themes.length > 0 && (
                    <p className="criticisms-source" data-tour="criticisms-source">
                      {provenance(state.card)}
                    </p>
                  )}
                  {state.card.source !== null && (
                    <button
                      type="button"
                      className="criticisms-again"
                      data-tour="criticisms-again"
                      onClick={() => load(true)}
                      title="Read the citing sentences again and regroup them, replacing this card"
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M2.75 8a5.25 5.25 0 1 0 1.6-3.77M2.5 2.25v2.5H5"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      Gather again
                    </button>
                  )}
                </div>
                {state.card.themes.length > 0 ? (
                  <>
                    {paper && (
                      <Briefing
                        paper={paper}
                        criticisms={state.card.themes}
                        onOpen={openFromBriefing}
                      />
                    )}
                    <div className="criticisms-list-top" ref={listTop} />
                    <div className="criticisms-bar">
                      <div
                        className="criticisms-filters"
                        role="group"
                        aria-label="Which criticisms to show"
                        data-tour="criticisms-filters"
                      >
                        {filters.map(([key, label, count]) => (
                          <button
                            key={key}
                            type="button"
                            className={`criticisms-filter${filter === key ? ' on' : ''}`}
                            aria-pressed={filter === key}
                            onClick={() => pickFilter(key)}
                          >
                            {label} <span className="criticisms-filter-count">{count}</span>
                          </button>
                        ))}
                      </div>
                      <div className="criticisms-paging" data-tour="criticisms-pager">
                        <p className="criticisms-range">{rangeLine}</p>
                        <Pager page={shown.page} pages={shown.pages} onGo={goTo} />
                        <PerPage
                          value={perPage}
                          options={PER_PAGE_OPTIONS}
                          onChange={(next) => {
                            setPerPage(next)
                            setPage(1)
                            remember({ perPage: next, page: 1 })
                          }}
                        />
                      </div>
                    </div>
                    <div className="criticisms-list" data-tour="criticisms-list">
                      {shown.items.map(({ criticism, number }, index) => (
                        <CriticismPair
                          key={criticism.name}
                          criticism={criticism}
                          number={number}
                          first={index === 0}
                          lit={pinnedId === criticismDomId(number)}
                          actions={actions}
                          away={full === number}
                          onOpen={() => setFull(number)}
                        />
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="criticisms-empty">{emptyReason(state.card)}</p>
                )}
              </>
            )}
          </div>
        </div>
        {children}
        <ScrollNav
          atTop={atTop}
          thread={thread}
          tool="reviews"
          paperTitle={thread.title}
          topTitle="Back to the top of the criticisms"
          onTop={() => {
            setPinnedId(null)
            const page = surface.current
            if (!page) return
            if (typeof page.scrollTo === 'function') page.scrollTo({ top: 0, behavior: 'smooth' })
            else page.scrollTop = 0
          }}
        />
        {full !== null && criticisms?.[full - 1] && (
          <FullView
            key={full}
            criticism={criticisms[full - 1]}
            number={full}
            actions={actions}
            onClosed={closeFull}
          />
        )}
      </div>
    </div>
  )
}
