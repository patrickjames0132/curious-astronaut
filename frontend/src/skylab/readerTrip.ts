/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The trip from Skylab to a paper's Reader and back (v9.21.0, Patrick):
 *
 * - **Opening**: while a place link is opening its paper (a lookup, maybe
 *   another exploration, maybe a new paper thread fetched), Skylab's header
 *   says so with a spinner; it looked like a dead link until the paper
 *   appeared, sometimes half a minute later.
 * - **The way back**: the Reader the link opened shows **Back to Skylab**
 *   (`SkylabReturnPill`), to the file and the exploration it came from.
 * - **Another exploration**: a file in another exploration's folder opens
 *   that exploration's thread for its paper, not a new one here. Switching
 *   explorations is the shell's (`useExplorations`), so it lends that here
 *   (`lendExplorationOpener`).
 *
 * Module state with subscribers, as `tools/busy` is: Skylab's header and the
 * Reader's nav sit far apart in the tree from the link that starts a trip.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useSyncExternalStore } from 'react'
import type { ThreadTool } from '../store/explorations'

/** Where Back to Skylab goes, and which Reader shows it. */
export interface SkylabTrip {
  /** The Skylab file the link was in. */
  path: string
  /** The exploration it was clicked in. */
  exploration: string
  /** The paper thread whose Reader it opened. */
  threadId: string
  /** What was under Skylab when the link was clicked, put back on the way
   *  back, so closing Skylab then lands there (a card home), not on the
   *  Reader the link left behind it. */
  returnThreadId?: string
  returnTool?: ThreadTool | null
  /** The reader has scrolled the Reader since the link landed it: Back to
   *  Skylab gives way to Back to top (Patrick: not before). */
  scrolledAway?: boolean
}

let opening: string | null = null
let trip: SkylabTrip | null = null
let openExploration: ((id: string) => Promise<boolean>) | null = null
const listeners = new Set<() => void>()

/** Tell the header and the Reader's nav. */
function changed() {
  listeners.forEach((listener) => listener())
}

/**
 * Say a paper is opening (its title, or a stand-in until known), or that
 * it's done (null).
 *
 * @param what The paper being opened, or null.
 */
export function setOpening(what: string | null): void {
  opening = what
  changed()
}

/**
 * Remember the way back to Skylab, or forget it (null).
 *
 * @param next The trip, or null.
 */
export function setSkylabTrip(next: SkylabTrip | null): void {
  trip = next
  changed()
}

/**
 * The reader scrolled the Reader a link opened, themselves.
 *
 * @param threadId The Reader's thread.
 */
export function tripScrolledAway(threadId: string): void {
  if (!trip || trip.threadId !== threadId || trip.scrolledAway) return
  trip = { ...trip, scrolledAway: true }
  changed()
}

/**
 * The shell lends how to open an exploration by id: false when there's no
 * such exploration (deleted), so the link opens the paper here instead.
 *
 * @param opener How to open one, or null to take it back.
 */
export function lendExplorationOpener(opener: ((id: string) => Promise<boolean>) | null): void {
  openExploration = opener
}

/**
 * Open another exploration, if the shell can.
 *
 * @param id The exploration.
 * @returns Whether it's open now.
 */
export async function switchExploration(id: string): Promise<boolean> {
  return openExploration ? openExploration(id) : false
}

/**
 * Subscribe to both.
 *
 * @param listener Called on any change.
 * @returns Unsubscribes.
 */
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * The paper opening now, kept current.
 *
 * @returns Its title (or a stand-in), or null.
 */
export function useOpening(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => opening,
    () => null,
  )
}

/**
 * The way back to Skylab, kept current.
 *
 * @returns The trip, or null.
 */
export function useSkylabTrip(): SkylabTrip | null {
  return useSyncExternalStore(
    subscribe,
    () => trip,
    () => null,
  )
}
