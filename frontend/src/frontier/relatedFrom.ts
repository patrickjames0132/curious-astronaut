/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * How many of a Frontier window's newest citers the card asks Semantic
 * Scholar for related papers (stage 2): each one is a recommendations call,
 * so it's the reader's to set (Settings → Frontier), kept in this browser
 * like the Knowledge Graph's "Lessons at once", not in the config file.
 * 0 turns the related papers off.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'ca.frontierRelatedFrom'

/** The default: a page of the table, as the server's `RELATED_FROM`. */
export const RELATED_FROM = 20

/** The most the setting allows, as the server's `RELATED_FROM_MAX`. */
export const RELATED_FROM_MAX = 100

/**
 * A count the setting can hold: whole, 0 to {@link RELATED_FROM_MAX}.
 *
 * @param count Any number.
 * @returns The clamped count.
 */
export function clampRelatedFrom(count: number): number {
  return Math.max(0, Math.min(RELATED_FROM_MAX, Math.round(count)))
}

/**
 * The count kept in this browser, or the default.
 *
 * @returns The count.
 */
function remembered(): number {
  try {
    const kept = localStorage.getItem(STORAGE_KEY)
    if (kept === null || kept === '' || Number.isNaN(Number(kept))) return RELATED_FROM
    return clampRelatedFrom(Number(kept))
  } catch {
    return RELATED_FROM
  }
}

let current = remembered()
const listeners = new Set<() => void>()

/**
 * Set the count, keep it, and tell every reader.
 *
 * @param count The new count; clamped.
 */
export function setRelatedFrom(count: number): void {
  current = clampRelatedFrom(count)
  try {
    localStorage.setItem(STORAGE_KEY, String(current))
  } catch {
    // Persistence is a nicety; the count still applies for this visit.
  }
  for (const listener of listeners) listener()
}

/**
 * Listen for changes.
 *
 * @param listener Called on each change.
 * @returns The unsubscribe.
 */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * The count, live.
 *
 * @returns How many citers to ask for related papers.
 */
export function useRelatedFrom(): number {
  return useSyncExternalStore(subscribe, () => current)
}
