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

import type { Provider } from './graph'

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
  const res = await fetch('/api/frontier', {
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
export async function fetchFrontierDetails(
  source: Provider,
  ids: string[],
  write: boolean,
  signal?: AbortSignal,
): Promise<Record<string, FrontierDetails>> {
  const res = await fetch('/api/frontier/details', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: source, ids, write }),
    signal,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Could not load the summaries (${res.status})`)
  return (data.details ?? {}) as Record<string, FrontierDetails>
}
