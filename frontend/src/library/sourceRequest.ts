/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Asking the shell to open a library source, from anywhere (v9.31.0): the
 * row in the rail's Library (the Library modal's Open until v10.0.0), a
 * question's tag in Nova's chat naming the source it
 * was asked beside, and a chat's `[Sn, p.N]` citation, at its page
 * (Patrick: rather than the raw PDF in a new tab). Whether a source is open,
 * and which, is the shell's own state (`App.tsx`), so the ask travels as a
 * window event, as Skylab's does (`skylab/openRequest`).
 *
 * Since 2026-12-22 a source opens on its **card home**, or with a page
 * straight in its Reader at that page (the library's viewer, which these
 * once opened, is gone: `tools/ToolCards` and `reader/Reader` on the
 * source's own thread). Named `viewerRequest` until then.
 *
 * **It can light passages too** (v9.61.0, Patrick): a source search's chip
 * lists its passages, and a click on one, or on an answer's `[Sn, p.N]`
 * that cites a page the search found, opens the source's Reader with the passage lit
 * in the Reader's red. The words travel; the Reader finds them in the PDF
 * as it finds an answer's quotes (`reader/usePdfPassages`).
 *
 * **Or a figure's box** (v9.67.0): a library figure Nova showed opens the
 * Reader with its box lit, as a box drawn and asked about is.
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
  /** Take Nova into the source's own chats too (v9.65.0): its row in the
   *  rail's Library. A citation leaves Nova where it is. */
  intoSpace?: boolean
  /** Open it in its Reader even with no page to go to (2026-12-22): a place
   *  link in its Skylab folder, the Reader where it was left. */
  reader?: boolean
}

/**
 * Ask the shell to open a library source in its Reader, where it was left
 * (2026-12-22: a place link in a file of its Skylab folder, which names no
 * page the PDF view could find).
 *
 * @param sourceId The source's id.
 */
export function requestSourceReader(sourceId: string): void {
  window.dispatchEvent(
    new CustomEvent<SourceOpen>(SOURCE_OPEN_EVENT, { detail: { sourceId, reader: true } }),
  )
}

/**
 * Ask the shell to open a library source: at a page, in its Reader.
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
 * Ask the shell to open a source on its home with Nova in its own chats
 * (v9.65.0, Patrick): its row in the rail's Library (v10.0.0; the Library
 * modal's Open before), which once left Nova in whatever exploration was
 * on screen, an untitled one as often as not.
 *
 * @param sourceId The source's id.
 */
export function requestSourceSpaceOpen(sourceId: string): void {
  window.dispatchEvent(
    new CustomEvent<SourceOpen>(SOURCE_OPEN_EVENT, { detail: { sourceId, intoSpace: true } }),
  )
}

/** The event the shell listens for to close an open source (v9.63.0). */
export const SOURCE_CLOSE_EVENT = 'curious-astronaut:source-close'

/**
 * Ask the shell to close an open source: a link going somewhere behind
 * it (a question's tag, a figure's or a place's paper). The shell closes it
 * on its own when the thread or tool changes, but not when the place is
 * already the one behind it, now that a source stands in front of
 * any exploration (Patrick: the tag "doesn't exit the viewer").
 */
export function requestSourceClose(): void {
  window.dispatchEvent(new Event(SOURCE_CLOSE_EVENT))
}
