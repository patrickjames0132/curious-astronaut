/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A tutor's visual full screen (v9.109.0): the ⤢ on a visual in a
 * Knowledge Graph lesson opens it here, centred over the app at the width
 * the house kit is drawn for, since the lesson panel is narrow. It shows the
 * same job as the lesson (`jobs.ts`), so a refinement made here is there
 * too, and closing it stops nothing. Escape or a click on the backdrop
 * closes it, and so does the ✕ the visual puts at the end of Nova's bar.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import './visuals.css'

/**
 * Show a visual full screen.
 *
 * @param props Component props.
 * @param props.concept What it shows, for its label.
 * @param props.onClose Close it.
 * @param props.children The visual.
 * @returns The modal, portalled to the page.
 */
export default function VisualModal({
  concept,
  onClose,
  children,
}: {
  concept: string
  onClose: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDivElement>(null)

  // Escape closes it, and goes no further: the graph's own Escape clears
  // its selection or closes the lesson, which the reader didn't ask for.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    dialog.current?.focus()
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return createPortal(
    <div
      className="vis-modal"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialog}
        className="vis-modal-box"
        role="dialog"
        aria-modal="true"
        aria-label={`Interactive visual: ${concept}`}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}
