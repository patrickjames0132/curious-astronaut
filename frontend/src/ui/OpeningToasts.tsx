/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * "Opening “…”…" in the window's top-right corner (v10.21.0, Patrick):
 * one small card per open under way (`ui/opening.ts`), each with a
 * spinner, in the colour of the card the link was clicked in, gone once
 * the paper or source shows. Each waits a quarter of a second before it
 * fades in, so an open that lands at once never flashes one. A course being
 * ranked shows here too (`trackWork`, 2026-12-30), and so does word that
 * it failed (`showFailure`), for a few seconds. Mounted
 * once, by the shell.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useOpenings } from './opening'
import './openingToasts.css'

/**
 * The opens under way, as toasts.
 *
 * @returns Them, or nothing when none is.
 */
export default function OpeningToasts() {
  const openings = useOpenings()
  if (openings.length === 0) return null
  return createPortal(
    <div className="opening-toasts" role="status" aria-live="polite">
      {openings.map((opening) => (
        <div
          key={opening.id}
          className="opening-toast"
          style={{ '--opening-ink': opening.ink } as CSSProperties}
        >
          {opening.failed ? (
            <span className="opening-failed" aria-hidden="true">
              !
            </span>
          ) : (
            <span className="opening-spin" aria-hidden="true" />
          )}
          <span className="opening-words">
            {opening.words}
            {!opening.failed && '…'}
          </span>
        </div>
      ))}
    </div>,
    document.body,
  )
}
