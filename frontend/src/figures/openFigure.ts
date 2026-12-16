/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Where a figure Nova showed leads (v9.41.0): a library figure to the
 * library's viewer at its page, and a paper's figure to the paper's Reader
 * at the figure, **when this exploration already has a thread for the
 * paper** (Patrick: never a new thread or exploration just for a figure);
 * otherwise the link itself, the paper's arXiv page or a web page, in a new
 * tab. Shared by the figure's card (`FigCard`) and its trace chip.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { AppDispatch, RootState } from '../store'
import { activateThread, openTool } from '../store/workspace'
import { requestReaderJump } from '../reader/paperRefs'
import { requestSkylabClose } from '../skylab/openRequest'
import { requestViewerClose } from '../library/viewerRequest'

/** A link to a library source's PDF, at a page: what the backend gives a
 *  library figure (`/api/sources/<id>/pdf#page=<n>`). */
const LIBRARY_PDF = /^\/api\/sources\/([^/]+)\/pdf(?:#page=(\d+))?$/

/**
 * The source a library-PDF link names, and its page, or null for any other
 * link (a paper's page, a web page).
 *
 * @param link The figure's link.
 * @returns The source's id and page, or null.
 */
export function libraryPlace(link: string): { sourceId: string; page?: number } | null {
  const match = LIBRARY_PDF.exec(link)
  if (!match) return null
  return {
    sourceId: decodeURIComponent(match[1]),
    page: match[2] ? Number(match[2]) : undefined,
  }
}

/**
 * Where in its paper's Reader a figure's label points, as `reader/paperRefs`
 * reads it: "Figure 3" → `figure:3`, "Table 2" → `table:2`.
 *
 * @param label The float's designation, if it had one.
 * @returns The Reader's target, or null when the label names no number.
 */
export function figureTarget(label: string | null | undefined): string | null {
  const match = /^(figure|fig\.?|table|algorithm)\s*(\d+)/i.exec(label?.trim() ?? '')
  if (!match) return null
  const word = match[1].toLowerCase().startsWith('fig') ? 'figure' : match[1].toLowerCase()
  return `${word}:${match[2]}`
}

/**
 * The thread in the exploration on screen that reads a paper, if any.
 *
 * @param state The store's state.
 * @param paper The paper's node id.
 * @returns The thread's id and the id its Reader knows the paper by, or null.
 */
export function paperThread(
  state: RootState,
  paper: string,
): { threadId: string; paperId: string } | null {
  const record = state.explorations.byId[state.explorations.activeId]
  for (const thread of record?.threads ?? []) {
    const ids = [thread.paper?.id, thread.data.graph_ref?.seed.id]
    if (ids.includes(paper)) return { threadId: thread.id, paperId: ids.find(Boolean) ?? paper }
  }
  return null
}

/**
 * Wait for the next frame: the shell's re-render onto the Reader.
 *
 * @returns Once it's drawn.
 */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

/**
 * Open a paper's thread on its Reader, at a figure.
 *
 * @param threadId The paper's thread in this exploration.
 * @param paperId The id the Reader knows the paper by.
 * @param target Where (`figure:3`), or null for the paper's start.
 * @returns The thunk; it settles once the Reader is showing.
 */
export function openFigureInReader(threadId: string, paperId: string, target: string | null) {
  return async (dispatch: AppDispatch): Promise<void> => {
    await dispatch(activateThread(threadId))
    await dispatch(openTool('reader'))
    // A figure in Nova's dock over Skylab or the library's viewer: the
    // Reader is behind it.
    requestSkylabClose()
    requestViewerClose()
    // Left once the Reader shows, since a hidden one can't measure where it is.
    await nextFrame()
    if (target) requestReaderJump(paperId, target)
  }
}
