/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The folded rail's popover: a list that pops out of its button beside
 * the icon rail. The Explorations popover (🔭, v9.65.0) until v10.0.0,
 * when the Library's (📚) joined it and the one became this, shared.
 *
 * It pops out and fades back in when it shuts (Patrick, 2026-12-22), as the
 * rail's menus do. A native <dialog> vanishes the instant `close()` runs,
 * so closing first plays the exit under `.closing` and calls `close()` when
 * it ends: at once where no exit can play, and after a fallback if the end
 * is missed. A click outside its card, or Esc, closes it the same way.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { exitsCannotPlay } from '../ui/usePresence'

/** The longest an exit is waited for before the dialog closes anyway (ms). */
const EXIT_FALLBACK_MS = 600

/**
 * Render a popover of the folded rail.
 *
 * @param props Component props.
 * @param props.id The dialog's id, for its button's `aria-controls`.
 * @param props.open Whether it's asked to be open.
 * @param props.onClosed Called once it has closed (its exit played).
 * @param props.label Its accessible name.
 * @param props.left Its left edge, a CSS length.
 * @param props.top Its top edge, a CSS length (default: under the 🔭).
 * @param props.children Its body, given the function that closes it.
 * @returns The dialog.
 */
export default function RailPopover({
  id,
  open,
  onClosed,
  label,
  left,
  top,
  children,
}: {
  id: string
  open: boolean
  onClosed: () => void
  label: string
  left: string
  top?: string
  children: (close: () => void) => ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [closing, setClosing] = useState(false)
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal()
  }, [open])
  const close = useCallback(() => {
    if (exitsCannotPlay()) dialog.current?.close()
    else setClosing(true)
  }, [])
  useEffect(() => {
    if (!closing) return
    const timer = window.setTimeout(() => dialog.current?.close(), EXIT_FALLBACK_MS)
    return () => window.clearTimeout(timer)
  }, [closing])
  return (
    <dialog
      ref={dialog}
      id={id}
      className={`explorations-dialog${closing ? ' closing' : ''}`}
      style={{ left, top }}
      aria-label={label}
      onClose={() => {
        setClosing(false)
        onClosed()
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
      onCancel={(event) => {
        // Esc: play the exit too, rather than the browser's instant close.
        event.preventDefault()
        close()
      }}
      onAnimationEnd={(event) => {
        if (closing && event.target === event.currentTarget) dialog.current?.close()
      }}
    >
      <div className="explorations-dialog-content">{open && children(close)}</div>
    </dialog>
  )
}
