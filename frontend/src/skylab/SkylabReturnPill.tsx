/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * **Back to Skylab** (v9.21.0, Patrick): over the Reader a place link in
 * Skylab opened (`readerTrip`), back to the file the link was in, with
 * the exploration, thread and tool that were under Skylab when it was
 * clicked put back first (the shell's `requestSkylabReturn`), so closing
 * Skylab then lands where the reader was before, not on this Reader. Drawn by `tools/ScrollNav` in the ↑'s place at the top of the
 * page; scrolled down, Back to top shows instead (Patrick: one pill, not
 * two).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { requestSkylabReturn } from './openRequest'
import { setSkylabTrip, useSkylabTrip } from './readerTrip'

/**
 * The pill, over the Reader the trip opened; nothing anywhere else.
 *
 * @param props Component props.
 * @param props.threadId The thread whose Reader this is.
 * @returns The button, or nothing.
 */
export default function SkylabReturnPill({ threadId }: { threadId: string }) {
  const trip = useSkylabTrip()
  if (!trip || trip.threadId !== threadId) return null
  const name =
    trip.path
      .split('/')
      .pop()
      ?.replace(/\.(md|ipynb)$/i, '') ?? trip.path
  return (
    <button
      type="button"
      className="tool-return skylab-return"
      onClick={() => {
        setSkylabTrip(null)
        requestSkylabReturn(trip)
      }}
      title={`Back to ${name} in Skylab`}
      aria-label="Back to Skylab"
    >
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M6 4 2.5 7.5 6 11M3 7.5h6.5a4 4 0 0 1 0 8H8"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="tool-return-label">Back to Skylab</span>
    </button>
  )
}
