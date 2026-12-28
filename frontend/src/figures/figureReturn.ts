/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The way back a figure's link leaves (2026-12-27, Patrick): a tool that
 * shows figures (the Knowledge Graph's lessons) says which thread it is and
 * which of its tools to come back to, and a figure followed into that same
 * thread's Reader, a paper's at the figure or a library source's at its
 * page, offers Back to it there, as the lesson's grounded line does. A
 * figure from another paper or source opens another thread, which has no
 * way back to this one, so it leaves none. Unset (Nova's answers), a figure
 * leaves no way back, as before.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createContext } from 'react'
import type { ThreadTool } from '../store/explorations'

/** The thread a figure is shown in, and the tool to come back to. */
export interface FigureReturn {
  /** The thread's id. */
  threadId: string
  /** The library source the thread reads, for a source's course. */
  sourceId: string | null
  /** The tool showing the figure. */
  tool: ThreadTool
}

/** Where a figure is shown, or null where a figure leaves no way back. */
export const FigureReturnContext = createContext<FigureReturn | null>(null)
