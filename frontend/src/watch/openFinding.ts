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
