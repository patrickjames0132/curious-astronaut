/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Asking the shell to open the library's viewer at a source, from anywhere
 * (v9.31.0): the Library modal's Open, a question's tag in Nova's chat
 * naming the source it was asked beside, and a chat's `[Sn, p.N]` citation,
 * at its page (Patrick: rather than the raw PDF in a new tab). Whether the viewer is open, and at
 * what, is the shell's own state (`App.tsx`), so the ask travels as a window
 * event, as Skylab's does (`skylab/openRequest`).
 *
 * **It can light passages too** (v9.61.0, Patrick): a source search's chip
 * lists its passages, and a click on one, or on an answer's `[Sn, p.N]`
 * that cites a page the search found, opens the viewer with the passage lit
 * in the Reader's red. The words travel; the viewer finds them in the PDF
 * as it finds an answer's quotes (`reader/usePdfPassages`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** The event the shell listens for; its `detail` is a {@link SourceOpen}. */
export const SOURCE_OPEN_EVENT = 'curious-astronaut:source-open'

/** What to open: a source, the page to go to, and passages to light. */
export interface SourceOpen {
  sourceId: string
  page?: number
  /** Passages to light, word for word (a search's chunks), if any. */
  passages?: string[]
}

/**
 * Ask the shell to open the library's viewer at a source.
 *
 * @param sourceId The source's id.
 * @param page The 1-based page to go to (a citation's), if any.
 * @param passages Passages to light there, word for word, if any.
 */
export function requestSourceOpen(sourceId: string, page?: number, passages?: string[]): void {
  window.dispatchEvent(
    new CustomEvent<SourceOpen>(SOURCE_OPEN_EVENT, { detail: { sourceId, page, passages } }),
  )
}
