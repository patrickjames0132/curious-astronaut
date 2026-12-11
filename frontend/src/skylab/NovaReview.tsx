/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Keep all / Revert all (Skylab stage 5, step 4): the review an Autonomous
 * answer ends with. Nova's edits land as it works, each on the notebook's
 * Undo; once the answer is over, the cells it changed (rewrote, added or
 * ran) wait under one bar, in the notebook and under Nova's chat, until the
 * reader keeps them or puts them all back. The OnePager's stage 5, decision
 * 1(a): the run mode picks the review shape (Patrick, 2026-12-09).
 *
 * The bar reads the notebook's session (`notebook/session`), which tracks
 * the changes; it shows nothing for a note, a notebook never opened, or
 * while an answer is still going.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useSyncExternalStore } from 'react'
import { existingSession, type SessionState } from './notebook/session'

/** Nothing to review: a stable value for a file with no session. */
const NOTHING: Pick<SessionState, 'novaChanged' | 'novaAnswering'> = {
  novaChanged: [],
  novaAnswering: false,
}

/**
 * The review's bar: how many cells Nova changed, Keep all, Revert all.
 *
 * @param props Component props.
 * @param props.path The notebook.
 * @param props.inChat Shown under Nova's chat rather than in the notebook.
 * @returns The bar, or nothing to review.
 */
export default function NovaReviewBar({
  path,
  inChat = false,
}: {
  path: string
  inChat?: boolean
}) {
  const session = existingSession(path)
  const state = useSyncExternalStore(
    (listener) => session?.subscribe(listener) ?? (() => {}),
    () => session?.snapshot() ?? NOTHING,
  )
  const changed = state.novaChanged.length
  if (!session || changed === 0 || state.novaAnswering) return null
  return (
    <div
      className={`proposal-bar nova-review-bar${inChat ? ' skylab-chat-bar' : ''}`}
      role="group"
      aria-label="Nova’s changes to review"
    >
      <span>
        Nova changed {changed} {changed === 1 ? 'cell' : 'cells'}
      </span>
      <button
        type="button"
        className="proposal-accept"
        onClick={session.keepAll}
        title="Keep Nova’s changes as they are"
      >
        Keep all
      </button>
      <button
        type="button"
        onClick={session.revertAll}
        title="Put every cell Nova changed back as it was, and remove the cells it added (Undo takes this back)"
      >
        Revert all
      </button>
    </div>
  )
}
