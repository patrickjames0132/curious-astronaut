/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Frontier card, stage 1 (v9.90.0): what's new around a paper. The papers
 * that cited it within a window the reader picks (the past week, month,
 * three months or year, or their own dates), from the thread's provider, as
 * a table in the spirit of v0's digest (Patrick, 2026-12-20): sortable
 * columns (date, paper, venue, citations), a search box and two chips, and
 * pages, with a bar over the table that stays in view while you scroll. Sorted
 * by date, the rows fall into sections: this week, last week, then by month.
 * A row's title opens it as its own thread. Only the TL;DRs a provider
 * lacks need a model; without one, the rest works as is.
 *
 * Stage 2 (v9.92.0) widens the field: on Semantic Scholar, the papers S2
 * recommends for the window's newest citers join the table when they fall
 * in the window but don't cite the paper (Patrick, 2026-12-21: same vertical,
 * just no citation). A green dot marks a citer, a hot-pink one a related
 * paper; two chips keep one kind. How many citers are asked is a setting
 * (Settings → Frontier, `relatedFrom.ts`).
 *
 * Stage 3 (v9.95.0) adds the **briefing** over the table (`Briefing.tsx`):
 * the window summarized and grouped into themes, on the reader's word; a
 * theme narrows the table (`FrontierFilter.theme`).
 *
 * Stage 5 (v10.3.0) adds a third tab, **In the news** (`News.tsx`): what
 * the web said in the window about the paper, its field and the briefing's
 * themes, found by the web scout and kept only when dated.
 *
 * Stage 4 (v9.101.0) adds the tabs: **What's new** (all of the above) and **What's
 * still open** (`OpenQuestions.tsx`), the problems the window's papers say
 * they left unsolved. Both share the window controls. Since v10.20.0 What's
 * still open finds them by itself once What's new's papers are in, and the
 * tabs say so: a chevron joins the two, and its tab waits, greyed and
 * spinning, while the papers come; In the news stands apart past a divider.
 *
 * The server sends the whole window once, as light rows; the TL;DRs are
 * fetched a page at a time, when that page is shown, and written by the
 * summarizer where the provider has none.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import {
  fetchFrontier,
  fetchFrontierDetails,
  type FrontierCard,
  type FrontierDetails,
  type FrontierPaper,
  type FrontierQuery,
  type Provider,
} from '../api'
import { useAppDispatch, useAppSelector } from '../store'
import { threadReturnSet, type ThreadRecord } from '../store/explorations'
import { openPaper, showCiterInGraph } from '../store/workspace'
import { openReaderAt } from '../reader/openReaderAt'
import { trackOpening } from '../ui/opening'
import ScrollNav, { useAtTop } from '../tools/ScrollNav'
import { trackBusy, useBusy } from '../tools/busy'
import { useFeatureReady } from '../setup/readiness'
import { Pager, PerPage } from '../ui/Pager'
import PaperLinks, { pdfUrl } from '../ui/PaperLinks'
import {
  DEFAULT_PER_PAGE,
  DEFAULT_SORT,
  NO_FILTER,
  PER_PAGE_OPTIONS,
  filterPapers,
  inWindow,
  nextSort,
  pageOf,
  sectionsOf,
  sortPapers,
  type FrontierFilter,
  type FrontierSort,
  type SortKey,
  type TableSection,
} from './table'
import {
  DEFAULT_WINDOW,
  PRESETS,
  isoDay,
  publishedOn,
  windowDates,
  windowPhrase,
  type FrontierWindow,
  type WindowPreset,
} from './window'
import {
  COLUMN_MIN,
  FILL_COMFORT,
  OPTIONAL_COLUMNS,
  PAPER_MIN,
  clampWidth,
  fills,
  layoutColumns,
  loadAutoSummarize,
  loadColumns,
  saveAutoSummarize,
  saveColumns,
  toggleColumn,
  type ColumnId,
  type ColumnLayout,
  type ColumnSetup,
} from './columns'
import { useRelatedFrom } from './relatedFrom'
import { usePresence } from '../ui/usePresence'
import WorkingDots from '../ui/WorkingDots'
import '../ui/workingRing.css'
import Briefing, { forgetBriefings } from './Briefing'
import News, { forgetNews } from './News'
import { BriefingSkeleton } from '../ui/BriefingPanel'
import { NewsSkeletons, QuestionSkeletons, SkelLines } from './skeletons'
import OpenQuestions, { findOpen, forgetOpenQuestions, type QuoteActions } from './OpenQuestions'
import { NewIcon, NewsIcon, OpenIcon } from './tabIcons'
import './frontier.css'

/** Authors named on a row before "et al.". */
const AUTHORS_SHOWN = 3

/** The providers' names, as the card says them. */
const PROVIDER_NAMES: Record<Provider, string> = {
  s2: 'Semantic Scholar',
  openalex: 'OpenAlex',
}

/** Each column's header: its name, what it sorts by (the TL;DR sorts by
 *  nothing) and what its tooltip says. */
const COLUMN_HEADS: Record<ColumnId, { label: string; key?: SortKey; what?: string }> = {
  date: { label: 'Date', key: 'date', what: 'date' },
  paper: { label: 'Paper', key: 'title', what: 'title' },
  venue: {
    label: 'Venue',
    key: 'venue',
    what: 'venue (the journal or conference it appeared in)',
  },
  cites: { label: 'Cites', key: 'cites', what: 'citations' },
  summary: { label: 'TL;DR' },
}

/**
 * Drag a column header's edge to resize the column, as in a spreadsheet;
 * double-click it for the column's default width. Every column has one,
 * Paper included (Patrick, 2026-12-21). A drag stops where the other
 * columns would be left less than they keep: a fixed column its width, a
 * filling one (Paper, the TL;DR, until dragged) the room it reads
 * comfortably in ({@link FILL_COMFORT}), the same the layout leaves it, so a
 * drag never folds a column away.
 *
 * @param props Component props.
 * @param props.column The column.
 * @param props.label Its name, for screen readers.
 * @param props.onResize Set its width (null: its default); `done` when the drag ends.
 * @returns The handle.
 */
function ResizeHandle({
  column,
  label,
  onResize,
}: {
  column: ColumnId
  label: string
  onResize: (column: ColumnId, width: number | null, done: boolean) => void
}) {
  const start = (event: ReactPointerEvent<HTMLSpanElement>) => {
    event.preventDefault()
    event.stopPropagation()
    const header = event.currentTarget.parentElement
    const table = header?.closest('table')
    if (!header || !table) return
    const startX = event.clientX
    const startWidth = header.getBoundingClientRect().width
    let kept = 0
    table.querySelectorAll<HTMLElement>('thead th[data-column]').forEach((cell) => {
      if (cell === header) return
      const id = cell.dataset.column as ColumnId
      kept +=
        cell.dataset.fill === 'true'
          ? (FILL_COMFORT[id] ?? COLUMN_MIN)
          : cell.getBoundingClientRect().width
    })
    const room = table.getBoundingClientRect().width - kept
    const least = column === 'paper' ? PAPER_MIN : COLUMN_MIN
    let width = startWidth
    const move = (moveEvent: PointerEvent) => {
      width = clampWidth(startWidth + moveEvent.clientX - startX, least, room)
      onResize(column, width, false)
    }
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      document.body.classList.remove('frontier-resizing')
      onResize(column, width, true)
    }
    document.body.classList.add('frontier-resizing')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
  }
  return (
    <span
      className="frontier-resize"
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${label}`}
      title="Drag to resize; double-click for its default width"
      onPointerDown={start}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => {
        event.stopPropagation()
        onResize(column, null, true)
      }}
    />
  )
}

/**
 * The Columns menu in the bar: a checkbox per column to show or hide it,
 * and Reset widths.
 *
 * @param props Component props.
 * @param props.columns The reader's columns.
 * @param props.onToggle Show or hide a column.
 * @param props.onReset Put every width back.
 * @returns The button and, open, its menu.
 */
function ColumnsMenu({
  columns,
  onToggle,
  onReset,
}: {
  columns: ColumnSetup
  onToggle: (column: ColumnId) => void
  onReset: () => void
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (event: PointerEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', away)
      window.removeEventListener('keydown', escape)
    }
  }, [open])
  const resized = Object.keys(columns.widths).length > 0
  // Pops in and out like the app's other popovers (Patrick, 2026-12-21).
  const menu = usePresence(open)
  return (
    <div className="frontier-columns" ref={box} data-tour="frontier-columns">
      <button
        type="button"
        className="frontier-columns-btn"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((shown) => !shown)}
        title="Show or hide columns, or reset their widths"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect
            x="2"
            y="2.5"
            width="12"
            height="11"
            rx="1.5"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path d="M6 2.5v11M10 2.5v11" stroke="currentColor" strokeWidth="1.4" />
        </svg>
        <span className="frontier-columns-label">Columns</span>
      </button>
      {menu.present && (
        <div
          className={`frontier-columns-menu${menu.closing ? ' closing' : ''}`}
          role="group"
          aria-label="Columns"
          onAnimationEnd={menu.onAnimationEnd}
        >
          {OPTIONAL_COLUMNS.map(({ id, label }) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={!columns.hidden.includes(id)}
                onChange={() => onToggle(id)}
              />
              {label}
            </label>
          ))}
          <button type="button" onClick={onReset} disabled={!resized}>
            Reset widths
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * Cards fetched (or being fetched) this session, by provider, paper and
 * window. Module-level so leaving mid-fetch and coming back joins the same
 * request; the server caches the card for a day.
 */
const FETCHED = new Map<string, Promise<FrontierCard>>()

/** The cards that came back this session, by the same key, with what was
 *  asked: what a new window can start from before its own answer comes. */
const RESOLVED = new Map<string, { query: FrontierQuery; card: FrontierCard }>()

/** Summaries fetched this session, by provider and detail id. */
const DETAILS = new Map<string, FrontierDetails>()

/** The rows whose TL;DR is being written now, by the same key. */
const WRITING = new Set<string>()

/** The rows a TL;DR was asked for this session and none came (no model, or
 *  the model failing), by the same key: Auto-summarize doesn't ask again,
 *  and the row's Summarize button says so. */
const UNWRITTEN = new Set<string>()

/**
 * Fetch a card once per session (or again, when asked fresh).
 *
 * @param query What to fetch.
 * @param fresh Skip both caches.
 * @returns The card.
 */
function look(query: FrontierQuery, fresh: boolean): Promise<FrontierCard> {
  const key = [query.provider, query.paper.id, query.since, query.until, query.related_from].join(
    '|',
  )
  const known = FETCHED.get(key)
  if (known && !fresh) return known
  // Held busy for the card home's spinner, since leaving doesn't stop it,
  // and What's new's tab spinner (its own `look:` key, v10.6.0).
  const request = trackBusy(`frontier:${query.paper.id}:look:`, fetchFrontier(query, fresh))
  FETCHED.set(key, request)
  request.then((card) => RESOLVED.set(key, { query, card })).catch(() => {})
  // A failure isn't remembered, so "Try again" asks again.
  request.catch(() => FETCHED.delete(key))
  return request
}

/**
 * What a window can show before its own answer comes, from a card already
 * fetched for the same paper (Patrick, 2026-12-21: why rerun what's already
 * here?). A wider card that listed every citer it counted holds the whole
 * narrower window: cut it down, and it's all there (`'subset'`; the real
 * answer still comes, quietly, for the related papers, which come from the
 * window's own newest citers). Otherwise the widest card inside the new
 * window is a start (`'start'`), shown while the rest is looked for.
 *
 * @param query The window asked for.
 * @returns The card to show meanwhile and how whole it is, or null.
 */
export function headStart(
  query: FrontierQuery,
): { card: FrontierCard; partial: 'subset' | 'start' } | null {
  const same = (asked: FrontierQuery) =>
    asked.provider === query.provider &&
    asked.paper.id === query.paper.id &&
    asked.related_from === query.related_from
  const cut = (card: FrontierCard): FrontierCard => {
    const papers = card.papers.filter((paper) => inWindow(paper, query.since, query.until))
    const related = papers.filter((paper) => paper.relation === 'related').length
    return {
      ...card,
      since: query.since,
      until: query.until,
      total: papers.length - related,
      related_total: related,
      papers,
    }
  }
  let start: FrontierCard | null = null
  for (const { query: asked, card } of RESOLVED.values()) {
    if (!same(asked) || !card.source) continue
    const listedAll =
      card.papers.filter((paper) => paper.relation !== 'related').length >= card.total
    if (asked.since <= query.since && query.until <= asked.until && listedAll)
      return { card: cut(card), partial: 'subset' }
    if (query.since <= asked.since && asked.until <= query.until)
      if (!start || card.papers.length > start.papers.length) start = card
  }
  // A start with nothing in it would read as an empty window; wait instead.
  const begun = start ? cut(start) : null
  return begun && begun.papers.length ? { card: begun, partial: 'start' } : null
}

/** Where the reader was in each paper's card this session. */
/** The card's tabs: the window's papers, what they say is still open
 *  (stage 4, v9.101.0), and what the web said (stage 5, v10.3.0). */
type Tab = 'new' | 'open' | 'news'

/** What a tab's spinner says it's doing. */
const TAB_WORK: Record<Tab, string> = {
  new: 'Writing the briefing',
  open: 'Finding open questions',
  news: 'Searching the web for news',
}

/** Each tab's mark, title and the line under it. */
const TABS: { tab: Tab; icon: () => ReactNode; label: string; hint: string }[] = [
  {
    tab: 'new',
    icon: () => <NewIcon />,
    label: 'What’s new',
    hint: 'The papers that cited this one recently: where the field has taken it since.',
  },
  {
    tab: 'open',
    icon: () => <OpenIcon />,
    label: 'What’s still open',
    hint: 'The problems those papers say they left unsolved, in their own words.',
  },
  {
    tab: 'news',
    icon: () => <NewsIcon />,
    label: 'In the news',
    hint: 'What the web said about this paper and its field in the window: announcements, posts, talks, coverage.',
  },
]

interface Place {
  tab: Tab
  period: FrontierWindow
  sort: FrontierSort
  filter: FrontierFilter
  perPage: number
  page: number
  scrollTop: number
}

const PLACES = new Map<string, Place>()

/** A card's place before the reader has moved anything. */
const START: Place = {
  tab: 'new',
  period: DEFAULT_WINDOW,
  sort: DEFAULT_SORT,
  filter: NO_FILTER,
  perPage: DEFAULT_PER_PAGE,
  page: 1,
  scrollTop: 0,
}

/** Forget every fetched card, summary and place (the tests' isolation). */
export function forgetFrontier() {
  FETCHED.clear()
  RESOLVED.clear()
  DETAILS.clear()
  WRITING.clear()
  UNWRITTEN.clear()
  PLACES.clear()
  forgetBriefings()
  forgetOpenQuestions()
  forgetNews()
}

/**
 * The line over the table: how many papers, when, and from where.
 *
 * @param card The card.
 * @param period Its window.
 * @returns The line.
 */
export function summaryLine(card: FrontierCard, period: FrontierWindow): string {
  const count = `${card.capped ? 'At least ' : ''}${card.total.toLocaleString()}`
  const papers = card.total === 1 ? 'paper' : 'papers'
  const when = windowPhrase(period, card)
  const relatedCount = card.related_total ?? 0
  const related = relatedCount
    ? `, and ${relatedCount.toLocaleString()} related ${relatedCount === 1 ? 'paper' : 'papers'} came out`
    : ''
  const from = card.source ? ` · from ${PROVIDER_NAMES[card.source]}` : ''
  return `${count} ${papers} cited it${related} ${when}${from}`
}

/** A caveat: which one (what a dismissal remembers), and its sentence. */
export interface Caveat {
  id: 'capped' | 'listing' | 'openalex-lag'
  text: string
}

/**
 * The caveats that apply, when there are any: a count that's a lower
 * bound, a list cut short, and OpenAlex's lag on arXiv-only papers.
 *
 * @param card The card.
 * @param arxivSeed Whether the paper is on arXiv.
 * @returns Zero or more caveats.
 */
export function caveats(card: FrontierCard, arxivSeed: boolean): Caveat[] {
  const notes: Caveat[] = []
  if (card.capped)
    notes.push({
      id: 'capped',
      text:
        'Semantic Scholar serves only a paper’s ~9,000 most recently added citers, and this ' +
        'paper has more, so a few in this window may be missing.',
    })
  if (card.total > card.papers.length)
    notes.push({
      id: 'listing',
      text:
        `Listing the newest ${card.papers.length.toLocaleString()}; sorting and search cover ` +
        'those. A shorter window lists them all.',
    })
  if (card.source === 'openalex' && arxivSeed)
    notes.push({
      id: 'openalex-lag',
      text:
        'OpenAlex links citations to arXiv papers late, so the newest may be missing here. ' +
        'Semantic Scholar is usually fuller for them (Settings → Data Sources).',
    })
  return notes
}

/** Where dismissed caveats are remembered, across sessions. */
const DISMISSED_KEY = 'frontier.dismissedCaveats'

/**
 * The caveats closed, as `provider|paper|caveat` keys (v10.5.0, Patrick:
 * not a card to see every time). A caveat stays closed for its paper and
 * provider through window changes and visits; Look again, another
 * provider, or a paper never seen brings it back.
 *
 * @returns The keys.
 */
export function dismissedCaveats(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]')
    return new Set(Array.isArray(stored) ? stored.filter((key) => typeof key === 'string') : [])
  } catch {
    return new Set()
  }
}

/**
 * Remember the caveats closed.
 *
 * @param keys The keys, as `dismissedCaveats` gives them.
 */
function saveDismissed(keys: Set<string>) {
  try {
    localStorage.setItem(DISMISSED_KEY, JSON.stringify([...keys]))
  } catch {
    // Storage full or off: closed for this visit only.
  }
}

/**
 * Bring back every caveat closed for a paper and provider (Look again).
 *
 * @param scope `provider|paper`.
 */
export function reopenCaveats(scope: string) {
  saveDismissed(new Set([...dismissedCaveats()].filter((key) => !key.startsWith(`${scope}|`))))
}

/**
 * The caveats over the card's corner (v10.5.0, Patrick: off the busy line
 * under the header, and closable): a stack of yellow warning cards at the
 * card's bottom right, each with its close. Closed ones stay closed for
 * this paper and provider until Look again (`reopenCaveats`), which also
 * remounts the stack (its `key`) so it reads them anew.
 *
 * @param props Component props.
 * @param props.notes The caveats that apply.
 * @param props.scope `provider|paper`, what a dismissal is remembered for.
 * @returns The stack, or nothing when every caveat is closed.
 */
function Caveats({ notes, scope }: { notes: Caveat[]; scope: string }) {
  const [dismissed, setDismissed] = useState(dismissedCaveats)
  const open = notes.filter((note) => !dismissed.has(`${scope}|${note.id}`))
  if (!open.length) return null
  const close = (note: Caveat) => {
    const next = new Set(dismissedCaveats()).add(`${scope}|${note.id}`)
    saveDismissed(next)
    setDismissed(next)
  }
  return (
    <div className="frontier-caveats">
      {open.map((note) => (
        <p key={note.id} className="frontier-caveat" role="note">
          <WarningIcon />
          <span className="frontier-caveat-text">{note.text}</span>
          <button
            type="button"
            className="frontier-caveat-close"
            onClick={() => close(note)}
            aria-label="Close this note"
            title="Close: it stays closed for this paper until Look again"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path
                d="M2.5 2.5l7 7M9.5 2.5l-7 7"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </p>
      ))}
    </div>
  )
}

/**
 * A caveat's mark: a warning triangle, in the warning ink.
 *
 * @returns The icon.
 */
function WarningIcon() {
  return (
    <svg
      className="frontier-caveat-icon"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  )
}

/**
 * Why a card lists nothing, in a sentence.
 *
 * @param card A card with no papers.
 * @param period Its window.
 * @param provider The thread's provider.
 * @returns The empty state's text.
 */
export function emptyReason(
  card: FrontierCard,
  period: FrontierWindow,
  provider: Provider,
): string {
  if (card.source === null)
    return `${PROVIDER_NAMES[provider]} doesn’t know this paper, so there are no citers to list.`
  return `No paper cited it ${windowPhrase(period, card)}. Try a longer window.`
}

/**
 * A row's authors: the first few, then "et al.".
 *
 * @param authors The comma-joined authors.
 * @returns The short list.
 */
function shortAuthors(authors: string): string {
  const names = authors.split(', ')
  return names.length > AUTHORS_SHOWN
    ? `${names.slice(0, AUTHORS_SHOWN).join(', ')} et al.`
    : authors
}

/** What a row's summary cell shows, and how it asks for a TL;DR. */
interface SummaryState {
  /** The row's summaries; undefined while they load. */
  details?: FrontierDetails
  /** Whether loading the page's summaries failed. */
  failed: boolean
  /** Whether its TL;DR is being written now. */
  writing: boolean
  /** Whether one was asked for and none came. */
  unwritten: boolean
  /** Whether a model is set up to write one. */
  canWrite: boolean
  /** Write its TL;DR now. */
  onSummarize: () => void
}

/**
 * The summary cell: the TL;DR, S2's own or one the summarizer wrote from
 * the abstract (marked with a spark). No abstract behind it (Patrick,
 * 2026-12-21): the row's Abstract button is the paper's own page. A row
 * without a TL;DR gets a **Summarize** button (Patrick: "the auto-summarize
 * implies there should be a manual summarize"), which Auto-summarize
 * presses for every such row on the page.
 *
 * @param props The row's {@link SummaryState}.
 * @returns The cell's contents.
 */
function Summary({
  details,
  failed,
  writing,
  unwritten,
  canWrite,
  onSummarize,
  clamp = false,
}: SummaryState & { clamp?: boolean }) {
  if (!details) return <span className="frontier-quiet">{failed ? '—' : 'Loading…'}</span>
  if (details.tldr) {
    const text = (
      <>
        {details.written && (
          <span
            className="frontier-written"
            title="Written from the abstract by the summarizer"
            aria-label="Written from the abstract:"
          >
            <SparkIcon />
          </span>
        )}
        {details.tldr}
      </>
    )
    return clamp ? (
      <ClampedTldr text={details.tldr}>{text}</ClampedTldr>
    ) : (
      <p className="frontier-tldr">{text}</p>
    )
  }
  if (writing)
    return (
      <span className="frontier-quiet">
        <span className="spin" /> Summarizing…
      </span>
    )
  if (!details.abstract) return <span className="frontier-quiet">No abstract to summarize</span>
  if (!canWrite)
    return (
      <span className="frontier-quiet" title="Set up a model in Settings to have one written">
        No TL;DR
      </span>
    )
  return (
    <button
      type="button"
      className="frontier-summarize"
      onClick={onSummarize}
      title={
        unwritten
          ? 'None came last time: is the model in Settings working? Click to try again'
          : 'Write a TL;DR from its abstract (one model call, kept for good)'
      }
    >
      <SparkIcon />
      Summarize
    </button>
  )
}

/** The lines a folded TL;DR shows before Show more. */
const CLAMP_LINES = 3

/**
 * A folded TL;DR: its first {@link CLAMP_LINES} lines, and Show more /
 * Show fewer only when there's more than that (measured, so a short one
 * gets no button). The height slides between the two, on the same timing
 * as the app's other folds (`--motion-fold`), the cut-off line fading out.
 *
 * @param props Component props.
 * @param props.text The TL;DR, re-measured when it changes.
 * @param props.children The TL;DR as shown (its spark included).
 * @returns The text and, when it's cut, its toggle.
 */
function ClampedTldr({ text, children }: { text: string; children: ReactNode }) {
  const box = useRef<HTMLParagraphElement>(null)
  const [heights, setHeights] = useState<{ cut: number; full: number } | null>(null)
  const [open, setOpen] = useState(false)
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const measure = () => {
      const lineHeight = parseFloat(getComputedStyle(element).lineHeight) || 0
      const cut = Math.ceil(lineHeight * CLAMP_LINES)
      const full = element.scrollHeight
      const next = cut > 0 && full > cut + 1 ? { cut, full } : null
      // Unchanged, keep the same object: the slide resizes it every frame.
      setHeights((known) => (known?.cut === next?.cut && known?.full === next?.full ? known : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [text])
  const clipped = heights !== null && !open
  return (
    <>
      <p
        ref={box}
        className={`frontier-tldr frontier-clamped${clipped ? ' clipped' : ''}`}
        style={heights ? { maxHeight: open ? heights.full : heights.cut } : undefined}
      >
        {children}
      </p>
      {heights && (
        <button
          type="button"
          className="frontier-inline-toggle"
          aria-expanded={open}
          onClick={() => setOpen((shown) => !shown)}
        >
          {open ? 'Show fewer' : 'Show more'} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
        </button>
      )}
    </>
  )
}

/**
 * The summarizer's mark: a four-pointed spark.
 *
 * @returns The icon.
 */
function SparkIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 1.75c.4 2.9 1.35 3.85 4.25 4.25-2.9.4-3.85 1.35-4.25 4.25-.4-2.9-1.35-3.85-4.25-4.25 2.9-.4 3.85-1.35 4.25-4.25Z"
        fill="currentColor"
      />
      <path
        d="M12.5 10.5c.18 1.3.6 1.72 1.9 1.9-1.3.18-1.72.6-1.9 1.9-.18-1.3-.6-1.72-1.9-1.9 1.3-.18 1.72-.6 1.9-1.9Z"
        fill="currentColor"
      />
    </svg>
  )
}

/**
 * One citing paper, as a table row of the columns the layout draws. Its
 * Abstract and PDF buttons sit under the title, and lose their words when
 * the Paper column is narrow. A narrow card folds columns into the Paper
 * cell: Venue, Cites and Date onto one line under the authors, the TL;DR
 * behind Show more.
 *
 * @param props Component props.
 * @param props.paper The citing paper.
 * @param props.layout The columns drawn, and folded.
 * @param props.summary What its summary cell shows.
 * @param props.first Whether it heads the table (the tour's stop).
 * @param props.onOpen Open it as its own thread.
 * @returns The row.
 */
function PaperRow({
  paper,
  layout,
  summary,
  first,
  onOpen,
}: {
  paper: FrontierPaper
  layout: ColumnLayout
  summary: SummaryState
  first: boolean
  onOpen: (paper: FrontierPaper) => void
}) {
  const folded = (column: ColumnId) => layout.folded.includes(column)
  // The folded columns, on one line under the authors.
  const cites = paper.citation_count ?? 0
  const meta = [
    folded('date') ? publishedOn(paper.pub_date, paper.year) : null,
    folded('venue') ? paper.venue : null,
    folded('cites') ? `${cites.toLocaleString()} ${cites === 1 ? 'citation' : 'citations'}` : null,
  ].filter(Boolean)
  const cell = (column: ColumnId) => {
    switch (column) {
      case 'date':
        return (
          <td key={column} className="frontier-date">
            {publishedOn(paper.pub_date, paper.year)}
          </td>
        )
      case 'venue':
        return (
          <td key={column} className="frontier-venue">
            {paper.venue ?? ''}
          </td>
        )
      case 'cites':
        return (
          <td key={column} className={`frontier-cites${paper.citation_count ? '' : ' zero'}`}>
            {paper.citation_count?.toLocaleString() ?? ''}
          </td>
        )
      case 'summary':
        return (
          <td key={column} className="frontier-summary">
            <Summary {...summary} />
          </td>
        )
      case 'paper':
        return (
          <td key={column}>
            <div className="frontier-paper">
              <div className="frontier-title-line">
                <RowDots paper={paper} />
                <button
                  type="button"
                  className="frontier-title"
                  onClick={() => onOpen(paper)}
                  title="Open this paper as its own thread, on its card home"
                >
                  {paper.title}
                </button>
              </div>
              {paper.authors && (
                <p className="frontier-authors" title={paper.authors}>
                  {shortAuthors(paper.authors)}
                </p>
              )}
              {meta.length > 0 && <p className="frontier-inline-venue">{meta.join(' · ')}</p>}
              {(paper.url || pdfUrl(paper)) && (
                <p className="frontier-links">
                  <PaperLinks paper={paper} small />
                </p>
              )}
              {folded('summary') && (
                <div className="frontier-inline-summary">
                  <p className="frontier-subhead">TL;DR</p>
                  <Summary {...summary} clamp />
                </div>
              )}
            </div>
          </td>
        )
    }
  }
  return (
    <tr className="frontier-row" data-tour={first ? 'frontier-first' : undefined}>
      {layout.shown.map(cell)}
    </tr>
  )
}

/**
 * The dots before a row's title, stacked in a fixed order so each kind is
 * always in the same place (Patrick, 2026-12-21): first green for a citer
 * or hot pink for a related paper (its tooltip says how many citers it came
 * from; the pink one is to open the Related Works card, when there is one),
 * then blue when it's on arXiv, then orange (the Citation Graph's survey
 * ring) when it's a survey. The chips wear the same dots, so they're the
 * legend.
 *
 * @param props Component props.
 * @param props.paper The row's paper.
 * @returns The stack.
 */
function RowDots({ paper }: { paper: FrontierPaper }) {
  const related = paper.relation === 'related'
  const count = paper.recommended_by ?? 1
  return (
    <span className="frontier-dots">
      <span
        className={`frontier-dot ${related ? 'related' : 'citer'}`}
        role="img"
        aria-label={related ? 'Related paper' : 'Citer'}
        title={
          related
            ? `Related: doesn’t cite this paper, but Semantic Scholar recommends it for ${count} of its newest citers`
            : 'Cites this paper'
        }
      />
      {paper.arxiv_id && (
        <span className="frontier-dot arxiv" role="img" aria-label="On arXiv" title="On arXiv" />
      )}
      {paper.is_survey && (
        <span
          className="frontier-dot survey"
          role="img"
          aria-label="Survey"
          title="A survey or review, as the data source marks it"
        />
      )}
    </span>
  )
}

/** How wide each column's shimmer runs, by row, so the rows don't line up
 *  like a grid of bricks: in percent of the cell. */
const SKEL_WIDTHS: Record<ColumnId, number[]> = {
  paper: [88, 72, 94, 64, 80, 70, 90, 76],
  date: [70, 64, 70, 58, 70, 64, 70, 58],
  venue: [60, 44, 72, 50, 66, 40, 58, 48],
  cites: [40, 30, 50, 36, 44, 28, 46, 34],
  summary: [96, 84, 90, 78, 92, 86, 80, 94],
}

/**
 * What's still open while the card loads, or waits for the rest of the
 * window: its intro line and three questions' frames, shimmering. It finds
 * them by itself once the papers are in (v10.20.0).
 *
 * @returns The tab's body, loading.
 */
function OpenLoading() {
  return (
    <section className="frontier-open is-waiting" aria-hidden="true">
      <p className="frontier-tab-intro">
        <span className="skel skel-text" style={{ width: '64%' }} />
      </p>
      <QuestionSkeletons />
    </section>
  )
}

/**
 * In the news while the card loads, or waits for the window: its intro
 * line and three news items' frames, shimmering (date and source, title,
 * note), as `News` lays them out.
 *
 * @returns The tab's body, loading.
 */
function NewsLoading() {
  return (
    <section className="frontier-news is-waiting" aria-hidden="true">
      <p className="frontier-tab-intro">
        <span className="skel skel-text" style={{ width: '64%' }} />
      </p>
      <NewsSkeletons />
    </section>
  )
}

/**
 * The card while it looks (v10.5.0, Patrick: not a blank page with a
 * spinner, but the card's parts on screen, filling in): what it's doing in
 * the summary line's place, then the tab's parts. What's new: the briefing
 * bar waiting, the search and chips greyed, the bar, and the table's own
 * header over rows shimmering where the papers will be. What's still open
 * and In the news: their intro line and three cards' frames. In the news
 * isn't here: it never waits on the papers (v10.20.0), so the card draws
 * it under this line, live.
 *
 * @param props Component props.
 * @param props.tab The tab shown.
 * @param props.layout The table's columns as they'll be laid out.
 * @param props.related Whether related papers can come (S2, Related papers
 *        from above 0), so the Citers and Related chips wait with the rest.
 * @param props.paperTitle The paper's title, for the line.
 * @returns The card's body, loading.
 */
function LoadingCard({
  tab,
  layout,
  related,
  paperTitle,
}: {
  tab: Tab
  layout: ColumnLayout
  related: boolean
  paperTitle: string
}) {
  return (
    <>
      {/* Patrick's words (v10.20.0), as the Criticisms card's say it. */}
      <p className="frontier-source frontier-loading" role="status">
        <span className="spin" /> Looking for papers that cite <em>{paperTitle}</em>… this takes
        about a minute. Explore elsewhere meanwhile if you like. It keeps going without you.
      </p>
      {tab === 'open' ? (
        <OpenLoading />
      ) : tab === 'news' ? null : (
        <div className="frontier-waiting" aria-hidden="true">
          <BriefingSkeleton className="frontier-briefing" />
          <div className="frontier-filters">
            <label className="frontier-search">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
                <path
                  d="m10.5 10.5 3 3"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
              <input type="search" disabled placeholder="Search title, author or venue" />
            </label>
            <span className="frontier-chip">
              <span className="frontier-dot arxiv" aria-hidden="true" />
              On arXiv
            </span>
            <span className="frontier-chip">
              <span className="frontier-dot survey" aria-hidden="true" />
              Surveys
            </span>
            {/* The chips the papers will bring, waiting with the rest
                (v10.20.0, Patrick: missing on a first open, they popped
                in when the card came). */}
            {related && (
              <>
                <span className="frontier-chip">
                  <span className="frontier-dot citer" aria-hidden="true" />
                  Citers
                </span>
                <span className="frontier-chip">
                  <span className="frontier-dot related" aria-hidden="true" />
                  Related
                </span>
              </>
            )}
          </div>
          <div className="frontier-bar">
            <p className="frontier-range-line">
              <span className="skel frontier-range-skel" />
            </p>
          </div>
          <table className="frontier-table">
            <thead>
              <tr>
                {layout.shown.map((column) => (
                  <th
                    key={column}
                    scope="col"
                    style={{ width: layout.widths[column] }}
                    className={`frontier-c-${column}${column === 'cites' ? ' frontier-num' : ''}`}
                  >
                    <span className="frontier-head-label">{COLUMN_HEADS[column].label}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SKEL_WIDTHS.paper.map((_, row) => (
                <tr key={row} className="frontier-row-skel">
                  {layout.shown.map((column) => (
                    <td key={column}>
                      <SkelLines
                        widths={
                          column === 'paper' || column === 'summary'
                            ? [SKEL_WIDTHS[column][row], SKEL_WIDTHS[column][(row + 3) % 8] - 24]
                            : [SKEL_WIDTHS[column][row]]
                        }
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/**
 * Render a paper thread's Frontier card.
 *
 * @param props Component props.
 * @param props.thread The active paper thread.
 * @param props.children The shell's floating overlays (loading, errors).
 * @returns The card.
 */
export default function Frontier({
  thread,
  children,
}: {
  thread: ThreadRecord
  children?: ReactNode
}) {
  const dispatch = useAppDispatch()
  const seed = thread.data.graph_ref?.seed
  const paperDetails = thread.paper
  const provider: Provider = thread.data.provider ?? 's2'
  // The thread's hydrated paper, else its graph's seed: what the server reads.
  const id = paperDetails?.id ?? seed?.id
  const arxivId = paperDetails?.arxiv_id ?? seed?.arxiv_id ?? null
  const title = paperDetails?.title ?? seed?.title ?? null
  const url = paperDetails?.url ?? null
  const place = (id && PLACES.get(id)) || START
  const [tab, setTab] = useState<Tab>(place.tab)
  // Bumped by Look again, to bring the closed caveats back.
  const [lookedAgain, setLookedAgain] = useState(0)
  // The controls row's slot for What's still open's and In the news's own
  // Find button (TabAction.tsx), by callback ref so they render into it.
  const [actionSlot, setActionSlot] = useState<HTMLDivElement | null>(null)
  const [period, setPeriod] = useState<FrontierWindow>(place.period)
  const [sort, setSort] = useState<FrontierSort>(place.sort)
  const [filter, setFilter] = useState<FrontierFilter>(place.filter)
  const [perPage, setPerPage] = useState(place.perPage)
  const [page, setPage] = useState(place.page)
  const dates = useMemo(() => windowDates(period), [period])
  const relatedFrom = useRelatedFrom()
  // Each tab's work under way, for a spinner on its label (Patrick,
  // 2026-12-22): What's new's briefing being written, What's still open's
  // questions being found, the news being searched. Each registers in `tools/busy`, which also spins
  // the card home's Frontier card.
  // What's new spins for its look too (a first look, Look again, a new
  // window), not only its briefing (v10.6.0, Patrick).
  const looking = useBusy(id ? `frontier:${id}:look:` : null)
  const briefing = useBusy(id ? `frontier:${id}:briefing:` : null)
  const tabBusy: Record<Tab, boolean> = {
    new: looking || briefing,
    open: useBusy(id ? `frontier:${id}:open:` : null),
    news: useBusy(id ? `frontier:${id}:news:` : null),
  }
  const query = useMemo<FrontierQuery | null>(
    () =>
      id && dates
        ? {
            paper: { id, arxiv_id: arxivId, title, url },
            provider,
            ...dates,
            related_from: relatedFrom,
          }
        : null,
    [id, arxivId, title, url, provider, dates, relatedFrom],
  )
  const [state, setState] = useState<
    | { status: 'loading' }
    | {
        status: 'ready'
        card: FrontierCard
        period: FrontierWindow
        /** Shown from another window's card while this one's comes: all of
         *  it (`subset`), or a start on it (`start`). */
        partial?: 'subset' | 'start'
      }
    | { status: 'error'; message: string }
  >({ status: 'loading' })
  // Bumped when summaries land, so the rows read them from DETAILS.
  const [, setDetailsSeen] = useState(0)
  const [detailsFailed, setDetailsFailed] = useState(false)
  const [detailsAsk, setDetailsAsk] = useState(0)
  const surface = useRef<HTMLDivElement>(null)
  const tableTop = useRef<HTMLDivElement>(null)
  const atTop = useAtTop(surface)

  const [columns, setColumns] = useState<ColumnSetup>(loadColumns)
  const [autoSummarize, setAutoSummarize] = useState(loadAutoSummarize)
  const canWrite = useFeatureReady('tldr')
  // The table's width, which decides what folds (layoutColumns). Null until
  // measured, and where there's no ResizeObserver (taken as wide).
  const inner = useRef<HTMLDivElement>(null)
  const [tableWidth, setTableWidth] = useState<number | null>(null)
  useLayoutEffect(() => {
    const box = inner.current
    if (!box || typeof ResizeObserver === 'undefined') return
    // The table spans the card's content box: its width less the padding.
    const measure = () => {
      const style = getComputedStyle(box)
      setTableWidth(
        box.clientWidth -
          (parseFloat(style.paddingLeft) || 0) -
          (parseFloat(style.paddingRight) || 0),
      )
    }
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    measure()
    return () => observer.disconnect()
  }, [])
  const layout = layoutColumns(columns, tableWidth)
  const summaryWanted = !columns.hidden.includes('summary')
  const changeColumns = (next: ColumnSetup) => {
    setColumns(next)
    saveColumns(next)
  }
  const resize = (column: ColumnId, width: number | null, done: boolean) => {
    setColumns((current) => {
      const widths = { ...current.widths }
      if (width === null) delete widths[column]
      else widths[column] = width
      const next = { ...current, widths }
      if (done) saveColumns(next)
      return next
    })
  }

  const remember = useCallback(
    (change: Partial<Place>) => {
      if (!id) return
      PLACES.set(id, { ...(PLACES.get(id) ?? START), ...change })
    },
    [id],
  )

  const load = useCallback(
    (fresh: boolean) => {
      if (!query) return () => {}
      let cancelled = false
      const asked = period
      const early = fresh ? null : headStart(query)
      setState(
        early
          ? { status: 'ready', card: early.card, period: asked, partial: early.partial }
          : { status: 'loading' },
      )
      look(query, fresh)
        .then((card) => !cancelled && setState({ status: 'ready', card, period: asked }))
        .catch((error: Error) => {
          if (cancelled) return
          // A whole window cut from another card stands on its own; only a
          // start gives way to the error.
          if (early?.partial === 'subset')
            setState({ status: 'ready', card: early.card, period: asked })
          else setState({ status: 'error', message: error.message })
        })
      return () => {
        cancelled = true
      }
    },
    [query, period],
  )
  useEffect(() => load(false), [load])

  const card = state.status === 'ready' ? state.card : null
  // What's still open follows from these papers (v10.20.0, Patrick): it
  // finds its open questions by itself the moment they're all here,
  // whichever tab is showing (a cut from a wider window when it can).
  const openReady = useFeatureReady('open')
  const papersIn = state.status === 'ready' && !state.partial && state.card.papers.length > 0
  useEffect(() => {
    if (papersIn && openReady && query) findOpen(query)
  }, [papersIn, openReady, query])
  // While the papers come, What's still open waits on them.
  const openWaiting = state.status === 'loading' || (state.status === 'ready' && !!state.partial)
  const today = isoDay(new Date())
  const listed = useMemo(
    () => (card ? sortPapers(filterPapers(card.papers, filter), sort) : []),
    [card, filter, sort],
  )
  const shown = pageOf(listed, page, perPage)
  const sections: TableSection[] =
    sort.key === 'date'
      ? sectionsOf(shown, listed, today)
      : [{ id: 'all', label: '', total: listed.length, continued: false, rows: shown.rows }]
  const source = card?.source ?? null

  // The summaries for the rows on this page, in two steps (Patrick,
  // 2026-12-21: the whole page saying "Summarizing…" read as summarizing
  // everything). First what's there already, S2's own and those written
  // before, at once; then, with Auto-summarize on, only the rows still
  // missing one wait on the model. None while the TL;DR column is hidden.
  const keyOf = useCallback((detailId: string) => `${source}|${detailId}`, [source])
  const pageIds = shown.rows.map((paper) => paper.detail_id ?? '').join('|')
  useEffect(() => {
    if (!source || !pageIds || !summaryWanted) return
    const wanted = pageIds
      .split('|')
      .filter((detailId) => detailId && !DETAILS.has(keyOf(detailId)))
    if (!wanted.length) return
    const controller = new AbortController()
    setDetailsFailed(false)
    fetchFrontierDetails(source, wanted, false, controller.signal)
      .then((found) => {
        for (const detailId of wanted)
          DETAILS.set(keyOf(detailId), found[detailId] ?? { tldr: null, abstract: null })
        setDetailsSeen((count) => count + 1)
      })
      .catch((error: Error) => {
        if (error.name !== 'AbortError') setDetailsFailed(true)
      })
    return () => controller.abort()
  }, [source, pageIds, detailsAsk, summaryWanted, keyOf])

  /** Have the summarizer write these rows' TL;DRs. Not cancelled by moving
   *  on: what it writes is kept, here and on the server. */
  const summarize = useCallback(
    (detailIds: string[]) => {
      if (!source || !detailIds.length) return
      for (const detailId of detailIds) {
        WRITING.add(keyOf(detailId))
        UNWRITTEN.delete(keyOf(detailId))
      }
      setDetailsSeen((count) => count + 1)
      fetchFrontierDetails(source, detailIds, true)
        .then((found) => {
          for (const detailId of detailIds) {
            const details = found[detailId]
            if (details) DETAILS.set(keyOf(detailId), details)
            if (!details?.tldr) UNWRITTEN.add(keyOf(detailId))
          }
        })
        .catch(() => detailIds.forEach((detailId) => UNWRITTEN.add(keyOf(detailId))))
        .finally(() => {
          detailIds.forEach((detailId) => WRITING.delete(keyOf(detailId)))
          setDetailsSeen((count) => count + 1)
        })
    },
    [source, keyOf],
  )

  // Auto-summarize: every row on the page with an abstract and no TL;DR,
  // once a session (a row none came for keeps its button instead).
  const missing = shown.rows
    .map((paper) => paper.detail_id ?? '')
    .filter((detailId) => {
      if (!detailId) return false
      const details = DETAILS.get(keyOf(detailId))
      const key = keyOf(detailId)
      return (
        !!details && !details.tldr && !!details.abstract && !WRITING.has(key) && !UNWRITTEN.has(key)
      )
    })
    .join('|')
  useEffect(() => {
    if (autoSummarize && canWrite && summaryWanted && missing) summarize(missing.split('|'))
  }, [autoSummarize, canWrite, summaryWanted, missing, summarize])

  // Back where the reader left off, once the table is on the page.
  const ready = state.status === 'ready'
  useLayoutEffect(() => {
    const top = id ? PLACES.get(id)?.scrollTop : undefined
    if (ready && top && surface.current) surface.current.scrollTop = top
  }, [ready, id])

  /** Bring the table's top back into view, when it's scrolled past. */
  const toTableTop = () => {
    const scroller = surface.current
    const top = tableTop.current
    if (!scroller || !top) return
    const above = top.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    if (above < 0) scroller.scrollTop += above
  }

  const goTo = (next: number) => {
    setPage(next)
    remember({ page: next })
    toTableTop()
  }
  const pick = (preset: WindowPreset) => {
    // Custom starts from the dates on screen, so there's something to edit.
    const next: FrontierWindow =
      preset === 'custom' ? { preset, ...(dates ?? windowDates(DEFAULT_WINDOW)) } : { preset }
    setDraft({})
    setPeriod(next)
    setPage(1)
    remember({ period: next, page: 1, scrollTop: 0 })
    leaveTheme()
  }
  // A theme is the old window's papers; a new window drops it.
  const leaveTheme = () => {
    if (!filter.theme) return
    const next = { ...filter, theme: null }
    setFilter(next)
    remember({ filter: next })
  }
  // Custom dates are a draft until Search (Patrick, 2026-12-21: change both
  // dates without a search starting on each).
  const [draft, setDraft] = useState<{ since?: string; until?: string }>({})
  const draftSince = draft.since ?? period.since ?? ''
  const draftUntil = draft.until ?? period.until ?? ''
  const draftValid = Boolean(draftSince && draftUntil && draftSince <= draftUntil)
  const draftChanged = draftSince !== period.since || draftUntil !== period.until
  const search = () => {
    if (!draftValid || !draftChanged) return
    const next: FrontierWindow = { preset: 'custom', since: draftSince, until: draftUntil }
    setDraft({})
    setPeriod(next)
    setPage(1)
    remember({ period: next, page: 1 })
    leaveTheme()
  }
  const sortBy = (key: SortKey) => {
    const next = nextSort(sort, key)
    setSort(next)
    setPage(1)
    remember({ sort: next, page: 1 })
  }
  const narrow = (change: Partial<FrontierFilter>) => {
    const next = { ...filter, ...change }
    setFilter(next)
    setPage(1)
    remember({ filter: next, page: 1 })
  }
  const onOpen = useCallback(
    (citer: FrontierPaper) => {
      // An arXiv id opens under any provider; otherwise the id is the
      // answering provider's own.
      void dispatch(
        citer.arxiv_id
          ? openPaper({ seed: citer.arxiv_id, provider })
          : openPaper({ seed: citer.id, provider: source ?? provider }),
      )
    },
    [dispatch, provider, source],
  )
  // The open questions' quotes, as the Criticisms card's (v9.106.0):
  // Show in Citation Graph and Open in Reader.
  const graph = useAppSelector((state) => state.workspace.graph)
  const discovered = useAppSelector((state) => state.workspace.discoveredNodes)
  const drawn = useCallback(
    (paper: FrontierPaper) =>
      graph
        ? [...graph.nodes, ...discovered].some(
            (node) =>
              node.id === paper.id || (!!paper.arxiv_id && node.arxiv_id === paper.arxiv_id),
          )
        : undefined,
    [graph, discovered],
  )
  const threadId = thread.id
  const quoteActions = useMemo<QuoteActions>(
    () => ({
      onOpen,
      // A citer can always be placed, among the papers citing this one; a
      // related paper only where the graph already draws it, since it
      // doesn't cite this one (an edge to it would say it did).
      canShow: (paper) => paper.relation === 'citer' || drawn(paper) === true,
      showTitle: (paper) =>
        paper.relation === 'related' && drawn(paper) !== true
          ? 'Not in this paper’s Citation Graph: a related paper, which doesn’t cite it'
          : drawn(paper) === false
            ? 'Add this paper to this paper’s Citation Graph, among the papers citing it, and show it there'
            : 'Show this paper in this paper’s Citation Graph',
      onShow: (paper) => {
        // The Citation Graph then offers the way back here.
        dispatch(threadReturnSet({ id: threadId, returnTo: { tool: 'frontier', from: 'graph' } }))
        void dispatch(
          showCiterInGraph({
            id: paper.id,
            arxiv_id: paper.arxiv_id,
            title: paper.title || '(untitled)',
            authors: paper.authors,
            year: paper.year,
            citation_count: paper.citation_count,
            url: paper.url,
            abstract: null,
            rels: ['citation'],
            is_seed: false,
          }),
        )
      },
      onRead: (paper, quote) => {
        // The id as onOpen picks it, then the Reader, at the quote;
        // "Opening …" in the corner meanwhile, in the card's green (v10.21.0).
        void trackOpening(
          `“${paper.title}”`,
          'var(--frontier-ink)',
          dispatch(
            openReaderAt(
              paper.arxiv_id
                ? { seed: paper.arxiv_id, provider, quote }
                : { seed: paper.id, provider: source ?? provider, quote },
            ),
          ),
        )
      },
    }),
    [dispatch, drawn, onOpen, provider, source, threadId],
  )

  const narrowed = card ? listed.length !== card.papers.length : false
  // Auto-summarize, in the TL;DR's header, or the Paper's when the TL;DR
  // folds under the title on a narrow card (Patrick, 2026-12-21: it's the
  // TL;DR column's switch, so it lives with it).
  const autoSwitch = (
    <label
      className="frontier-auto"
      data-tour="frontier-auto"
      title={
        canWrite
          ? 'Write a TL;DR for every paper on this page that has none (a model call each, once per paper, kept for good). Off, each such paper has a Summarize button instead.'
          : 'Set up a model in Settings to have TL;DRs written'
      }
    >
      <input
        type="checkbox"
        role="switch"
        disabled={!canWrite}
        checked={autoSummarize && canWrite}
        onChange={(event) => {
          setAutoSummarize(event.target.checked)
          saveAutoSummarize(event.target.checked)
        }}
      />
      <span className="frontier-switch" aria-hidden="true" />
      <span className="frontier-auto-text">Auto-summarize</span>
    </label>
  )
  const rangeLine = listed.length
    ? `Showing ${(shown.first + 1).toLocaleString()}–${(shown.first + shown.rows.length).toLocaleString()} of ${listed.length.toLocaleString()}`
    : 'Nothing to show'

  return (
    <div className="frontier" data-tour="frontier">
      <div className="frontier-main">
        <div
          className="frontier-page"
          ref={surface}
          onScroll={(event) => remember({ scrollTop: event.currentTarget.scrollTop })}
        >
          <div className="frontier-inner" ref={inner}>
            <header className="frontier-head">
              <p className="frontier-kicker">Frontier</p>
              <h1>{TABS.find((entry) => entry.tab === tab)!.label}</h1>
              <p className="frontier-paper-title">{title ?? thread.title}</p>
              <p className="frontier-hint">{TABS.find((entry) => entry.tab === tab)!.hint}</p>
            </header>
            <div
              className="frontier-tabs"
              role="tablist"
              aria-label="Frontier"
              data-tour="frontier-tabs"
            >
              {/* What's still open follows from What's new's papers, so the
                  two are joined by a chevron; In the news stands apart,
                  past a divider (v10.20.0, Patrick). */}
              {TABS.map((entry) => {
                const waiting = entry.tab === 'open' && openWaiting
                return (
                  <Fragment key={entry.tab}>
                    {entry.tab === 'open' && (
                      <span className="frontier-tab-follows" aria-hidden="true">
                        ›
                      </span>
                    )}
                    {entry.tab === 'news' && (
                      <span className="frontier-tab-divider" aria-hidden="true" />
                    )}
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === entry.tab}
                      className={`frontier-tab${tab === entry.tab ? ' active' : ''}${waiting ? ' waiting' : ''}`}
                      title={
                        waiting
                          ? 'Waiting for What’s new’s papers: the open questions are found from them'
                          : entry.tab === 'open'
                            ? 'What’s still open: found from What’s new’s papers'
                            : entry.label
                      }
                      onClick={() => {
                        setTab(entry.tab)
                        remember({ tab: entry.tab })
                      }}
                    >
                      {entry.icon()}
                      <span className="frontier-tab-label">{entry.label}</span>
                      {(tabBusy[entry.tab] || waiting) && (
                        <span
                          className="spin frontier-tab-spin"
                          role="status"
                          aria-label={
                            waiting
                              ? 'Waiting for What’s new’s papers'
                              : entry.tab === 'new' && looking
                                ? 'Looking for papers that cite it'
                                : TAB_WORK[entry.tab]
                          }
                        />
                      )}
                    </button>
                  </Fragment>
                )
              })}
            </div>
            <div className="frontier-controls">
              <div className="frontier-window" data-tour="frontier-window">
                <div className="frontier-pills" role="group" aria-label="Time window">
                  {PRESETS.map(({ preset, label }) => (
                    <button
                      key={preset}
                      type="button"
                      className="frontier-pill"
                      aria-pressed={period.preset === preset}
                      onClick={() => pick(preset)}
                      title={
                        preset === 'custom'
                          ? 'Pick your own dates'
                          : `Papers that cited it in the ${label.toLowerCase()}`
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {/* On a narrow card the pills fold into this (Patrick, 2026-12-21:
                  the wrapped pills were clutter); CSS shows one or the other. */}
                <span className="frontier-select frontier-window-select">
                  <select
                    aria-label="Window"
                    value={period.preset}
                    onChange={(event) => pick(event.target.value as WindowPreset)}
                  >
                    {PRESETS.map(({ preset, label }) => (
                      <option key={preset} value={preset}>
                        {label}
                      </option>
                    ))}
                  </select>
                </span>
              </div>
              {/* One button here per tab (Patrick, 2026-12-22): What's new has
                  Look again, which re-asks the provider for the window's
                  papers; the other two portal their own Find button into
                  this slot (TabAction.tsx). */}
              {tab !== 'new' && <div className="frontier-tab-action" ref={setActionSlot} />}
              {/* Looking (a first look, Look again, a new window): Look
                  again's place says so, wearing the working ring, as the
                  Find pills do (v10.6.0, Patrick). */}
              {tab === 'new' && dates && state.status === 'loading' && (
                <span
                  className="frontier-again frontier-working working-ring"
                  aria-hidden="true"
                  title="Looking for papers that cite it"
                >
                  <span className="spin" />
                  <span className="frontier-again-label">
                    Looking
                    <WorkingDots />
                  </span>
                </span>
              )}
              {card && card.source !== null && tab === 'new' && (
                <button
                  type="button"
                  className="frontier-again"
                  data-tour="frontier-again"
                  onClick={() => {
                    if (id) reopenCaveats(`${provider}|${id}`)
                    setLookedAgain((count) => count + 1)
                    load(true)
                  }}
                  aria-label="Look again"
                  title="Look again: ask the provider anew instead of using today’s saved list"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path
                      d="M2.75 8a5.25 5.25 0 1 0 1.6-3.77M2.5 2.25v2.5H5"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="frontier-again-label">Look again</span>
                </button>
              )}
            </div>
            {period.preset === 'custom' && (
              <form
                className="frontier-range"
                data-tour="frontier-range"
                onSubmit={(event) => {
                  event.preventDefault()
                  search()
                }}
              >
                <label>
                  From
                  <input
                    type="date"
                    value={draftSince}
                    max={draftUntil || today}
                    onChange={(event) => setDraft({ ...draft, since: event.target.value })}
                  />
                </label>
                <label>
                  To
                  <input
                    type="date"
                    value={draftUntil}
                    min={draftSince}
                    max={today}
                    onChange={(event) => setDraft({ ...draft, until: event.target.value })}
                  />
                </label>
                <button
                  type="submit"
                  className="frontier-search-dates"
                  disabled={!draftValid || !draftChanged}
                  title={
                    draftChanged
                      ? 'Look for papers between these dates'
                      : 'Change a date, then search'
                  }
                >
                  Search
                </button>
                {!draftValid && (
                  <span className="frontier-range-hint">Pick a start before the end.</span>
                )}
              </form>
            )}
            {!dates ? null : state.status === 'loading' ? (
              <LoadingCard
                tab={tab}
                layout={layout}
                related={provider === 's2' && relatedFrom > 0}
                paperTitle={title ?? thread.title}
              />
            ) : state.status === 'error' ? (
              <p className="frontier-error">
                {state.message}{' '}
                <button type="button" onClick={() => load(true)}>
                  Try again
                </button>
              </p>
            ) : (
              card &&
              (card.papers.length === 0 ? (
                <p className="frontier-empty">{emptyReason(card, state.period, provider)}</p>
              ) : (
                <>
                  <p className="frontier-source" data-tour="frontier-source">
                    {summaryLine(card, state.period)}
                  </p>
                  {state.partial === 'start' && (
                    <p className="frontier-loading frontier-filling">
                      <span className="spin" /> These are the ones already found; looking for the
                      rest of the window…
                    </p>
                  )}
                  {tab === 'open' &&
                    (query && state.partial !== 'start' ? (
                      <OpenQuestions
                        query={query}
                        papers={card.papers}
                        actions={quoteActions}
                        slot={actionSlot}
                      />
                    ) : (
                      // The rest of the window first: the tab's parts,
                      // waiting, as the card's own loading shows them.
                      <OpenLoading />
                    ))}
                  {tab === 'new' && (
                    <>
                      {query && state.partial !== 'start' && (
                        <Briefing
                          query={query}
                          papers={card.papers}
                          theme={filter.theme?.label ?? null}
                          onTheme={(theme) =>
                            narrow({
                              theme: theme ? { label: theme.label, ids: theme.paper_ids } : null,
                            })
                          }
                          onOpen={onOpen}
                        />
                      )}
                      <div className="frontier-filters" data-tour="frontier-search">
                        <label className="frontier-search">
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 16 16"
                            fill="none"
                            aria-hidden="true"
                          >
                            <circle
                              cx="7"
                              cy="7"
                              r="4.75"
                              stroke="currentColor"
                              strokeWidth="1.5"
                            />
                            <path
                              d="m10.5 10.5 3 3"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                            />
                          </svg>
                          <input
                            type="search"
                            value={filter.query}
                            onChange={(event) => narrow({ query: event.target.value })}
                            placeholder="Search title, author or venue"
                            aria-label="Search these papers"
                          />
                          {narrowed && (
                            <span className="frontier-count">
                              {listed.length.toLocaleString()} of{' '}
                              {card.papers.length.toLocaleString()}
                            </span>
                          )}
                        </label>
                        <button
                          type="button"
                          className="frontier-chip"
                          aria-pressed={filter.arxivOnly}
                          onClick={() => narrow({ arxivOnly: !filter.arxivOnly })}
                          title="Only the papers on arXiv"
                        >
                          <span className="frontier-dot arxiv" aria-hidden="true" />
                          On arXiv
                        </button>
                        <button
                          type="button"
                          className="frontier-chip"
                          aria-pressed={filter.surveysOnly}
                          onClick={() => narrow({ surveysOnly: !filter.surveysOnly })}
                          title="Only the surveys and reviews, where the data source marks them"
                        >
                          <span className="frontier-dot survey" aria-hidden="true" />
                          Surveys
                        </button>
                        {(card.related_total ?? 0) > 0 && (
                          <>
                            <button
                              type="button"
                              className="frontier-chip"
                              aria-pressed={filter.relation === 'citer'}
                              onClick={() =>
                                narrow({ relation: filter.relation === 'citer' ? 'all' : 'citer' })
                              }
                              title="Only the papers that cite this one"
                            >
                              <span className="frontier-dot citer" aria-hidden="true" />
                              Citers
                            </button>
                            <button
                              type="button"
                              className="frontier-chip"
                              aria-pressed={filter.relation === 'related'}
                              onClick={() =>
                                narrow({
                                  relation: filter.relation === 'related' ? 'all' : 'related',
                                })
                              }
                              title="Only the related papers: recommended for its newest citers, without citing it"
                            >
                              <span className="frontier-dot related" aria-hidden="true" />
                              Related
                            </button>
                          </>
                        )}
                        {filter.theme && (
                          <button
                            type="button"
                            className="frontier-chip frontier-theme-on"
                            aria-pressed="true"
                            onClick={() => narrow({ theme: null })}
                            aria-label={`Clear theme: ${filter.theme.label}`}
                            title="The briefing's theme the table is narrowed to: click to show every paper again"
                          >
                            <span className="frontier-theme-label">{filter.theme.label}</span>
                            <span className="frontier-theme-clear" aria-hidden="true">
                              ×
                            </span>
                          </button>
                        )}
                      </div>
                      <div className="frontier-table-top" ref={tableTop} />
                      <div className="frontier-bar" data-tour="frontier-pager">
                        <p className="frontier-range-line">{rangeLine}</p>
                        <div className="frontier-paging">
                          <ColumnsMenu
                            columns={columns}
                            onToggle={(column) => changeColumns(toggleColumn(columns, column))}
                            onReset={() => changeColumns({ ...columns, widths: {} })}
                          />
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
                      <table className="frontier-table" data-tour="frontier-list">
                        <thead data-tour="frontier-sort">
                          <tr>
                            {layout.shown.map((column) => {
                              const { label, key, what } = COLUMN_HEADS[column]
                              const active = key !== undefined && sort.key === key
                              const filling = fills(layout.widths, column)
                              return (
                                <th
                                  key={column}
                                  scope="col"
                                  data-column={column}
                                  data-fill={filling ? 'true' : undefined}
                                  style={{ width: layout.widths[column] }}
                                  className={`frontier-c-${column}${column === 'cites' ? ' frontier-num' : ''}`}
                                  aria-sort={
                                    key === undefined
                                      ? undefined
                                      : active
                                        ? sort.dir === 'desc'
                                          ? 'descending'
                                          : 'ascending'
                                        : 'none'
                                  }
                                >
                                  {(column === 'summary' ||
                                    (column === 'paper' && layout.folded.includes('summary'))) && (
                                    <span className="frontier-head-auto">{autoSwitch}</span>
                                  )}
                                  {key === undefined ? (
                                    <span className="frontier-head-label">{label}</span>
                                  ) : (
                                    <button
                                      type="button"
                                      className={`frontier-sort${active ? ' active' : ''}`}
                                      onClick={() => sortBy(key)}
                                      title={`Sort by ${what}${active ? '; click again to reverse' : ''}`}
                                    >
                                      {label}
                                      <span className="frontier-arrow" aria-hidden="true">
                                        {active ? (sort.dir === 'desc' ? '▾' : '▴') : ''}
                                      </span>
                                    </button>
                                  )}
                                  <ResizeHandle column={column} label={label} onResize={resize} />
                                </th>
                              )
                            })}
                          </tr>
                        </thead>
                        {sections.map((section, sectionIndex) => (
                          <tbody key={`${section.id}:${sectionIndex}`}>
                            {section.label && (
                              <tr className="frontier-section">
                                <th colSpan={layout.shown.length} scope="rowgroup">
                                  {section.label}
                                  {section.continued ? ' (continued)' : ''}
                                  <span>
                                    {section.total.toLocaleString()}{' '}
                                    {section.total === 1 ? 'paper' : 'papers'}
                                  </span>
                                </th>
                              </tr>
                            )}
                            {section.rows.map((paper, rowIndex) => (
                              <PaperRow
                                key={paper.id}
                                paper={paper}
                                layout={layout}
                                summary={{
                                  details:
                                    source && paper.detail_id
                                      ? DETAILS.get(keyOf(paper.detail_id))
                                      : { tldr: null, abstract: null },
                                  failed: detailsFailed,
                                  writing: !!paper.detail_id && WRITING.has(keyOf(paper.detail_id)),
                                  unwritten:
                                    !!paper.detail_id && UNWRITTEN.has(keyOf(paper.detail_id)),
                                  canWrite,
                                  onSummarize: () =>
                                    paper.detail_id && summarize([paper.detail_id]),
                                }}
                                first={sectionIndex === 0 && rowIndex === 0}
                                onOpen={onOpen}
                              />
                            ))}
                          </tbody>
                        ))}
                      </table>
                      {listed.length === 0 && (
                        <p className="frontier-empty">
                          No paper in this window matches the search.
                        </p>
                      )}
                      {detailsFailed && (
                        <p className="frontier-error">
                          The summaries didn’t load.{' '}
                          <button type="button" onClick={() => setDetailsAsk((count) => count + 1)}>
                            Try again
                          </button>
                        </p>
                      )}
                    </>
                  )}
                </>
              ))
            )}
            {/* In the news never waits on the papers (v10.20.0, Patrick):
                under whatever the window's line says (looking, the count,
                none, an error), it's live from the start. */}
            {dates &&
              tab === 'news' &&
              (query ? <News query={query} slot={actionSlot} /> : <NewsLoading />)}
          </div>
        </div>
        {children}
        {card && id && (
          <Caveats
            key={`${provider}|${id}|${lookedAgain}`}
            notes={caveats(card, !!arxivId)}
            scope={`${provider}|${id}`}
          />
        )}
        <ScrollNav
          atTop={atTop}
          thread={thread}
          tool="frontier"
          paperTitle={thread.title}
          topTitle={
            tab === 'open'
              ? 'Back to the top of what’s still open'
              : tab === 'news'
                ? 'Back to the top of the news'
                : 'Back to the top of what’s new'
          }
          onTop={() => {
            const page = surface.current
            if (!page) return
            if (typeof page.scrollTo === 'function') page.scrollTo({ top: 0, behavior: 'smooth' })
            else page.scrollTop = 0
          }}
        />
      </div>
    </div>
  )
}
