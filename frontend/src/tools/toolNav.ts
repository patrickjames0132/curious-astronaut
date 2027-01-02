/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * How a tool moves its thread to another of its tools (the ↑ up to the
 * cards, a way back), from wherever it is drawn. A paper thread is the
 * active one, so by default this is `openTool` on the workspace. A library
 * source's thread (2026-12-22) is shown in front of the shell, beside
 * whichever exploration is active, so `App` provides its own: the same move,
 * made on that thread by id (`threadToolSetFor`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createContext, useCallback, useContext } from 'react'
import { useAppDispatch, useAppSelector } from '../store'
import {
  threadSourceId,
  type ReturnTo,
  type ThreadRecord,
  type ThreadTool,
} from '../store/explorations'
import { openTool } from '../store/workspace'

/** Move the thread on screen to one of its tools. */
export type OpenTool = (tool: ThreadTool) => void

/** A thread's own move, where it isn't the active one; null for the default. */
export const ToolNavContext = createContext<OpenTool | null>(null)

/**
 * The move to another tool for the thread being drawn.
 *
 * @returns Open a tool of that thread.
 */
export function useToolNav(): OpenTool {
  const provided = useContext(ToolNavContext)
  const dispatch = useAppDispatch()
  const workspace = useCallback((tool: ThreadTool) => void dispatch(openTool(tool)), [dispatch])
  return provided ?? workspace
}

/**
 * The ↑'s name for a screen reader: a paper's cards, or a library source's
 * (2026-12-22).
 *
 * @param thread The thread whose cards it goes up to.
 * @returns The label.
 */
export function backLabel(thread: Pick<ThreadRecord, 'identity'>): string {
  return threadSourceId(thread) ? 'Back to this source’s cards' : 'Back to this paper’s cards'
}

/**
 * The way back a tool offers, if any: the thread's `returnTo`, while the
 * tool it was set for is the one on screen and, where it leads to another
 * thread, that thread is still in the exploration.
 *
 * @param thread The thread on screen.
 * @param tool Its tool on screen.
 * @returns The way back, or null.
 */
export function useWayBack(
  thread: Pick<ThreadRecord, 'returnTo'>,
  tool: ThreadTool | undefined,
): ReturnTo | null {
  const returnTo = thread.returnTo
  const there = useAppSelector((state) => {
    if (!returnTo?.threadId) return true
    const { byId, activeId } = state.explorations
    return !!byId[activeId]?.threads.some((each) => each.id === returnTo.threadId)
  })
  return returnTo && there && returnTo.from === tool ? returnTo : null
}
