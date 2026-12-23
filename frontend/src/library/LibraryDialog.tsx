/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The frame the library's two small dialogs share (v10.0.0): Add, from the
 * ＋ on the rail's Library heading, and Re-chunk, from a source's ⋮. The
 * Library modal's centred card and backdrop, made narrower, fading in and
 * out (`ui/usePresence`); a click on the backdrop, the ✕ or Esc closes it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import DialogHeader from '../ui/DialogHeader'
import { usePresence } from '../ui/usePresence'
import './sources.css'

/**
 * Render one of the library's dialogs.
 *
 * @param props Component props.
 * @param props.open Whether it's open.
 * @param props.title Its heading.
 * @param props.subtitle A line under the heading (what it acts on).
 * @param props.icon Its mark, in the tile before the heading.
 * @param props.label Its accessible name.
 * @param props.tour Its `data-tour` mark.
 * @param props.onClose Close it.
 * @param props.children Its body.
 * @returns The dialog, or null while closed.
 */
export default function LibraryDialog({
  open,
  title,
  subtitle,
  icon,
  label,
  tour,
  onClose,
  children,
}: {
  open: boolean
  title: ReactNode
  subtitle?: ReactNode
  icon: ReactNode
  label: string
  tour?: string
  onClose: () => void
  children: ReactNode
}) {
  const presence = usePresence(open)
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // Ours alone: the graph's and the source's Esc mustn't fire behind it.
      event.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, onClose])
  if (!presence.present) return null
  // On the page's body, so nothing it's rendered in (a popover, a transformed
  // rail) can hold it in.
  return createPortal(
    <div
      className={`library-backdrop${presence.closing ? ' closing' : ''}`}
      onClick={onClose}
      onAnimationEnd={presence.onAnimationEnd}
    >
      <section
        className="library-modal library-dialog"
        data-tour={tour}
        role="dialog"
        aria-label={label}
        onClick={(event) => event.stopPropagation()}
      >
        <DialogHeader icon={icon} title={title} subtitle={subtitle} onClose={onClose} />
        <div className="dialog-body">{children}</div>
      </section>
    </div>,
    document.body,
  )
}
