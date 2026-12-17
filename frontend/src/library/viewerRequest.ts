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
 * **Or a figure's box** (v9.67.0): a library figure Nova showed opens the
 * viewer with its box lit, as a box drawn and asked about is.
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
  /** A figure's box on `page` to light (v9.67.0): `[x0, y0, x1, y1]` in PDF
   *  points from the page's top left, as its link carries it. */
  box?: number[]
  /** Take Nova into the source's own chats too (v9.65.0): the Library
   *  modal's Open. A citation leaves Nova where it is. */
  intoSpace?: boolean
}

/**
 * Ask the shell to open the library's viewer at a source.
 *
 * @param sourceId The source's id.
 * @param page The 1-based page to go to (a citation's), if any.
 * @param passages Passages to light there, word for word, if any.
 * @param box A figure's box on the page to light, if any (v9.67.0).
 */
export function requestSourceOpen(
  sourceId: string,
  page?: number,
  passages?: string[],
  box?: number[],
): void {
  window.dispatchEvent(
    new CustomEvent<SourceOpen>(SOURCE_OPEN_EVENT, { detail: { sourceId, page, passages, box } }),
  )
}

/**
 * Ask the shell to open a source in the viewer with Nova in its own chats
 * (v9.65.0, Patrick): the Library modal's Open, which once left Nova in
 * whatever exploration was on screen, an untitled one as often as not.
 *
 * @param sourceId The source's id.
 */
export function requestSourceSpaceOpen(sourceId: string): void {
  window.dispatchEvent(
    new CustomEvent<SourceOpen>(SOURCE_OPEN_EVENT, { detail: { sourceId, intoSpace: true } }),
  )
}

/** The event the shell listens for to close the viewer (v9.63.0). */
export const VIEWER_CLOSE_EVENT = 'curious-astronaut:viewer-close'

/**
 * Ask the shell to close the library's viewer: a link going somewhere behind
 * it (a question's tag, a figure's or a place's paper). The shell closes it
 * on its own when the thread or tool changes, but not when the place is
 * already the one behind the viewer, now that the viewer stands in front of
 * any exploration (Patrick: the tag "doesn't exit the viewer").
 */
export function requestViewerClose(): void {
  window.dispatchEvent(new Event(VIEWER_CLOSE_EVENT))
}
