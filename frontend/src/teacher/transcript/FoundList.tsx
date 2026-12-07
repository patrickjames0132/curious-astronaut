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
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { ReactNode } from 'react'
import type { FoundPage, FoundPaper, FoundSource, Provider, SourceRef } from '../../api'
import { requestSourceOpen } from '../../library/viewerRequest'
import Fold from '../../ui/Fold'

/** What the lists need from the turn to make their items open something. */
export interface FoundActions {
  /** Open a paper: a spotlight, a new thread, or its page. `refProvider`
   *  is the backend that minted its id, when the step recorded one. */
  onPaper?: (paper: FoundPaper, refProvider?: Provider) => void
  /** The backend the list's papers came from, passed on to `onPaper`. */
  provider?: Provider
  /** The turn's `[Sn]` index, for a source to open through. */
  sourceRefs?: Record<string, SourceRef>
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
  const pages = pageWords(found.pages)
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
  if (!ref || !href) return <li className="found-item">📚 {words}</li>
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
 * @param props.actions What a click on an item opens.
 * @returns The folding list.
 */
export function FoundList({
  open,
  papers = [],
  sources = [],
  pages = [],
  actions,
}: {
  open: boolean
  papers?: FoundPaper[]
  sources?: FoundSource[]
  pages?: FoundPage[]
  actions: FoundActions
}) {
  const kinds = [papers, sources, pages].filter((list) => list.length > 0).length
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
