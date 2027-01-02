/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The way back (v8.44.0): where a tool was opened from another for one thing
 * (a concept's lesson from the Reader, a citing paper from Criticisms, a
 * criticism from a Reader note, the paper a lesson was read from), this pill takes the ↑'s place (Patrick: the
 * two side by side looked like a pair), one click back to the same place,
 * which that tool keeps. Drawn by the app over most tools, and by
 * `ScrollNav` over the tools whose page scrolls (v8.54.0).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useAppDispatch } from '../store'
import type { ReturnTo, ThreadRecord, ThreadTool } from '../store/explorations'
import { goBackTo } from '../store/workspace'
import BackGlyph from './BackGlyph'
import BackPill from './BackPill'
import { useToolNav } from './toolNav'

/** The pill's words, by the tool it returns to: the Reader, Criticisms or
 *  (v9.106.0, from an open question's quote) Frontier. Each reopens where
 *  the reader left off. */
export const RETURN_PILLS: Partial<Record<ThreadTool, { label: string; title: string }>> = {
  reader: { label: 'Back to reading', title: 'Back to where you were in the paper' },
  reviews: { label: 'Back to Criticisms', title: 'Back to where you were in the criticisms' },
  frontier: { label: 'Back to Frontier', title: 'Back to where you were in Frontier' },
  // From the paper a lesson was read from (v10.27.0).
  knowledge: {
    label: 'Back to Knowledge Graph',
    title: 'Back to the lesson you were reading',
  },
}

/**
 * The pill.
 *
 * @param props Component props.
 * @param props.to The way back (`useWayBack`).
 * @param props.thread The thread on screen.
 * @returns The button.
 */
export default function ReturnPill({ to, thread }: { to: ReturnTo; thread: ThreadRecord }) {
  const openTool = useToolNav()
  const dispatch = useAppDispatch()
  const words = RETURN_PILLS[to.tool]
  return (
    <BackPill
      thread={thread}
      label={words?.label ?? 'Back'}
      title={words?.title ?? 'Back to where you were'}
      icon={<BackGlyph />}
      returnTo={to.tool}
      onBack={() => {
        // Another thread's (a lesson's figure from a book, 2027-01-01).
        if (to.threadId) void dispatch(goBackTo({ threadId: to.threadId, tool: to.tool }))
        else openTool(to.tool)
      }}
    />
  )
}
