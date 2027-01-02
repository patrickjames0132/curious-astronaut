/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Where a figure Nova showed leads (v9.41.0): a library figure to the
 * source's Reader at its page, and a paper's figure to the paper's Reader
 * at the figure — its thread here, or since v9.68.0 a thread of its own,
 * opened in the same exploration, when it has none (Patrick, reversing
 * v9.41.0's "never a new thread just for a figure": from the citation graph
 * a figure should take you to its paper, as an answer's citation does; still
 * never a new exploration). Anything else follows its link, a web page, in a
 * new tab. Shared by the figure's card (`FigCard`), its trace chip and the
 * enlarged figure (`Lightbox`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { Provider } from '../api'
import type { AppDispatch, RootState } from '../store'
import { activateThread, openPaper, openTool } from '../store/workspace'
import { threadReturnSet, type ReturnTo } from '../store/explorations'
import { passagesLit } from '../store/highlight'
import { requestReaderJump } from '../reader/paperRefs'
import { requestSkylabClose } from '../skylab/openRequest'
import { requestSourceClose } from '../library/sourceRequest'

/** A link to a library source's PDF, at a page and, since v9.67.0, the
 *  figure's box there: what the backend gives a library figure
 *  (`/api/sources/<id>/pdf#page=<n>&box=<x0>,<y0>,<x1>,<y1>`, in PDF points
 *  from the page's top left). */
const LIBRARY_PDF =
  /^\/api\/sources\/([^/]+)\/pdf(?:#page=(\d+)(?:&box=([\d.]+),([\d.]+),([\d.]+),([\d.]+))?)?$/

/**
 * The source a library-PDF link names, its page and the figure's box there,
 * or null for any other link (a paper's page, a web page).
 *
 * @param link The figure's link.
 * @returns The source's id, page and box, or null.
 */
export function libraryPlace(
  link: string,
): { sourceId: string; page?: number; box?: number[] } | null {
  const match = LIBRARY_PDF.exec(link)
  if (!match) return null
  return {
    sourceId: decodeURIComponent(match[1]),
    page: match[2] ? Number(match[2]) : undefined,
    box: match[3] ? match.slice(3, 7).map(Number) : undefined,
  }
}

/** A paper's arXiv page, as a paper's figure links it. */
const ARXIV_ABS = /^https?:\/\/(?:www\.)?arxiv\.org\/abs\/([^?#]+?)(?:v\d+)?\/?(?:[?#].*)?$/

/**
 * The paper an arXiv page link names, for a paper's figure saved without its
 * paper (v9.83.0): a lesson written before lesson images carried one, whose
 * label then led to the arXiv page in a new tab rather than the Reader.
 *
 * @param link The figure's link.
 * @returns The arXiv id, or null for any other link.
 */
export function arxivPaper(link: string): string | null {
  const match = ARXIV_ABS.exec(link)
  return match ? decodeURIComponent(match[1]) : null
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
 * A float's label as the Reader lights labels (v9.67.0): "Fig. 12.4" →
 * "Figure 12.4", "table 2" → "Table 2" — the forms the Reader finds in
 * a paper's text and its PDF (`textBox.labelElements`, `usePdfPassages`).
 *
 * @param label The float's designation, if it had one.
 * @returns The label to light, or null when it names no number.
 */
export function figureLabel(label: string | null | undefined): string | null {
  const match = /^(figure|fig\.?|table|algorithm)\s*(\d+(?:\.\d+)*)/i.exec(label?.trim() ?? '')
  if (!match) return null
  const word = match[1].toLowerCase().startsWith('fig')
    ? 'Figure'
    : match[1][0].toUpperCase() + match[1].slice(1).toLowerCase()
  return `${word} ${match[2]}`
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
 * Open a paper's thread on its Reader, at a figure, and light the figure
 * there (v9.67.0) as the Reader lights a float an answer covers.
 *
 * @param threadId The paper's thread in this exploration.
 * @param paperId The id the Reader knows the paper by.
 * @param target Where (`figure:3`), or null for the paper's start.
 * @param label The figure's label to light ("Figure 3"), if it has one.
 * @param returnTo The way back to offer there, to another thread's lesson.
 * @returns The thunk; it settles once the Reader is showing.
 */
export function openFigureInReader(
  threadId: string,
  paperId: string,
  target: string | null,
  label: string | null = null,
  returnTo: ReturnTo | null = null,
) {
  return async (dispatch: AppDispatch): Promise<void> => {
    await dispatch(activateThread(threadId))
    if (returnTo) dispatch(threadReturnSet({ id: threadId, returnTo }))
    await dispatch(openTool('reader'))
    // A figure in Nova's dock over Skylab or an open library source: the
    // Reader is behind it.
    requestSkylabClose()
    requestSourceClose()
    // Left once the Reader shows, since a hidden one can't measure where it is.
    await nextFrame()
    if (target) requestReaderJump(paperId, target)
    if (label)
      dispatch(
        passagesLit({
          threadId,
          answer: null,
          passage: null,
          places: [],
          labels: [label],
          quotes: [],
          scroll: false, // the jump above already goes there
        }),
      )
  }
}

/**
 * Open a paper where a read chip leads (v9.91.0): "full text" to its
 * Reader, "summary" to its card home, which heads with its TL;DR or
 * abstract, what a summary read is. Its thread here when the exploration has
 * one, the one on screen included (where the chip went nowhere until
 * v9.91.0), else a thread of its own in this exploration, as a figure's
 * link opens one.
 *
 * @param paper The paper's node id.
 * @param provider The provider that id belongs to, if known.
 * @param tool Where: the Reader, or the cards.
 * @returns A thunk that resolves once it shows, and rejects when the paper
 *   couldn't be opened.
 */
export function openPaperAt(
  paper: string,
  provider: Provider | null | undefined,
  tool: 'reader' | 'cards',
) {
  return async (dispatch: AppDispatch, getState: () => RootState): Promise<void> => {
    let found = paperThread(getState(), paper)
    if (!found) {
      await dispatch(openPaper({ seed: paper, provider: provider ?? undefined })).unwrap()
      const state = getState()
      const record = state.explorations.byId[state.explorations.activeId]
      found =
        paperThread(state, paper) ??
        (record?.activeThreadId ? { threadId: record.activeThreadId, paperId: paper } : null)
      if (!found) return
    }
    if (tool === 'reader') {
      await dispatch(openFigureInReader(found.threadId, found.paperId, null))
      return
    }
    await dispatch(activateThread(found.threadId))
    await dispatch(openTool('cards'))
    requestSkylabClose()
    requestSourceClose()
  }
}

/**
 * Open a paper's figure in a thread of the paper's own (v9.68.0), for a
 * figure whose paper this exploration has no thread for: `openPaper` opens
 * it in the exploration on screen (or finds it already open under another
 * id), then the figure is gone to in its Reader and lit, as
 * `openFigureInReader` does for a thread already here.
 *
 * @param paper The paper's node id.
 * @param provider The provider that id belongs to, when the figure knows it.
 * @param target Where in the paper to go (`figure:3`), if anywhere.
 * @param label The figure's designation to light, if it has one.
 * @param returnTo The way back to offer there, to another thread's lesson.
 * @returns A thunk that resolves once the Reader has been asked to go there,
 *   and rejects when the paper couldn't be opened.
 */
export function openFigurePaper(
  paper: string,
  provider: Provider | null | undefined,
  target: string | null,
  label: string | null,
  returnTo: ReturnTo | null = null,
) {
  return async (dispatch: AppDispatch, getState: () => RootState) => {
    await dispatch(openPaper({ seed: paper, provider: provider ?? undefined })).unwrap()
    const state = getState()
    const record = state.explorations.byId[state.explorations.activeId]
    const found = paperThread(state, paper)
    const threadId = found?.threadId ?? record?.activeThreadId
    const thread = record?.threads.find((each) => each.id === threadId)
    if (!threadId || !thread) return
    await dispatch(
      openFigureInReader(
        threadId,
        found?.paperId ?? thread.paper?.id ?? paper,
        target,
        label,
        returnTo,
      ),
    )
  }
}
