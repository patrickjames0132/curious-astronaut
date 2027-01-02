/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A link to where a figure came from (v9.35.0, moved out of `FigCard` in
 * v9.41.0 when the figure's trace chip became its second user): the
 * source's Reader at the page for a library figure, with the figure's box
 * lit there (v9.67.0), the paper's Reader at
 * the figure — its thread here, else (v9.68.0) a thread of its own opened in
 * the same exploration — and anything else the link in a new tab
 * (`openFigure`). ⌘/Ctrl/Shift-click stays in the app too (v9.68.0).
 *
 * A paper's figure saved without its paper (a lesson's, before v9.83.0)
 * still opens in the Reader when its link is the paper's arXiv page: the
 * id is read off the link (`arxivPaper`).
 *
 * Shown in a Knowledge Graph lesson (2026-12-27), a figure leaves Back to
 * Knowledge Graph in the Reader it opens (`figureReturn`): the course's own,
 * and since 2027-01-01 a library book's or another paper's too.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useContext, type MouseEvent, type ReactNode } from 'react'
import type { Provider } from '../api'
import { requestSourceOpen } from '../library/sourceRequest'
import { shallowEqual } from 'react-redux'
import { useAppDispatch, useAppSelector } from '../store'
import { trackOpening } from '../ui/opening'
import { threadReturnSet, type ReturnTo } from '../store/explorations'
import { FigureReturnContext } from './figureReturn'
import {
  arxivPaper,
  figureLabel,
  figureTarget,
  libraryPlace,
  openFigureInReader,
  openFigurePaper,
  paperThread,
} from './openFigure'

/**
 * A figure's link.
 *
 * @param props Component props.
 * @param props.link Where it leads, when nothing in the app holds it.
 * @param props.paper The paper's node id, for a paper's figure.
 * @param props.provider The provider that id belongs to, if known.
 * @param props.label The figure's designation ("Figure 3"), to go to in the Reader.
 * @param props.className Its class.
 * @param props.onFollow Called as it's followed, if anything should close.
 * @param props.children What it says.
 * @returns The link.
 */
export default function FigureLink({
  link,
  paper: given,
  provider,
  label,
  className,
  onFollow,
  children,
}: {
  link: string
  paper?: string | null
  provider?: Provider | null
  label?: string | null
  className: string
  /** Called as the link is followed: the enlarged figure closes. */
  onFollow?: () => void
  children: ReactNode
}) {
  const dispatch = useAppDispatch()
  const place = libraryPlace(link)
  const paper = given ?? (place ? null : arxivPaper(link))
  // The paper's thread in the exploration on screen, if it has one.
  const reader = useAppSelector((state) => (paper ? paperThread(state, paper) : null), shallowEqual)
  // The way back, where the figure is shown in a tool that offers one: set
  // here on that tool's own thread, and sent along to another's, which may
  // not be open yet.
  const shownIn = useContext(FigureReturnContext)
  const leaveWayBack = (into: boolean) => {
    if (shownIn && into)
      dispatch(
        threadReturnSet({
          id: shownIn.threadId,
          returnTo: { tool: shownIn.tool, from: 'reader' },
        }),
      )
  }
  const fromAfar: ReturnTo | undefined = shownIn
    ? { tool: shownIn.tool, from: 'reader', threadId: shownIn.threadId }
    : undefined
  const open = (event: MouseEvent) => {
    // The bubble itself re-lights this answer's papers; this isn't that.
    event.stopPropagation()
    // Every click stays in the app, ⌘/Ctrl/Shift-click included (v9.68.0):
    // a tab would only hold the PDF or arXiv page, less than the Reader the
    // click opens. A web page (no paper, no library place) still
    // opens in a tab, the link's own way.
    if (place) {
      event.preventDefault()
      onFollow?.()
      const own = shownIn?.sourceId === place.sourceId
      leaveWayBack(own)
      requestSourceOpen(
        place.sourceId,
        place.page,
        undefined,
        place.box,
        undefined,
        own ? undefined : fromAfar,
      )
      return
    }
    if (!paper) {
      onFollow?.()
      return
    }
    event.preventDefault()
    onFollow?.()
    if (reader) {
      const own = shownIn?.threadId === reader.threadId
      leaveWayBack(own)
      void dispatch(
        openFigureInReader(
          reader.threadId,
          reader.paperId,
          figureTarget(label),
          figureLabel(label),
          ...(fromAfar && !own ? [fromAfar] : []),
        ),
      )
      return
    }
    // No thread here reads it (v9.68.0): open one of its own, in this
    // exploration; if the paper can't be had, its page after all. It has
    // to be fetched, so "Opening Figure 3…" shows meanwhile, in Nova's blue
    // (v10.21.0).
    trackOpening(
      figureLabel(label) ?? 'the paper',
      'var(--accent)',
      dispatch(
        openFigurePaper(
          paper,
          provider,
          figureTarget(label),
          figureLabel(label),
          ...(fromAfar ? [fromAfar] : []),
        ),
      ),
    ).catch(() => window.open(link, '_blank', 'noreferrer'))
  }
  return (
    <a
      className={className}
      href={link}
      target="_blank"
      rel="noreferrer"
      title={
        place
          ? 'Open it in the library'
          : reader
            ? 'Open it in the paper’s Reader'
            : paper
              ? 'Open the paper in a thread here, at this figure in its Reader'
              : 'Open the source'
      }
      onClick={open}
    >
      {children}
    </a>
  )
}
