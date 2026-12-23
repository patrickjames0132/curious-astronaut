/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Frontier card's **In the news** tab (stage 5, v10.3.0): what the web
 * said inside the window about the paper and the problem it works on, and
 * about the briefing's themes when one is written, set apart from the
 * papers and labelled as news. The web scout's model searches, on the
 * reader's word ("Find news"); the server keeps only pages that aren't
 * papers, dated inside the window (Patrick: only dated news), and keeps the
 * answer for the day, asked for quietly on load (`peek`) as the briefing is.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import {
  fetchFrontierNews,
  peekFrontierNews,
  type FrontierNews,
  type FrontierNewsItem,
  type FrontierQuery,
} from '../api'
import { useFeatureReady } from '../setup/readiness'
import { trackBusy } from '../tools/busy'
import { Pager, PerPage, pageOf } from '../ui/Pager'
import { DEFAULT_PER_PAGE, PER_PAGE_OPTIONS } from './OpenQuestions'
import { NewsSkeletons } from './skeletons'
import TabAction from './TabAction'
import { publishedOn } from './window'

/** Answers this session, by window, and the searches still out: leaving
 *  mid-search and coming back joins the same request. */
const ANSWERS = new Map<string, FrontierNews>()
const SEARCHING = new Map<string, Promise<FrontierNews>>()

/** The windows already asked whether the server kept an answer. */
const PEEKED = new Set<string>()

/** The page and Per page each window was left on, this session. */
const PLACES = new Map<string, { page: number; perPage: number }>()

/** Forget every answer (the tests' isolation). */
export function forgetNews() {
  ANSWERS.clear()
  SEARCHING.clear()
  PEEKED.clear()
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
 * Search once per window (or again, when asked fresh).
 *
 * @param query The window.
 * @param fresh Search anew.
 * @returns The answer.
 */
function search(query: FrontierQuery, fresh: boolean): Promise<FrontierNews> {
  const key = keyOf(query)
  const out = SEARCHING.get(key)
  if (out && !fresh) return out
  // Registered with the card home's spinner and the tab's, by the paper id
  // Frontier's look uses (`tools/busy`).
  const request = trackBusy(
    `frontier:${query.paper.id}:news:${key}`,
    fetchFrontierNews(query, fresh),
  )
  SEARCHING.set(key, request)
  request
    .then((found) => ANSWERS.set(key, found))
    .catch(() => {})
    .finally(() => SEARCHING.delete(key))
  return request
}

/**
 * What the search covered, in a line.
 *
 * @param answer The answer.
 * @returns E.g. "the field, the paper and the briefing's 3 themes searched",
 *   after the range line's count.
 */
function metaLine(answer: FrontierNews): string {
  const themes = answer.themes.length
  return themes
    ? `the field, the paper and the briefing’s ${themes} ${themes === 1 ? 'theme' : 'themes'} searched`
    : 'the field and the paper searched (write a briefing to search its themes too)'
}

/**
 * The site a page lives on, for its line.
 *
 * @param url The page.
 * @returns Its host, without www.
 */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/**
 * One item of news: when and who, the page's title (a link out), what it
 * reports, and what it's about.
 *
 * @param props Component props.
 * @param props.item The item.
 * @returns The item's card.
 */
function NewsCard({ item }: { item: FrontierNewsItem }) {
  const host = hostOf(item.url)
  const byline = [item.source, host && host !== item.source.toLowerCase() ? host : '']
    .filter(Boolean)
    .join(' · ')
  return (
    <li className="frontier-news-item">
      <p className="frontier-news-when">
        <span className="frontier-news-date">{publishedOn(item.published, null)}</span>
        {byline && <span className="frontier-news-source">{byline}</span>}
      </p>
      <a className="frontier-news-title" href={item.url} target="_blank" rel="noreferrer">
        {item.title}
        <span aria-hidden="true"> ↗</span>
      </a>
      <p className="frontier-news-note">{item.note}</p>
      <span className={`frontier-news-topic${item.topic === 'paper' ? ' paper' : ''}`}>
        {item.topic === 'paper' ? 'This paper and its field' : item.topic}
      </span>
    </li>
  )
}

/**
 * The In the news tab.
 *
 * @param props Component props.
 * @param props.query The paper and window.
 * @returns The tab's body.
 */
export default function News({ query, slot }: { query: FrontierQuery; slot: HTMLElement | null }) {
  const key = keyOf(query)
  const ready = useFeatureReady('news')
  const [state, setState] = useState<
    | { status: 'idle' }
    // Asking the server quietly whether it kept an answer today: the
    // button holds its place until it knows which to say (v10.5.0).
    | { status: 'peeking' }
    | { status: 'searching' }
    | { status: 'ready'; answer: FrontierNews }
    | { status: 'error'; message: string }
  >(() => {
    // A search still out wins over the answer it's replacing.
    if (SEARCHING.has(key)) return { status: 'searching' }
    const known = ANSWERS.get(key)
    if (known) return { status: 'ready', answer: known }
    return !PEEKED.has(key) ? { status: 'peeking' } : { status: 'idle' }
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
    if (SEARCHING.has(key)) {
      setState({ status: 'searching' })
      SEARCHING.get(key)!
        .then((found) => !cancelled && setState({ status: 'ready', answer: found }))
        .catch(
          (error: Error) => !cancelled && setState({ status: 'error', message: error.message }),
        )
    } else if (known) setState({ status: 'ready', answer: known })
    else {
      setState({ status: 'idle' })
      if (!PEEKED.has(key)) {
        PEEKED.add(key)
        setState({ status: 'peeking' })
        const controller = new AbortController()
        // The peek never throws: anything wrong is "nothing kept".
        void peekFrontierNews(query, controller.signal).then((found) => {
          if (found && !ANSWERS.has(key)) ANSWERS.set(key, found)
          const kept = ANSWERS.get(key)
          if (cancelled || SEARCHING.has(key)) return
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
  }, [key])

  // Paged as What's still open is (Patrick, 2026-12-22), with the shared
  // Pager and Per page, kept per window for the session.
  const section = useRef<HTMLElement>(null)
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

  const start = (fresh: boolean) => {
    setState({ status: 'searching' })
    movePlace({ ...place, page: 1 })
    search(query, fresh)
      .then((found) => shownKey.current === key && setState({ status: 'ready', answer: found }))
      .catch(
        (error: Error) =>
          shownKey.current === key && setState({ status: 'error', message: error.message }),
      )
  }

  const answer = state.status === 'ready' ? state.answer : null
  const items = answer?.items ?? []
  const shown = pageOf(items, place.page, place.perPage)
  const rangeLine = `${shown.first + 1}–${shown.first + shown.items.length} of ${items.length} ${items.length === 1 ? 'item' : 'items'}`
  return (
    <section className="frontier-news" data-tour="frontier-news" ref={section}>
      <TabAction
        slot={slot}
        checking={state.status === 'peeking'}
        working={state.status === 'searching' ? 'Searching the web' : null}
        label={answer ? 'Look again' : 'Find news'}
        again={Boolean(answer)}
        disabled={!ready}
        onClick={() => start(Boolean(answer))}
        title={
          !ready
            ? 'Set up a model for the web scout in Settings to find news'
            : answer
              ? 'Search the web again (a few web searches, and a model call)'
              : 'Search the web for news about this paper and its field inside the window (a few web searches, and a model call)'
        }
      />
      {!answer && state.status !== 'error' && state.status !== 'peeking' && (
        <p className="frontier-tab-intro">
          {state.status === 'searching'
            ? 'Searching the web for news inside the window…'
            : 'Find news (above) has Nova’s web scout search the web for what was said about this paper and its field inside the window: announcements, posts, talks, coverage. Only what’s dated is kept.'}
        </p>
      )}
      {/* Its list still to come while it searches, as Look again's loading
          shows the table's (v10.5.0, Patrick). */}
      {state.status === 'searching' && <NewsSkeletons />}
      {state.status === 'error' && (
        <p className="frontier-error frontier-open-error">
          {state.message}{' '}
          <button type="button" onClick={() => start(false)}>
            Try again
          </button>
        </p>
      )}
      {answer &&
        (answer.items.length === 0 ? (
          <p className="frontier-empty">
            The web had no dated news about this paper inside the window. A wider window may find
            some
            {answer.themes.length ? '.' : ', and a briefing lets the search take its themes too.'}
          </p>
        ) : (
          <>
            <div className="frontier-open-top" ref={listTop} />
            <div className="frontier-open-bar">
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
            <ol className="frontier-news-list">
              {shown.items.map((item) => (
                <NewsCard key={item.url} item={item} />
              ))}
            </ol>
          </>
        ))}
    </section>
  )
}
