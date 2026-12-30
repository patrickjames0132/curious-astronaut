/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What's being opened (v10.21.0): a paper's Reader from a link, or a
 * library source from an answer's citation, while the app fetches it.
 * Opening a paper can take a few seconds with nothing to show for it
 * (Patrick: "nothing happening before the reader is pulled up"), so each
 * open is tracked here, by its title and the ink of the card it was asked
 * from, and `OpeningToasts` shows it in the window's top-right corner
 * until it lands or fails. Since 2026-12-30 it also shows other short work
 * the reader didn't press a button for (`trackWork`): a course being ranked.
 * Kept at module level, as `tools/busy` is, so a
 * thunk or an event handler can track one without a hook.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useSyncExternalStore } from 'react'

/** One open, or other short work, under way. */
export type Opening = {
  id: number
  /** What it says: "Opening “…”", with no ellipsis of its own. */
  words: string
  /** The CSS colour of the card it was asked from (`var(--frontier-ink)`). */
  ink: string
  /** Not work but word that some failed: no spinner, and it goes by itself. */
  failed?: boolean
}

let openings: Opening[] = []
let nextId = 1
const listeners = new Set<() => void>()

/** Tell every view the list changed. */
function notify(): void {
  for (const listener of listeners) listener()
}

/**
 * Show an open as under way until its work settles, then take it away,
 * whether it opened or failed (its caller shows any failure).
 *
 * @param label What's opening: a title, or "Figure 3".
 * @param ink The colour of the card it was asked from.
 * @param work The open itself.
 * @returns The same work, to chain on or await.
 */
export function trackOpening<Result>(
  label: string,
  ink: string,
  work: Promise<Result>,
): Promise<Result> {
  return trackWork(`Opening ${label}`, ink, work)
}

/**
 * Show short work as under way until it settles, in words of its own
 * (2026-12-30): {@link trackOpening} for work that isn't an open.
 *
 * @param words What it says, before the ellipsis.
 * @param ink The colour of the card it belongs to.
 * @param work The work itself.
 * @returns The same work, to chain on or await.
 */
export function trackWork<Result>(
  words: string,
  ink: string,
  work: Promise<Result>,
): Promise<Result> {
  const opening = { id: nextId++, words, ink }
  openings = [...openings, opening]
  notify()
  const done = () => {
    openings = openings.filter((each) => each.id !== opening.id)
    notify()
  }
  work.then(done, done)
  return work
}

/** How long a failure stays up, in ms: long enough to read. */
export const FAILURE_MS = 8000

/**
 * Say that work failed, for a few seconds (2026-12-30): for work nobody
 * pressed a button for, which has no place of its own to show a failure.
 *
 * @param words What it says, as whole sentences.
 */
export function showFailure(words: string): void {
  const failure = { id: nextId++, words, ink: 'var(--warning-ink)', failed: true }
  openings = [...openings, failure]
  notify()
  setTimeout(() => {
    openings = openings.filter((each) => each.id !== failure.id)
    notify()
  }, FAILURE_MS)
}

/**
 * Listen for changes to the list.
 *
 * @param listener Called on every change.
 * @returns A function that stops it.
 */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * The opens under way, live.
 *
 * @returns Them, oldest first.
 */
export function useOpenings(): Opening[] {
  return useSyncExternalStore(subscribe, () => openings)
}
