/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A link to where a figure came from (v9.35.0, moved out of `FigCard` in
 * v9.41.0 when the figure's trace chip became its second user): the
 * library's viewer at the page for a library figure, with the figure's box
 * lit there (v9.67.0), the paper's Reader at
 * the figure when this exploration has a thread for the paper, else the
 * link in a new tab (`openFigure`). ⌘/Ctrl/Shift-click always takes the
 * link itself.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { MouseEvent, ReactNode } from 'react'
import { requestSourceOpen } from '../library/viewerRequest'
import { useAppDispatch, useAppStore } from '../store'
import {
  figureLabel,
  figureTarget,
  libraryPlace,
  openFigureInReader,
  paperThread,
} from './openFigure'

/**
 * A figure's link.
 *
 * @param props Component props.
 * @param props.link Where it leads, when nothing in the app holds it.
 * @param props.paper The paper's node id, for a paper's figure.
 * @param props.label The figure's designation ("Figure 3"), to go to in the Reader.
 * @param props.className Its class.
 * @param props.children What it says.
 * @returns The link.
 */
export default function FigureLink({
  link,
  paper,
  label,
  className,
  children,
}: {
  link: string
  paper?: string | null
  label?: string | null
  className: string
  children: ReactNode
}) {
  const store = useAppStore()
  const dispatch = useAppDispatch()
  const place = libraryPlace(link)
  // Looked up as the pointer arrives as well as on the click, so the tooltip
  // says where this one goes.
  const reader = () => (paper ? paperThread(store.getState(), paper) : null)
  const open = (event: MouseEvent) => {
    // The bubble itself re-lights this answer's papers; this isn't that.
    event.stopPropagation()
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    if (place) {
      event.preventDefault()
      requestSourceOpen(place.sourceId, place.page, undefined, place.box)
      return
    }
    const thread = reader()
    if (!thread) return
    event.preventDefault()
    void dispatch(
      openFigureInReader(thread.threadId, thread.paperId, figureTarget(label), figureLabel(label)),
    )
  }
  return (
    <a
      className={className}
      href={link}
      target="_blank"
      rel="noreferrer"
      title={place ? 'Open it in the library' : 'Open the source'}
      onMouseEnter={(event) => {
        if (!place && reader()) event.currentTarget.title = 'Open it in the paper’s Reader'
      }}
      onClick={open}
    >
      {children}
    </a>
  )
}
