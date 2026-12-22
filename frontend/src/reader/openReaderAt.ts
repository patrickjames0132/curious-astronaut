/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A paper's Reader, opened at a quote from it (v9.105.0, Patrick: a button
 * "taking the user to the Reader where the quote is on the paper"): the
 * Criticisms card's citing sentences and Frontier's open questions' own
 * words. The paper opens as a thread in this exploration (`openPaper`, which
 * resumes one already there), shows its Reader, and the quote is lit and
 * scrolled to the way a Nova answer's quotes are (`passagesLit`): found by
 * its words in the text view, by the server in the PDF view. A quote the
 * Reader can't find lights nothing; the paper is still open at the top.
 * Opening is `figures/openFigure`'s `openPaperAt`, as a Nova figure's
 * paper opens: its thread here when there is one, else its own, never a
 * new exploration.
 *
 * The light is left only once the Reader is mounted: it scrolls when the
 * request count changes after it mounted, so one left before would light
 * without scrolling.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { Provider } from '../api'
import { openPaperAt } from '../figures/openFigure'
import type { AppDispatch, RootState } from '../store'
import { passagesLit } from '../store/highlight'

/**
 * Open a paper's Reader at a quote from it.
 *
 * @param request What to open.
 * @param request.seed The paper, as `openPaper` takes it (an arXiv id, or
 *   the provider's own id).
 * @param request.provider The provider the id belongs to.
 * @param request.quote Its words to light, or null to open at the top.
 * @returns The thunk; it settles once the quote is lit.
 */
export function openReaderAt(request: { seed: string; provider?: Provider; quote: string | null }) {
  return async (dispatch: AppDispatch, getState: () => RootState): Promise<void> => {
    try {
      // Its thread here, or a new one in this exploration, on its Reader,
      // once that shows (as an answer's figure opens its paper).
      await dispatch(openPaperAt(request.seed, request.provider, 'reader'))
    } catch {
      // Superseded by the reader moving on, or the paper not found: its
      // own error shows.
      return
    }
    if (!request.quote) return
    const state = getState()
    const record = state.explorations.byId[state.explorations.activeId]
    const threadId = record?.activeThreadId
    if (!threadId) return
    dispatch(
      passagesLit({
        threadId,
        answer: null,
        passage: null,
        places: [],
        labels: [],
        quotes: [request.quote],
        scroll: true,
      }),
    )
  }
}
