/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The way back up from a tool to its thread's cards, over the tools whose
 * page doesn't scroll (the Citation Graph, the Knowledge Graph): an ↑, or
 * where the tool was opened from another for one thing, the way back to it
 * (`ReturnPill`) in the ↑'s place. Drawn by the app over a paper's tool, and
 * since 2026-12-22 over a library source's Knowledge Graph, where it moves
 * the source's thread (`toolNav`); it was the app's own markup until then.
 * The tools whose page scrolls draw theirs in the page (`ScrollNav`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { ThreadRecord } from '../store/explorations'
import ReturnPill from './ReturnPill'
import { backLabel, useToolNav } from './toolNav'

/**
 * The ↑ to the cards, or the way back to the tool this one was opened from.
 *
 * @param props Component props.
 * @param props.thread The thread whose tool is on screen.
 * @param props.overScrim Lift it over a running build's scrim, so going back
 *   up mid-build stays live.
 * @returns The nav.
 */
export default function ToolBack({
  thread,
  overScrim = false,
}: {
  thread: ThreadRecord
  overScrim?: boolean
}) {
  const openTool = useToolNav()
  const returnTo = thread.returnTo
  return (
    <div className={`tool-nav${overScrim ? ' over-scrim' : ''}`}>
      {/* Where a tool was opened from another for one thing (a concept's
          lesson from the Reader, a citing paper from Criticisms), the way
          back takes the ↑'s place (v8.44.0, Patrick: the two side by side
          looked like a pair): one click to the same place, which that tool
          keeps, and its own ↑ leads to the cards. */}
      {returnTo && thread.tool === returnTo.from ? (
        <ReturnPill to={returnTo.tool} />
      ) : (
        <button
          type="button"
          className="tool-back"
          data-tour="tool-back"
          onClick={() => openTool('cards')}
          title={`Back up to the cards for ${thread.title}`}
          aria-label={backLabel(thread)}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M8 13V3M3.5 7.5 8 3l4.5 4.5"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}
    </div>
  )
}
