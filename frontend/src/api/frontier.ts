/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Frontier card's calls (v9.90.0): every paper that cited a paper within
 * a date window, from the thread's provider, as light rows the card sorts,
 * searches and pages itself; then the summaries of the rows on one page,
 * fetched when that page is shown. JSON requests, no model, cached
 * server-side for a day.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { request } from './fetch'
import type { Provider } from './graph'
import { readSSE } from './sse'

/** The paper a card is about, as the thread holds it. */
export interface FrontierPaperRef {
  id: string
  arxiv_id?: string | null
  title?: string | null
  url?: string | null
}

/** One citing paper, as a row shows it. Its summaries come separately. */
export interface FrontierPaper {
  id: string
  /** What its summaries are fetched by: the answering provider's own id. */
  detail_id: string | null
  arxiv_id: string | null
  title: string
  authors: string | null
  year: number | null
  /** `YYYY-MM-DD`, `YYYY-MM`, or null when only the year is known. */
  pub_date: string | null
  venue: string | null
  citation_count: number | null
  url: string | null
  /** A free PDF the provider found, when the paper isn't on arXiv. */
  oa_pdf: string | null
  /** Whether the provider calls it a survey or review; null when it doesn't say. */
  is_survey: boolean | null
  /** A citer of the paper, or a paper related to its newest citers that
   *  doesn't cite it (S2's recommendations, stage 2). */
  relation: 'citer' | 'related'
  /** For a related paper: how many of the citers asked recommended it. */
  recommended_by?: number
}

/** A row's summaries: its one-sentence TL;DR (Semantic Scholar's own, else
 *  one the summarizer wrote; null when neither) and the abstract. */
export interface FrontierDetails {
  tldr: string | null
  abstract: string | null
  /** Whether the TL;DR is the summarizer's rather than the provider's. */
  written?: boolean
}

/**
 * The card. `source` is the provider that answered, or null when it couldn't
 * find the paper. `total` counts every citer in the window, a lower bound
 * when `capped` (Semantic Scholar serves only a paper's ~9,000 newest
 * citers); `papers` holds the newest 1,000 of them, newest first.
 */
export interface FrontierCard {
  source: Provider | null
  since: string
  until: string
  total: number
  capped: boolean
  /** How many related papers the card carries (S2 only; 0 elsewhere). */
  related_total: number
  papers: FrontierPaper[]
}

/** What a card is asked for. */
export interface FrontierQuery {
  paper: FrontierPaperRef
  provider: Provider
  /** The window's first day, `YYYY-MM-DD`. */
  since: string
  /** Its last day, `YYYY-MM-DD`. */
  until: string
  /** How many of the window's newest citers S2 is asked for related papers; 0 for none. */
  related_from: number
}

/**
 * Fetch a paper's Frontier card for one window.
 *
 * @param query The paper, provider and window.
 * @param fresh Skip the server's caches and replace them.
 * @param signal Abort the request.
 * @returns The card.
 * @throws With the server's message when the provider fails.
 */
export async function fetchFrontier(
  query: FrontierQuery,
  fresh = false,
  signal?: AbortSignal,
): Promise<FrontierCard> {
  const res = await request('/api/frontier', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...query, fresh }),
    signal,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Could not look for new papers (${res.status})`)
  return data as FrontierCard
}

/**
 * Fetch the summaries of one page of a card's rows.
 *
 * @param source The provider that listed them (the card's `source`).
 * @param ids Their `detail_id`s, at most 100.
 * @param write Have the missing TL;DRs written (the Auto-summarize switch).
 * @param signal Abort the request.
 * @returns Each id's summaries.
 * @throws With the server's message when the provider fails.
 */
/** One of a briefing's themes: a direction the window took. */
export interface FrontierTheme {
  label: string
  summary: string
  /** The rows in it, by `FrontierPaper.id`. */
  paper_ids: string[]
}

/** A window's briefing (stage 3): its papers summarized and grouped. */
export interface FrontierBriefing {
  /** One or two paragraphs citing rows as `[n]`. */
  summary: string
  /** Each `n` the summary cites, to the row's `id`. */
  sources: Record<string, string>
  themes: FrontierTheme[]
  /** How many rows the briefer read. */
  read: number
  /** How many rows the card lists. */
  total: number
}

/**
 * Ask for a window's briefing, streamed: one model call, kept for a day on
 * the server (a kept one arrives whole at once).
 *
 * @param query The paper and window, as for {@link fetchFrontier}.
 * @param fresh Write it anew instead of using today's.
 * @param onSummary Called with the summary so far, each time it grows.
 * @param signal Aborts the request.
 * @returns The finished briefing.
 */
export async function fetchFrontierBriefing(
  query: FrontierQuery,
  fresh = false,
  onSummary?: (text: string) => void,
  signal?: AbortSignal,
): Promise<FrontierBriefing> {
  const res = await request('/api/frontier/briefing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...query, fresh }),
    signal,
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || `Could not write the briefing (${res.status})`)
  }
  let found: FrontierBriefing | null = null
  let failure: string | null = null
  await readSSE(res, (event, data) => {
    if (event === 'summary') onSummary?.((data as { text: string }).text)
    else if (event === 'done') found = data as FrontierBriefing
    else if (event === 'error') failure = (data as { message: string }).message
  })
  if (failure) throw new Error(failure)
  if (!found) throw new Error('The briefing stopped before it was finished — try again.')
  return found
}

/**
 * Today's briefing for a window, if the server kept one: never writes, so
 * it's free to ask on load (a kept briefing then survives a page refresh).
 * Quiet on failure: no answer just means the Write briefing button.
 *
 * @param query The paper and window, as for {@link fetchFrontier}.
 * @param signal Aborts the request.
 * @returns The kept briefing, or null.
 */
export async function peekFrontierBriefing(
  query: FrontierQuery,
  signal?: AbortSignal,
): Promise<FrontierBriefing | null> {
  try {
    const res = await request('/api/frontier/briefing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...query, peek: true }),
      signal,
    })
    if (!res.ok) return null
    let found: FrontierBriefing | null = null
    await readSSE(res, (event, data) => {
      if (event === 'done') found = data as FrontierBriefing
    })
    return found
  } catch {
    return null
  }
}

/** A paper naming an open question, quoted (stage 4). */
export interface FrontierRaiser {
  /** The row's `id`. */
  paper_id: string
  /** Its own sentence naming the problem, word for word. */
  quote: string
  /** The section it's from ("6 Limitations"). */
  section: string
}

/** One open question: what's left unsolved, and who says so. */
export interface FrontierQuestion {
  question: string
  summary: string
  /** Newest paper first. */
  raisers: FrontierRaiser[]
}

/** A window's open questions (stage 4). */
export interface FrontierOpen {
  questions: FrontierQuestion[]
  /** Papers whose limitations or future work were read. */
  read: number
  /** Papers fetched (the window's arXiv rows, at most 30). */
  tried: number
  /** The window's rows on arXiv. */
  arxiv: number
  /** The card's rows. */
  total: number
  /** Set when cut from a wider window's answer, not found for this one
   *  (v10.20.0): that window's dates. */
  narrowed_from?: { since: string; until: string }
}

/** How far the reading has got: papers fetched of those to fetch. */
export interface FrontierOpenProgress {
  read: number
  total: number
}

/**
 * Ask for a window's open questions, streamed: progress while the papers
 * are fetched, then the answer. One model call, kept for a day on the server.
 *
 * @param query The paper and window, as for {@link fetchFrontier}.
 * @param fresh Ask anew instead of using today's.
 * @param onProgress Called as each paper is fetched.
 * @param signal Aborts the request.
 * @returns The open questions.
 */
export async function fetchFrontierOpen(
  query: FrontierQuery,
  fresh = false,
  onProgress?: (progress: FrontierOpenProgress) => void,
  signal?: AbortSignal,
): Promise<FrontierOpen> {
  const res = await request('/api/frontier/open', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...query, fresh }),
    signal,
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || `Could not find the open questions (${res.status})`)
  }
  let found: FrontierOpen | null = null
  let failure: string | null = null
  await readSSE(res, (event, data) => {
    if (event === 'progress') onProgress?.(data as FrontierOpenProgress)
    else if (event === 'done') found = data as FrontierOpen
    else if (event === 'error') failure = (data as { message: string }).message
  })
  if (failure) throw new Error(failure)
  if (!found) throw new Error('The search stopped before it was finished — try again.')
  return found
}

/**
 * Today's open questions for a window, if the server kept them: never asks
 * the model or fetches a paper, so it's free to call on load. Quiet on
 * failure.
 *
 * @param query The paper and window.
 * @param signal Aborts the request.
 * @returns The kept answer, or null.
 */
export async function peekFrontierOpen(
  query: FrontierQuery,
  signal?: AbortSignal,
): Promise<FrontierOpen | null> {
  try {
    const res = await request('/api/frontier/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...query, peek: true }),
      signal,
    })
    if (!res.ok) return null
    let found: FrontierOpen | null = null
    await readSSE(res, (event, data) => {
      if (event === 'done') found = data as FrontierOpen
    })
    return found
  } catch {
    return null
  }
}

/** One item of news (stage 5): a page about the paper or its field. */
export interface FrontierNewsItem {
  title: string
  url: string
  /** The date the page states, `YYYY-MM-DD`, inside the window. */
  published: string
  /** Who published it: the lab, the outlet, the blog. */
  source: string
  /** What the page reports, and its status as the page describes it. */
  note: string
  /** `paper` when it's about the paper or its problem, else a briefing theme. */
  topic: string
}

/** A window's news: the items, the briefing's themes searched beside the
 *  paper, and the search budget spent. */
export interface FrontierNews {
  items: FrontierNewsItem[]
  themes: string[]
  searches: number
}

/**
 * Search the web for a window's news (one web-search run, kept for the day).
 *
 * @param query The paper and window.
 * @param fresh Search anew instead of using today's.
 * @param signal Aborts the request.
 * @returns The news.
 */
export async function fetchFrontierNews(
  query: FrontierQuery,
  fresh = false,
  signal?: AbortSignal,
): Promise<FrontierNews> {
  const res = await fetch('/api/frontier/news', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...query, fresh }),
    signal,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Could not find the news (${res.status})`)
  return data as FrontierNews
}

/**
 * Today's news for a window, if the server kept it: never searches, so it's
 * free to call on load. Quiet on failure.
 *
 * @param query The paper and window.
 * @param signal Aborts the request.
 * @returns The kept news, or null.
 */
export async function peekFrontierNews(
  query: FrontierQuery,
  signal?: AbortSignal,
): Promise<FrontierNews | null> {
  try {
    const res = await fetch('/api/frontier/news', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...query, peek: true }),
      signal,
    })
    if (!res.ok) return null
    return ((await res.json()) as FrontierNews | null) ?? null
  } catch {
    return null
  }
}

export async function fetchFrontierDetails(
  source: Provider,
  ids: string[],
  write: boolean,
  signal?: AbortSignal,
): Promise<Record<string, FrontierDetails>> {
  const res = await request('/api/frontier/details', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: source, ids, write }),
    signal,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Could not load the summaries (${res.status})`)
  return (data.details ?? {}) as Record<string, FrontierDetails>
}
