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
  /** Every pin, for the rail's 📌 (v10.19.0). */
  pins: WatchPin[]
}

/** What can be pinned for Sentinel (v10.19.0); not sources, for now. */
export type PinKind = 'exploration' | 'paper'

/** A pin: an exploration (ref '') or a paper (ref its thread). */
export interface WatchPin {
  exploration_id: string
  kind: PinKind
  ref: string
}

/** One paper on the Watching tab. */
export interface WatchingPaper {
  /** Its thread. */
  ref: string
  title: string
  pinned: boolean
  /** Its exploration is pinned, which covers it (a greyed 📌). */
  inherited: boolean
  /** Sentinel watches it now. */
  watched: boolean
}

/** One exploration on the Watching tab. */
export interface WatchingExploration {
  id: string
  name: string
  pinned: boolean
  watched: boolean
  papers: WatchingPaper[]
}

/** The Watching tab: what Sentinel watches, pinned or not (v10.19.0). */
export interface Watching {
  /** Only the pins, or every exploration used in the last `recent_days`. */
  mode: 'pins' | 'recent'
  recent_days: number
  explorations: WatchingExploration[]
}

/**
 * The Watching tab.
 *
 * @returns What's watched.
 */
export async function fetchWatching(): Promise<Watching> {
  const res = await request('/api/watch/watching')
  if (!res.ok) throw new Error(noReason(res.status))
  return (await res.json()) as Watching
}

/**
 * Pin something for Sentinel, or take the pin away.
 *
 * @param pin What.
 * @param pinned Pin it (true) or unpin it.
 * @returns Every pin after.
 */
export async function setWatchPin(pin: WatchPin, pinned: boolean): Promise<WatchPin[]> {
  const res = await request('/api/watch/pins', {
    method: pinned ? 'POST' : 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(pin),
  })
  if (!res.ok) throw new Error(noReason(res.status))
  return ((await res.json()) as { pins: WatchPin[] }).pins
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

/** Where a Welcome back step takes the reader (v10.16.0). */
export type WelcomeAction =
  | { kind: 'exploration'; exploration_id: string }
  | { kind: 'thread'; exploration_id: string; thread_id: string; tool?: string }
  | { kind: 'notebook'; path: string }
  | { kind: 'inbox' }

/** One place the reader stopped. */
export interface WelcomePlace {
  kind: 'reading' | 'lesson' | 'question' | 'notebook'
  text: string
  action: WelcomeAction
}

/** One of the explorations used last: where the reader stopped, what's new. */
export interface WelcomeExploration {
  exploration_id: string
  name: string
  /** When it was last used (epoch seconds). */
  last_used: number
  /** Nova's summary of what the reader did there (a model set up), else null. */
  summary: string | null
  /** What the reader did there, plainly: papers, chats, questions, a course, Skylab files. */
  facts: string[]
  /** Sentinel's unread findings since the app was last open: how many, up to three titles. */
  new: { count: number; titles: string[] }
  stopped: WelcomePlace[]
}

/** Welcome back to the app after time away (v10.16.0). */
export interface Welcome {
  away_days: number
  /** Nova's recap (a model set up), else null. */
  recap: string | null
  /** The step to start with: Nova's choice or the fixed order's. */
  next: { text: string; action: WelcomeAction; by: 'nova' | 'rules' } | null
  explorations: WelcomeExploration[]
  /** Other explorations with new findings. */
  elsewhere: { exploration_id: string; name: string; count: number }[]
}

/**
 * Tell the server the app is open; after time away it answers with Welcome
 * back.
 *
 * @returns The welcome, or null (a recent return, the first time, or a failure).
 */
export async function recordSeen(): Promise<Welcome | null> {
  try {
    const res = await request('/api/watch/seen', { method: 'POST' })
    if (!res.ok) return null
    return ((await res.json()) as { welcome: Welcome | null }).welcome
  } catch {
    return null
  }
}

/** Dismiss every finding (the inbox's Clear all, v10.19.0). */
export async function dismissAllWatchItems(): Promise<void> {
  await request('/api/watch/items', { method: 'DELETE' })
}

/** Take every pin away (the Watching tab's Clear all, v10.19.0). */
export async function clearWatchPins(): Promise<void> {
  await request('/api/watch/pins', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ all: true }),
  })
}
