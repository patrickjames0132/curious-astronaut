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
 * until it lands or fails. Kept at module level, as `tools/busy` is, so a
 * thunk or an event handler can track one without a hook.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useSyncExternalStore } from 'react'

/** One open under way. */
export type Opening = {
  id: number
  /** What it says after "Opening": a title, quoted, or "Figure 3". */
  label: string
  /** The CSS colour of the card it was asked from (`var(--frontier-ink)`). */
  ink: string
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
  const opening = { id: nextId++, label, ink }
  openings = [...openings, opening]
  notify()
  const done = () => {
    openings = openings.filter((each) => each.id !== opening.id)
    notify()
  }
  work.then(done, done)
  return work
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
