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

import type { ThreadRecord } from '../store/explorations'
import BackGlyph from '../tools/BackGlyph'
import BackPill from '../tools/BackPill'
import { requestSkylabReturn } from './openRequest'
import { setSkylabTrip, useSkylabTrip } from './readerTrip'

/**
 * The pill, over the Reader the trip opened; nothing anywhere else.
 *
 * @param props Component props.
 * @param props.thread The thread whose Reader this is.
 * @returns The button, or nothing.
 */
export default function SkylabReturnPill({ thread }: { thread: ThreadRecord }) {
  const trip = useSkylabTrip()
  if (!trip || trip.threadId !== thread.id) return null
  const name =
    trip.path
      .split('/')
      .pop()
      ?.replace(/\.(md|ipynb)$/i, '') ?? trip.path
  return (
    <BackPill
      thread={thread}
      label="Back to Skylab"
      title={`Back to ${name} in Skylab`}
      icon={<BackGlyph />}
      className="skylab-return"
      onBack={() => {
        setSkylabTrip(null)
        requestSkylabReturn(trip)
      }}
      onCards={() => setSkylabTrip(null)}
    />
  )
}
