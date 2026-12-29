/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The library's dialog frame (v10.0.0, for the Add and Re-chunk dialogs of
 * the rail's Library then; since v10.7.0 the Library modal's, `wide`): a
 * centred card on a backdrop in the house dialog's look, fading in and out
 * (`ui/usePresence`); a click on the backdrop, the ✕ or Esc closes it.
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
 * @param props.art The picture of Nova by its ✕, by its URL, if any.
 * @param props.label Its accessible name.
 * @param props.tour Its `data-tour` mark.
 * @param props.onClose Close it.
 * @param props.wide The Library modal's width, its body scrolling.
 * @param props.children Its body.
 * @returns The dialog, or null while closed.
 */
export default function LibraryDialog({
  open,
  title,
  subtitle,
  icon,
  art,
  label,
  tour,
  onClose,
  wide = false,
  children,
}: {
  open: boolean
  title: ReactNode
  subtitle?: ReactNode
  icon: ReactNode
  art?: string
  label: string
  tour?: string
  onClose: () => void
  wide?: boolean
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
        className={`library-modal library-dialog${wide ? ' library-wide' : ''}`}
        data-tour={tour}
        role="dialog"
        aria-label={label}
        onClick={(event) => event.stopPropagation()}
      >
        <DialogHeader icon={icon} art={art} title={title} subtitle={subtitle} onClose={onClose} />
        <div className="dialog-body">{children}</div>
      </section>
    </div>,
    document.body,
  )
}
