/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * **Back to Skylab** (v9.21.0, Patrick): over the Reader a place link in
 * Skylab opened (`readerTrip`), back to the file the link was in, and to
 * the exploration it was clicked in when the link went to another one's
 * paper. Drawn by `tools/ScrollNav` in the ↑'s place at the top of the
 * page; scrolled down, Back to top shows instead (Patrick: one pill, not
 * two).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useAppSelector } from '../store'
import { requestSkylabFollow, requestSkylabOpen } from './openRequest'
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
  const here = useAppSelector((state) => state.explorations.activeId)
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
        if (trip.exploration && trip.exploration !== here)
          requestSkylabFollow(trip.exploration, trip.path)
        else requestSkylabOpen(trip.path)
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
