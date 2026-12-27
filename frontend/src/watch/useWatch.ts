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
 * It also tells **new papers** (v10.26.0, Patrick, 2026-12-26): an answer
 * holding unread findings the page hasn't seen before raises a notice
 * (`useNotices`, stacked in the corner by `WatchNotice` and kept until
 * dismissed, at most `MAX_NOTICES`) and, with the sound on, plays the chime. New picks only: a rewritten briefing stays quiet,
 * and so does a restored or unread-again finding.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useSyncExternalStore } from 'react'
import { chime } from './chime'
import {
  clearWatchPins,
  deleteWatchMessages,
  dismissWatchItem,
  fetchWatch,
  markWatchRead,
  markWatchUnread,
  restoreWatchMessages,
  setWatchPin,
  startWatchCheck,
  stopWatchCheck,
  type WatchInbox,
  type WatchMessageRef,
  type WatchPin,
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
// The messages deleted last, for the inbox's Undo; null once undone or gone.
let deleted: WatchMessageRef[] | null = null

/** New papers a check kept, told in the corner (v10.26.0). */
export interface WatchNotice {
  /** Distinct per notice, its key in the stack. */
  id: number
  /** How many new papers. */
  count: number
  /** The explorations they're for, by name, each once. */
  names: string[]
}

// Every finding the page has seen, so only papers new to it are told (a
// restored or unread-again one isn't); null until the first answer, which
// seeds it without telling anything.
let seenIds: Set<string> | null = null
// The notices showing, newest first; each stays until dismissed.
let notices: WatchNotice[] = []
let noticeCount = 0

/** The most notices stacked at once; past it the oldest goes (the inbox has them all). */
export const MAX_NOTICES = 4

/**
 * Tell what's new in a fresh answer: the unread findings the page hasn't
 * seen before. The first answer only seeds what's been seen.
 *
 * @param found The fresh inbox.
 */
function tellNew(found: WatchInbox) {
  const known = seenIds
  seenIds = new Set([...(known ?? []), ...found.items.map((item) => item.id)])
  if (!known) return
  const fresh = found.items.filter((item) => !item.read && !known.has(item.id))
  if (fresh.length === 0) return
  noticeCount += 1
  const notice = {
    id: noticeCount,
    count: fresh.length,
    names: [...new Set(fresh.map((item) => item.exploration_name))],
  }
  notices = [notice, ...notices].slice(0, MAX_NOTICES)
  if (found.sound) chime()
}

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
      tellNew(found)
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
  deleted = null
  seenIds = null
  notices = []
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
 * A message's key: its exploration and period.
 *
 * @param message The message.
 * @returns `exploration|period`.
 */
export function messageKey(message: WatchMessageRef): string {
  return `${message.exploration_id}|${message.period}`
}

/**
 * Set findings' and issues' read state on screen.
 *
 * @param read Read (true) or unread.
 * @param ids The findings; null for every one.
 * @param refs The issues; null for every one.
 */
function setRead(read: boolean, ids: string[] | null, refs: WatchMessageRef[] | null) {
  if (!inbox) return
  const marking = new Set(ids ?? [])
  const opened = new Set((refs ?? []).map(messageKey))
  const items = inbox.items.map((item) =>
    ids === null || marking.has(item.id) ? { ...item, read } : item,
  )
  const kept = inbox.briefings.map((briefing) =>
    refs === null || opened.has(messageKey(briefing)) ? { ...briefing, seen: read } : briefing,
  )
  inbox = { ...inbox, items, briefings: kept, unread: unreadOf(items, kept) }
  changed()
}

/**
 * Mark findings and issues read, at once on screen.
 *
 * @param ids The findings.
 * @param briefings The issues opened.
 * Both omitted, every finding and issue (Mark all read).
 */
export async function markRead(ids?: string[], briefings?: WatchMessageRef[]): Promise<void> {
  const every = !ids && !briefings
  setRead(true, every ? null : (ids ?? []), every ? null : (briefings ?? []))
  await markWatchRead(ids, briefings).catch(() => {})
  await refresh()
}

/**
 * Mark findings and issues unread again, at once on screen (Mark as unread).
 *
 * @param ids The findings.
 * @param briefings The issues.
 */
export async function markUnread(ids: string[], briefings: WatchMessageRef[]): Promise<void> {
  setRead(false, ids, briefings)
  await markWatchUnread(ids, briefings).catch(() => {})
  await refresh()
}

/**
 * What counts as unread: the unread findings and the unopened briefings.
 *
 * @param items The findings.
 * @param briefings The briefings.
 * @returns How many.
 */
function unreadOf(items: WatchInbox['items'], briefings: WatchInbox['briefings']): number {
  return (
    items.filter((item) => !item.read).length +
    briefings.filter((briefing) => !briefing.seen).length
  )
}

/**
 * Dismiss a finding, at once on screen.
 *
 * @param id The finding.
 */
export async function dismiss(id: string): Promise<void> {
  if (inbox) {
    const items = inbox.items.filter((item) => item.id !== id)
    inbox = { ...inbox, items, unread: unreadOf(items, inbox.briefings) }
    changed()
  }
  await dismissWatchItem(id).catch(() => {})
  await refresh()
}

/**
 * Delete messages, at once on screen: their findings and issues leave the
 * inbox, and a period's At a glance with its last issue. Soft, as mail's:
 * `undoDelete` brings them back.
 *
 * @param messages The messages.
 */
export async function deleteMessages(messages: WatchMessageRef[]): Promise<void> {
  deleted = messages
  if (inbox) {
    const gone = new Set(messages.map(messageKey))
    const items = inbox.items.filter(
      (item) => !gone.has(messageKey({ exploration_id: item.exploration_id, period: item.period })),
    )
    const briefings = inbox.briefings.filter((briefing) => !gone.has(messageKey(briefing)))
    const left = new Set(briefings.map((briefing) => briefing.period))
    const periods = inbox.periods.map((period) =>
      left.has(period.start) ? period : { ...period, glance: null },
    )
    inbox = { ...inbox, items, briefings, periods, unread: unreadOf(items, briefings) }
    changed()
  }
  await deleteWatchMessages(messages).catch(() => {})
  await refresh()
}

/**
 * The new papers to tell in the corner, newest first, each until dismissed.
 *
 * @returns The notices showing.
 */
export function useNotices(): WatchNotice[] {
  return useSyncExternalStore(subscribe, () => notices)
}

/**
 * Put notices away: one at its ✕, or all of them when the inbox opens.
 *
 * @param id The notice to dismiss; all of them when left out.
 */
export function dismissNotice(id?: number) {
  const kept = id === undefined ? [] : notices.filter((notice) => notice.id !== id)
  if (kept.length === notices.length) return
  notices = kept
  changed()
}

/** Bring the messages deleted last back (Undo). */
export async function undoDelete(): Promise<void> {
  const messages = deleted
  if (!messages) return
  deleted = null
  changed()
  await restoreWatchMessages(messages).catch(() => {})
  await refresh()
}

/** Forget the last delete (its Undo timed out). */
export function forgetDelete() {
  deleted = null
  changed()
}

/**
 * The messages deleted last, while Undo can bring them back.
 *
 * @returns They, or null.
 */
export function useDeleted(): WatchMessageRef[] | null {
  return useSyncExternalStore(subscribe, () => deleted)
}

/** Take every pin away (Clear all), at once on screen. */
export async function clearPins(): Promise<void> {
  if (inbox) {
    inbox = { ...inbox, pins: [] }
    changed()
  }
  await clearWatchPins().catch(() => {})
  await refresh()
  for (const listener of pinListeners) listener()
}

/**
 * Whether something is pinned.
 *
 * @param pins Every pin.
 * @param pin What.
 * @returns True when it is.
 */
export function isPinned(pins: WatchPin[] | undefined, pin: WatchPin): boolean {
  return !!pins?.some(
    (each) =>
      each.exploration_id === pin.exploration_id && each.kind === pin.kind && each.ref === pin.ref,
  )
}

const pinListeners = new Set<() => void>()

/** No pins (one array, so the snapshot stays the same). */
const NO_PINS: WatchPin[] = []

/**
 * Follow pins changing (the Watching tab reloads).
 *
 * @param listener Called after each change.
 * @returns The unsubscribe.
 */
export function onPinsChanged(listener: () => void): () => void {
  pinListeners.add(listener)
  return () => pinListeners.delete(listener)
}

/**
 * Pin something for Sentinel, or take the pin away (v10.19.0), at once on
 * screen.
 *
 * @param pin What.
 * @param pinned Pin it, or unpin it.
 */
export async function setPin(pin: WatchPin, pinned: boolean): Promise<void> {
  // Unpinning what an exploration's pin covers: the server works out the
  // rest, so nothing moves on screen until it answers.
  const covering =
    !pinned &&
    pin.kind !== 'exploration' &&
    isPinned(inbox?.pins, { exploration_id: pin.exploration_id, kind: 'exploration', ref: '' })
  if (inbox && !covering) {
    // Pinning an exploration covers what's in it: its inner pins go.
    const others = inbox.pins.filter(
      (each) =>
        !isPinned([each], pin) &&
        !(pinned && pin.kind === 'exploration' && each.exploration_id === pin.exploration_id),
    )
    inbox = { ...inbox, pins: pinned ? [...others, pin] : others }
    changed()
  }
  try {
    const pins = await setWatchPin(pin, pinned)
    if (inbox) inbox = { ...inbox, pins }
  } catch (error) {
    failed = (error as Error).message
  }
  changed()
  for (const listener of pinListeners) listener()
}

/**
 * Pin it if it isn't, unpin it if it is (the rail's menu item).
 *
 * @param pin What.
 * @param covered Its exploration's pin covers it, so it's on: unpinning it
 *   unpins the exploration and the server pins the rest one by one.
 */
export function togglePin(pin: WatchPin, covered = false): void {
  void setPin(pin, !(covered || isPinned(inbox?.pins, pin)))
}

/**
 * Every pin, for the rail's 📌 (kept fresh by the rail's Sentinel item).
 *
 * @returns The pins (empty before the first answer).
 */
export function usePins(): WatchPin[] {
  return useSyncExternalStore(subscribe, () => inbox?.pins ?? NO_PINS)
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
