/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Nova keeps watch (v10.10.0): the inbox's client. Sentinel checks every
 * watched exploration on the server, in the background; the inbox reads
 * its findings and the check's progress (`GET /api/watch`), starts a check
 * (Check now), and marks findings read or dismisses them.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { noReason, request } from './fetch'
import type { Provider } from './graph'

/** A found paper: Frontier's row, its summary, and the provider that listed it. */
export interface WatchPaper {
  id: string
  detail_id: string | null
  arxiv_id: string | null
  title: string | null
  authors?: string[] | null
  year?: number | null
  pub_date: string | null
  venue: string | null
  citation_count: number | null
  url: string | null
  relation: 'citer' | 'related'
  provider: Provider
  tldr?: string | null
  abstract?: string | null
}

/** One finding in the inbox. */
export interface WatchItem {
  id: string
  exploration_id: string
  exploration_name: string
  paper: WatchPaper
  /** The reader's papers it cites or was found near, by title. */
  ties: string[]
  /** Sentinel's line on why it matters; null when no model picked it. */
  why: string | null
  /** When it was found (epoch seconds). */
  found_at: number
  read: boolean
}

/** A check's progress. */
export interface WatchChecking {
  running: boolean
  done: number
  total: number
  /** The exploration being checked now. */
  current: string | null
  error: string | null
  /** The last check found no exploration to watch (none saved lately with a paper opened). */
  nothing_to_watch: boolean
  /** Stop was pressed: the check ends once the call under way returns. */
  stopping: boolean
}

/** The inbox. */
export interface WatchInbox {
  items: WatchItem[]
  unread: number
  checking: WatchChecking
  /** When the latest check ran (epoch seconds), or null before the first. */
  last_checked: number | null
  /** Whether Sentinel's model is set up (else findings come unpicked). */
  sentinel_ready: boolean
  /** How many days an exploration stays watched after it was last saved. */
  recent_days: number
  /** How often Sentinel checks on its own, in days; 0 for only on Check now. */
  every_days: number
  /** When the schedule checks next (epoch seconds; past when due), null when it's off. */
  next_check: number | null
}

/**
 * The inbox: findings and the check's progress.
 *
 * @param signal Abort signal.
 * @returns The inbox.
 */
export async function fetchWatch(signal?: AbortSignal): Promise<WatchInbox> {
  const res = await request('/api/watch', { signal })
  if (!res.ok) throw new Error(noReason(res.status))
  return (await res.json()) as WatchInbox
}

/**
 * Start a check of every watched exploration (Check now).
 *
 * @returns The inbox as the check starts; one already running is no error.
 */
export async function startWatchCheck(): Promise<WatchInbox | null> {
  const res = await fetch('/api/watch/check', { method: 'POST' })
  if (res.status === 409) return null
  if (!res.ok) throw new Error('Sentinel couldn’t start a check.')
  return (await res.json()) as WatchInbox
}

/**
 * Stop the running check; it ends within one provider or model call.
 *
 * @returns The inbox as it stops, or null when no check was running.
 */
export async function stopWatchCheck(): Promise<WatchInbox | null> {
  const res = await fetch('/api/watch/check/stop', { method: 'POST' })
  if (res.status === 409) return null
  if (!res.ok) throw new Error('Sentinel couldn’t stop the check.')
  return (await res.json()) as WatchInbox
}

/**
 * Mark findings read.
 *
 * @param ids The findings; omitted, every unread one.
 */
export async function markWatchRead(ids?: string[]): Promise<void> {
  await request('/api/watch/read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ids ? { ids } : {}),
  })
}

/**
 * Dismiss a finding for good.
 *
 * @param id The finding.
 */
export async function dismissWatchItem(id: string): Promise<void> {
  await request(`/api/watch/items/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
