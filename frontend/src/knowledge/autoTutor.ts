/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * **Write lessons as items arrive** (v9.50.0, Patrick: "finally!", the
 * Knowledge Graph's first setting): with the switch on, the tutor writes the
 * lesson of every fresh item on the course without waiting to be asked, so
 * it's ready by the time the reader clicks. Off by default, since every
 * lesson is a model call. Off, nothing is written until the reader asks
 * (v10.38.0, Patrick): opening an item only offers its lesson, and Next
 * lesson, which asks for one, writes it.
 *
 * The switch is kept in this browser, not the config file, like the Citation
 * Graph's "Size graphs automatically": it only decides *when* the frontend
 * asks for a lesson, which it already knows how to do (`useLessons`). So is
 * how many are written at once (Patrick: a number to play with, 1 to 12, 2 by
 * default), which rewriting several lessons goes by too, switch on or off. Sections of a paper or book are written too since v10.38.0
 * (Patrick; they were left to the reader before): a contents breakdown lays
 * out a hundred at once, so the graph warns while that is what the switch
 * does (`sectionsToWrite`). Here live the small store for both and the pure
 * choice of what to write next (`nextToWrite`); `KnowledgeNetwork` runs it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useSyncExternalStore } from 'react'
import { courseOrder, type KnowledgeMap } from './model'

/** Where the switch is kept. */
const STORAGE_KEY = 'ca.knowledgeAutoTutor'
/** Where how many at once is kept. */
const AT_ONCE_KEY = 'ca.knowledgeAutoTutorAtOnce'

/** How many lessons are written at once, by default. Not measured: a
 *  guess on the safe side. Each lesson also searches papers (Semantic
 *  Scholar throttles hard without a key) and the web for its images, and a
 *  local model on one GPU gains nothing from more; the reader can raise it. */
export const AUTO_AT_ONCE = 2
/** The most the reader can set: a breakdown brings about a dozen items. */
export const AT_ONCE_MAX = 12

/**
 * A count held to 1–{@link AT_ONCE_MAX}, whole.
 *
 * @param count Any number.
 * @returns It, rounded and held in range.
 */
export function clampAtOnce(count: number): number {
  return Math.max(1, Math.min(AT_ONCE_MAX, Math.round(count)))
}

/**
 * Read the switch, tolerating a browser that refuses storage.
 *
 * @returns Whether it's on (off by default).
 */
function remembered(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Read how many at once, tolerating a browser that refuses storage.
 *
 * @returns The count kept, else {@link AUTO_AT_ONCE}.
 */
function rememberedAtOnce(): number {
  try {
    const kept = Number(localStorage.getItem(AT_ONCE_KEY))
    return kept ? clampAtOnce(kept) : AUTO_AT_ONCE
  } catch {
    return AUTO_AT_ONCE
  }
}

let current = remembered()
let atOnce = rememberedAtOnce()
const listeners = new Set<() => void>()

/**
 * Set how many lessons the switch writes at once, for every reader of it.
 *
 * @param count The count; held to 1–{@link AT_ONCE_MAX}.
 */
export function setAutoTutorAtOnce(count: number): void {
  atOnce = clampAtOnce(count)
  try {
    localStorage.setItem(AT_ONCE_KEY, String(atOnce))
  } catch {
    // Persistence is a nicety; the count still applies for this visit.
  }
  for (const listener of listeners) listener()
}

/**
 * How many lessons the switch writes at once, re-rendering on change.
 *
 * @returns The count.
 */
export function useAutoTutorAtOnce(): number {
  return useSyncExternalStore(subscribe, () => atOnce)
}

/**
 * Turn the switch on or off, for every reader of it.
 *
 * @param on Whether lessons are written as items arrive.
 */
export function setAutoTutor(on: boolean): void {
  current = on
  try {
    localStorage.setItem(STORAGE_KEY, on ? '1' : '0')
  } catch {
    // Persistence is a nicety; the switch still applies for this visit.
  }
  for (const listener of listeners) listener()
}

/**
 * Subscribe to the switch (the `useSyncExternalStore` contract).
 *
 * @param listener Called on each change.
 * @returns The unsubscribe function.
 */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * The switch, re-rendering on change.
 *
 * @returns Whether lessons are written as items arrive.
 */
export function useAutoTutor(): boolean {
  return useSyncExternalStore(subscribe, () => current)
}

/**
 * How many sections the switch has still to write (v10.38.0), for the
 * warning over a course shown by its contents.
 *
 * @param map The course.
 * @returns Its sections with no lesson, those checked off as known left out.
 */
export function sectionsToWrite(map: KnowledgeMap): number {
  const known = new Set(map.known)
  return Object.values(map.nodes).filter(
    (node) => node.kind === 'section' && !node.lesson && !known.has(node.id),
  ).length
}

/**
 * The items whose lessons the switch should start now: fresh ones (no
 * lesson, not checked off as known), in the course's teaching order so
 * what's needed first is written first, as many as the room left under the
 * count. One opened but only offered its lesson counts (v10.38.0).
 *
 * @param map The course.
 * @param writing Whether an item's lesson is being written already.
 * @param tried Items the switch has already started once: a lesson that
 *   failed isn't asked for again by itself, or a lasting failure would loop.
 * @param limit How many may be written at once.
 * @returns The ids to start, possibly none.
 */
export function nextToWrite(
  map: KnowledgeMap,
  writing: (nodeId: string) => boolean,
  tried: ReadonlySet<string>,
  limit: number = AUTO_AT_ONCE,
): string[] {
  const known = new Set(map.known)
  const fresh = courseOrder(map).filter((id) => {
    const node = map.nodes[id]
    return node && !node.lesson && !known.has(id)
  })
  const room = limit - fresh.filter((id) => writing(id)).length
  if (room <= 0) return []
  return fresh.filter((id) => !writing(id) && !tried.has(id)).slice(0, room)
}
