/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A request to open a finding's paper in its exploration (Nova keeps watch,
 * v10.10.0). The inbox doesn't own the explorations, so it asks; the app
 * (`App`) switches to the exploration, then opens the paper's card home
 * there, as a Frontier row opens one.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { Provider } from '../api'

/** The window event the request travels as. */
export const WATCH_OPEN_EVENT = 'curious-astronaut:watch-open'

/** What to open, and where. */
export interface FindingAsked {
  /** The exploration it was found for. */
  exploration: string
  /** The paper: its arXiv id, else the provider's own id. */
  seed: string
  /** The provider to open it on. */
  provider: Provider
}

/**
 * Ask the app to open a finding's paper in its exploration.
 *
 * @param asked The exploration, the paper and its provider.
 */
export function requestFindingOpen(asked: FindingAsked): void {
  window.dispatchEvent(new CustomEvent<FindingAsked>(WATCH_OPEN_EVENT, { detail: asked }))
}

/** The window event that opens Sentinel's inbox (Welcome back's step, v10.16.0). */
export const WATCH_INBOX_EVENT = 'curious-astronaut:watch-inbox'

/** Ask the rail's Sentinel item to open its inbox. */
export function requestInboxOpen(): void {
  window.dispatchEvent(new Event(WATCH_INBOX_EVENT))
}

let inboxShown = false
const inboxListeners = new Set<() => void>()

/**
 * Note whether the inbox is open, so Welcome back can wait for it.
 *
 * @param shown Whether it is.
 */
export function setInboxShown(shown: boolean): void {
  if (shown === inboxShown) return
  inboxShown = shown
  for (const listener of inboxListeners) listener()
}

/**
 * Whether the inbox is open.
 *
 * @returns The flag.
 */
export function isInboxShown(): boolean {
  return inboxShown
}

/**
 * Follow the inbox's opening and closing.
 *
 * @param listener Called on each change.
 * @returns The unsubscribe.
 */
export function onInboxShown(listener: () => void): () => void {
  inboxListeners.add(listener)
  return () => inboxListeners.delete(listener)
}
