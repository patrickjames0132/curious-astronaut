/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The inbox's state, shared by the badge and the panel (Nova keeps watch,
 * v10.10.0): one store for the app, read with `useSyncExternalStore`. It
 * asks the server while anything shows it: every couple of seconds while a
 * check runs (its progress), else every few minutes, so a check started
 * elsewhere still lands. Reads, dismissals and Check now update it at once
 * and then ask again.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useSyncExternalStore } from 'react'
import {
  dismissWatchItem,
  fetchWatch,
  markWatchRead,
  startWatchCheck,
  stopWatchCheck,
  type WatchInbox,
} from '../api'

/** How often to ask while a check runs (ms). */
export const CHECKING_POLL_MS = 2000

/** How often to ask otherwise (ms). */
export const IDLE_POLL_MS = 5 * 60 * 1000

/** How often to ask while the schedule's check is due but not yet started (ms). */
export const DUE_POLL_MS = 10 * 1000

/** How long to keep asking that often before falling back to idle (ms). */
export const DUE_WINDOW_MS = 2 * 60 * 1000

/** When the inbox first said a check was due and none had started (ms), else null. */
let dueSince: number | null = null

let inbox: WatchInbox | null = null
let failed: string | null = null
const listeners = new Set<() => void>()
let users = 0
let timer: ReturnType<typeof setTimeout> | null = null
let asking: Promise<void> | null = null

/** Tell every reader the store changed. */
function changed() {
  for (const listener of listeners) listener()
}

/**
 * Subscribe to the store.
 *
 * @param listener Called on every change.
 * @returns The unsubscribe.
 */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * How long until the store asks again. While a check runs, soon. Otherwise
 * it follows the schedule (v10.14.0, Patrick: "check doesn't seem to happen
 * at start up"; it had, unseen, the page's next ask five minutes off): a
 * check coming due within the idle wait is asked about once it's due, and
 * a check that's due is asked about every few seconds for a while, until
 * the server starts it (its loop looks every minute, and 20 seconds after
 * launch). A due check that never starts (the retry wait) falls back to
 * idle.
 *
 * @param now Now (ms; tests).
 * @returns The wait (ms).
 */
export function nextPollMs(now = Date.now()): number {
  if (inbox?.checking.running) {
    dueSince = null
    return CHECKING_POLL_MS
  }
  const next = inbox?.next_check
  if (next === null || next === undefined) return IDLE_POLL_MS
  const until = next * 1000 - now
  if (until > 0) {
    dueSince = null
    return Math.min(IDLE_POLL_MS, until + DUE_POLL_MS)
  }
  dueSince ??= now
  return now - dueSince < DUE_WINDOW_MS ? DUE_POLL_MS : IDLE_POLL_MS
}

/** Ask again later: soon while a check runs or comes due. */
function schedule() {
  if (timer) clearTimeout(timer)
  timer = null
  if (users === 0) return
  timer = setTimeout(() => void refresh(), nextPollMs())
}

/**
 * Ask the server for the inbox now (one request at a time).
 *
 * @returns When it has answered.
 */
export function refresh(): Promise<void> {
  if (asking) return asking
  asking = fetchWatch()
    .then((found) => {
      inbox = found
      failed = null
    })
    .catch((error: Error) => {
      failed = error.message
    })
    .finally(() => {
      asking = null
      changed()
      schedule()
    })
  return asking
}

/** Forget everything (the tests' isolation). */
export function forgetWatch() {
  inbox = null
  failed = null
  dueSince = null
  users = 0
  asking = null
  if (timer) clearTimeout(timer)
  timer = null
}

/**
 * Start a check (Check now), then follow its progress.
 *
 * @returns When the server has said it started.
 */
export async function checkNow(): Promise<void> {
  try {
    const started = await startWatchCheck()
    if (started) {
      inbox = started
      failed = null
      changed()
    }
  } catch (error) {
    failed = (error as Error).message
    changed()
  }
  await refresh()
}

/**
 * Stop the running check (Stop on the Checking pill): it says Stopping at
 * once, and ends once the provider or model call under way returns.
 */
export async function stopCheck(): Promise<void> {
  try {
    const stopping = await stopWatchCheck()
    if (stopping) {
      inbox = stopping
      changed()
    }
  } catch (error) {
    failed = (error as Error).message
    changed()
  }
  await refresh()
}

/**
 * Mark findings read, at once on screen.
 *
 * @param ids The findings; omitted, every unread one.
 */
export async function markRead(ids?: string[]): Promise<void> {
  if (inbox) {
    const marking = ids ? new Set(ids) : null
    const items = inbox.items.map((item) =>
      !marking || marking.has(item.id) ? { ...item, read: true } : item,
    )
    inbox = { ...inbox, items, unread: items.filter((item) => !item.read).length }
    changed()
  }
  await markWatchRead(ids).catch(() => {})
  await refresh()
}

/**
 * Dismiss a finding, at once on screen.
 *
 * @param id The finding.
 */
export async function dismiss(id: string): Promise<void> {
  if (inbox) {
    const items = inbox.items.filter((item) => item.id !== id)
    inbox = { ...inbox, items, unread: items.filter((item) => !item.read).length }
    changed()
  }
  await dismissWatchItem(id).catch(() => {})
  await refresh()
}

/**
 * The inbox, kept fresh while this component shows it.
 *
 * @returns The inbox (null before the first answer) and the last failure.
 */
export function useWatch(): { inbox: WatchInbox | null; error: string | null } {
  const current = useSyncExternalStore(subscribe, () => inbox)
  const error = useSyncExternalStore(subscribe, () => failed)
  useEffect(() => {
    users++
    if (users === 1) void refresh()
    return () => {
      users--
      if (users === 0 && timer) {
        clearTimeout(timer)
        timer = null
      }
    }
  }, [])
  return { inbox: current, error }
}
