/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The items behind a count (v9.33.0). A trace chip's "6 new" / "5 pages" /
 * "3 passages" and the answer's "grounded in 4 papers + 4 web pages" used to
 * be numbers the reader took on trust; each is now a toggle that folds open,
 * in place, the list it was counting — papers, library sources, web pages —
 * every one of them clickable.
 *
 * A paper opens the way its inline `[n]` would: spotlit on the graph when
 * the turn had one, else seeded as a thread of its own. A library source
 * opens in the library's viewer at its first page, as an `[Sn]` does; a web
 * page opens in a new tab. Every click stops at the item, because the bubble
 * around it re-lights the answer's papers on a click of its own.
 *
 * **A source search's passages are listed one by one** (v9.61.0, Patrick),
 * under their source's title: the page and the passage's opening words,
 * each opening the viewer at its page with the passage lit in red. The
 * title still opens the source at its first passage's page. Saves from
 * before the passages travelled list the title alone, as they did.
 *
 * **The grounding line's sources list the pages the answer cites**
 * (v9.62.0, Patrick): one row per cited page, carrying the passages the
 * turn's searches found there (`withCitedPassages`), lit the same way; a
 * cited page none of them sat on is a row of its page alone, opening there.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { ReactNode } from 'react'
import type {
  FoundLesson,
  FoundPage,
  FoundPaper,
  FoundPassage,
  FoundSource,
  Provider,
  SourceRef,
  TraceEvent,
} from '../../api'
import { requestSourceOpen } from '../../library/sourceRequest'
import Fold from '../../ui/Fold'

/** What the lists need from the turn to make their items open something. */
export interface FoundActions {
  /** Open a paper: a spotlight, a new thread, or its page. `refProvider`
   *  is the backend that minted its id, when the step recorded one. */
  onPaper?: (paper: FoundPaper, refProvider?: Provider) => void
  /** Open a paper from a read chip (v9.91.0): "full text" to its Reader,
   *  "summary" to its cards, the abstract. Without it the chip opens the
   *  paper as `onPaper` does. */
  onRead?: (paper: FoundPaper, detail: 'full' | 'summary', refProvider?: Provider) => void
  /** The backend the list's papers came from, passed on to `onPaper`. */
  provider?: Provider
  /** The turn's `[Sn]` index, for a source to open through. */
  sourceRefs?: Record<string, SourceRef>
  /** Open one of the course's lessons, by node id (v9.71.0): a lesson
   *  step's link, on the course's own answers. */
  onConcept?: (nodeId: string) => void
}

/**
 * The count, as a toggle: a caret and the words, underlined under the pointer
 * so it reads as the thing a click hits rather than the bubble around it.
 *
 * @param props Component props.
 * @param props.open     Whether its list is showing.
 * @param props.onToggle Fold it open or shut.
 * @param props.children The count's words.
 * @returns The toggle button.
 */
export function FoundToggle({
  open,
  onToggle,
  children,
}: {
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className="found-toggle"
      aria-expanded={open}
      title={open ? 'Hide these' : 'Show what this found'}
      onClick={(event) => {
        event.stopPropagation()
        onToggle()
      }}
    >
      <span className={`found-caret${open ? ' open' : ''}`} aria-hidden="true">
        ▸
      </span>
      {children}
    </button>
  )
}

/**
 * Pages as the list shows them: `p.12`, `pp.12, 40`.
 *
 * @param pages The pages, ascending.
 * @returns The words, or empty for none.
 */
function pageWords(pages: number[] | undefined): string {
  if (!pages?.length) return ''
  return `${pages.length > 1 ? 'pp.' : 'p.'}${pages.join(', ')}`
}

/**
 * One paper, opening the way its `[n]` would.
 *
 * @returns The paper's row.
 */
function PaperRow({
  paper,
  onPaper,
  provider,
}: {
  paper: FoundPaper
  onPaper?: FoundActions['onPaper']
  provider?: Provider
}) {
  const words = (
    <>
      {paper.idx ? <span className="found-idx">[{paper.idx}]</span> : null}
      {paper.title}
      {paper.year ? <span className="found-meta"> ({paper.year})</span> : null}
    </>
  )
  if (!onPaper) return <li className="found-item">{words}</li>
  return (
    <li className="found-item">
      <button
        type="button"
        className="found-link"
        title={`Open ${paper.title}`}
        onClick={(event) => {
          event.stopPropagation()
          onPaper(paper, provider)
        }}
      >
        {words}
      </button>
    </li>
  )
}

/**
 * The passages a turn's source searches found, by the `[Sn]` index of their
 * source, so an answer's `[Sn, p.N]` can light what it cites (v9.61.0).
 *
 * @param trace The turn's steps.
 * @returns Each source's passages, keyed by its index as a string; empty
 *          when no search carried any (an old save, or none ran).
 */
export function passagesBySource(trace: TraceEvent[] | undefined): Record<string, FoundPassage[]> {
  const bySource: Record<string, FoundPassage[]> = {}
  for (const step of trace ?? []) {
    if (step.action !== 'search_sources') continue
    for (const found of step.sources ?? []) {
      if (found.source == null || !found.hits?.length) continue
      const key = String(found.source)
      const known = bySource[key] ?? []
      // Two searches can return the same passage: it's listed once.
      const fresh = found.hits.filter(
        (hit) => !known.some((seen) => seen.page === hit.page && seen.text === hit.text),
      )
      bySource[key] = [...known, ...fresh]
    }
  }
  return bySource
}

/**
 * The grounding line's cited sources with the passages behind their cited
 * pages (v9.62.0): each page's passages from the turn's searches, or the
 * page alone (empty text) when none of them sat on it. A source cited with
 * no page, or a save from before the pages came along, is left as it is.
 *
 * @param sources The cited sources, each with the pages the answer cites.
 * @param bySource The turn's passages by source (`passagesBySource`).
 * @returns The sources, each with its `hits` to list.
 */
export function withCitedPassages(
  sources: FoundSource[],
  bySource: Record<string, FoundPassage[]>,
): FoundSource[] {
  return sources.map((found) => {
    if (!found.pages?.length || found.source == null) return found
    const known = bySource[String(found.source)] ?? []
    const hits = found.pages.flatMap((page) => {
      const there = known.filter((passage) => passage.page === page)
      return there.length ? there : [{ page, text: '' }]
    })
    return { ...found, hits }
  })
}

/** How much of a passage its row shows before the ellipsis, and its tooltip. */
const PASSAGE_TIP = 320

/**
 * A passage's words on one line: its whitespace (a PDF's line breaks)
 * collapsed.
 *
 * @param text The passage.
 * @returns The words.
 */
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

/**
 * One passage of a source, opening the viewer at its page with it lit (a
 * stored PDF), or the source's web page (a URL source, which has no pages to
 * light on).
 *
 * @returns The passage's row.
 */
function PassageRow({ passage, sourceRef }: { passage: FoundPassage; sourceRef?: SourceRef }) {
  const words = oneLine(passage.text)
  const page = passage.page ?? undefined
  // No words: a cited page none of the turn's passages sat on, its page alone.
  const label = (
    <>
      {page ? <span className="found-passage-page">p.{page}</span> : null}
      {words ? <span className="found-passage-text">“{words}”</span> : null}
    </>
  )
  const href = sourceRef?.pdf
    ? `/api/sources/${encodeURIComponent(sourceRef.source_id)}/pdf${page ? `#page=${page}` : ''}`
    : sourceRef?.url
  const tip = words.length > PASSAGE_TIP ? `${words.slice(0, PASSAGE_TIP)}…` : words
  if (!sourceRef || !href)
    return (
      <li className="found-passage" title={tip}>
        {label}
      </li>
    )
  return (
    <li className="found-passage">
      <a
        className="found-link"
        href={href}
        target="_blank"
        rel="noreferrer"
        title={
          !words
            ? `Open ${sourceRef.title}${page ? ` at page ${page}` : ''}`
            : sourceRef.pdf
              ? `Show this passage${page ? ` on page ${page}` : ''}:\n${tip}`
              : tip
        }
        onClick={(event) => {
          event.stopPropagation()
          if (!sourceRef.pdf || event.metaKey || event.ctrlKey || event.shiftKey) return
          event.preventDefault()
          requestSourceOpen(sourceRef.source_id, page, words ? [passage.text] : undefined)
        }}
      >
        {label}
      </a>
    </li>
  )
}

/**
 * One library source, opening as its `[Sn]` would: a stored PDF in the
 * library's viewer at its first page (⌘/Ctrl-click: a new tab), a web
 * source at its page.
 *
 * @returns The source's row.
 */
function SourceRow({
  found,
  sourceRefs,
}: {
  found: FoundSource
  sourceRefs?: Record<string, SourceRef>
}) {
  const ref = found.source != null ? sourceRefs?.[String(found.source)] : undefined
  // Listed passages say their own pages, so the title's line drops them.
  const pages = found.hits?.length ? '' : pageWords(found.pages)
  const passages = found.passages ?? 0
  const meta = [passages > 0 ? `${passages} passage${passages > 1 ? 's' : ''}` : '', pages]
    .filter(Boolean)
    .join(' · ')
  const words = (
    <>
      {found.title}
      {meta ? <span className="found-meta"> — {meta}</span> : null}
    </>
  )
  const first = found.pages?.[0]
  const href = ref?.pdf
    ? `/api/sources/${encodeURIComponent(ref.source_id)}/pdf${first ? `#page=${first}` : ''}`
    : ref?.url
  // Its passages, one per row under the title (v9.61.0).
  const passageList = found.hits?.length ? (
    <ul className="found-passages">
      {found.hits.map((passage, index) => (
        <PassageRow key={index} passage={passage} sourceRef={ref} />
      ))}
    </ul>
  ) : null
  if (!ref || !href)
    return (
      <li className="found-item">
        📚 {words}
        {passageList}
      </li>
    )
  return (
    <li className="found-item">
      📚{' '}
      <a
        className="found-link"
        href={href}
        target="_blank"
        rel="noreferrer"
        title={first && ref.pdf ? `Open ${ref.title} at page ${first}` : `Open ${ref.title}`}
        onClick={(event) => {
          event.stopPropagation()
          if (!ref.pdf || event.metaKey || event.ctrlKey || event.shiftKey) return
          event.preventDefault()
          requestSourceOpen(ref.source_id, first)
        }}
      >
        {words}
      </a>
      {passageList}
    </li>
  )
}

/**
 * One course lesson an answer read (v9.71.0), opening it in the Knowledge
 * Graph when the turn is the course's own.
 *
 * @param props Component props.
 * @param props.lesson The lesson.
 * @param props.onConcept Open it, when this turn can.
 * @returns The lesson's row.
 */
function LessonRow({
  lesson,
  onConcept,
}: {
  lesson: FoundLesson
  onConcept?: (nodeId: string) => void
}) {
  return (
    <li className="found-item">
      🎓{' '}
      {onConcept ? (
        <button
          type="button"
          className="found-link"
          title={`Open the lesson on ${lesson.title}`}
          onClick={(event) => {
            event.stopPropagation()
            onConcept(lesson.id)
          }}
        >
          {lesson.title}
        </button>
      ) : (
        lesson.title
      )}
    </li>
  )
}

/**
 * One web page, opening in a new tab.
 *
 * @returns The page's row.
 */
function PageRow({ page }: { page: FoundPage }) {
  let host = ''
  try {
    host = new URL(page.url).hostname.replace(/^www\./, '')
  } catch {
    // A malformed URL still lists by its title.
  }
  return (
    <li className="found-item">
      ↗{' '}
      <a
        className="found-link"
        href={page.url}
        target="_blank"
        rel="noreferrer"
        title={page.url}
        onClick={(event) => event.stopPropagation()}
      >
        {page.title || page.url}
        {host ? <span className="found-meta"> — {host}</span> : null}
      </a>
    </li>
  )
}

/**
 * The folded-open list: whichever of papers, sources and pages it was given,
 * each under a heading when more than one kind is showing.
 *
 * @param props Component props.
 * @param props.open    Whether it is showing.
 * @param props.papers  Papers to list.
 * @param props.sources Library sources to list.
 * @param props.pages   Web pages to list.
 * @param props.lessons Course lessons read whole (v9.71.0).
 * @param props.actions What a click on an item opens.
 * @returns The folding list.
 */
export function FoundList({
  open,
  papers = [],
  sources = [],
  pages = [],
  lessons = [],
  actions,
}: {
  open: boolean
  papers?: FoundPaper[]
  sources?: FoundSource[]
  pages?: FoundPage[]
  lessons?: FoundLesson[]
  actions: FoundActions
}) {
  const kinds = [papers, sources, pages, lessons].filter((list) => list.length > 0).length
  const heading = (words: string) =>
    kinds > 1 ? <div className="found-heading">{words}</div> : null
  return (
    <Fold open={open}>
      <div className="found-list" onClick={(event) => event.stopPropagation()}>
        {papers.length > 0 && (
          <>
            {heading('Papers')}
            <ul>
              {papers.map((paper) => (
                <PaperRow
                  key={paper.node_id}
                  paper={paper}
                  onPaper={actions.onPaper}
                  provider={actions.provider}
                />
              ))}
            </ul>
          </>
        )}
        {sources.length > 0 && (
          <>
            {heading('Your sources')}
            <ul>
              {sources.map((found, index) => (
                <SourceRow key={index} found={found} sourceRefs={actions.sourceRefs} />
              ))}
            </ul>
          </>
        )}
        {lessons.length > 0 && (
          <>
            {heading('Course lessons')}
            <ul>
              {lessons.map((lesson) => (
                <LessonRow key={lesson.id} lesson={lesson} onConcept={actions.onConcept} />
              ))}
            </ul>
          </>
        )}
        {pages.length > 0 && (
          <>
            {heading('Web')}
            <ul>
              {pages.map((page) => (
                <PageRow key={page.url} page={page} />
              ))}
            </ul>
          </>
        )}
      </div>
    </Fold>
  )
}
