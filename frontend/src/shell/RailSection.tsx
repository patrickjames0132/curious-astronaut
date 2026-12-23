/**
 * Copyright (c) 2026 Charles Patrick James
 *
 * Description:
 * One of the rail's sections (v10.0.0): Explorations, the Library. Its
 * heading folds the section open and shut, as a row folds its chats
 * (`ui/Fold`, the same motion), and the rail remembers which way each was
 * left (localStorage, per section). The whole heading is the toggle, its
 * caret after the name so the mark still stands under New Exploration's ⊕;
 * a section's own tools (the library's ＋) sit at the heading's right end,
 * outside the toggle. In the folded rail's popover a section is just its
 * list, its heading not foldable.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState, type ReactNode } from 'react'
import Fold from '../ui/Fold'

/** Where a section's open or shut is kept. */
const KEY = 'ca.railSection.'

/**
 * Whether a section was left open (it starts open).
 *
 * @param id The section's id.
 * @returns Whether it's open.
 */
function readOpen(id: string): boolean {
  try {
    return localStorage.getItem(KEY + id) !== 'closed'
  } catch {
    return true
  }
}

/**
 * Remember a section's open or shut.
 *
 * @param id The section's id.
 * @param open Whether it's open.
 */
function writeOpen(id: string, open: boolean) {
  try {
    if (open) localStorage.removeItem(KEY + id)
    else localStorage.setItem(KEY + id, 'closed')
  } catch {
    // Private mode: the section just forgets.
  }
}

/**
 * Whether a section is open, remembered, and a way to open or shut it.
 *
 * @param id The section's id.
 * @returns Its open state and a setter.
 */
export function useRailSectionOpen(id: string): [boolean, (open: boolean) => void] {
  const [open, setOpenState] = useState(() => readOpen(id))
  const setOpen = (next: boolean) => {
    setOpenState(next)
    writeOpen(id, next)
  }
  return [open, setOpen]
}

/**
 * Render a rail section's heading, and its body folding under it.
 *
 * @param props Component props.
 * @param props.title The section's name.
 * @param props.glyph Its mark, in the glyph column.
 * @param props.open Whether it's open.
 * @param props.onToggle Open or shut it; absent, the heading doesn't fold (the popover).
 * @param props.status A word or two after the name while the section works.
 * @param props.tools Buttons at the heading's right end.
 * @param props.className Extra classes for the heading.
 * @param props.children The section's body.
 * @returns The section.
 */
export default function RailSection({
  title,
  glyph,
  open,
  onToggle,
  status,
  tools,
  className,
  children,
}: {
  title: string
  glyph: ReactNode
  open: boolean
  onToggle?: () => void
  status?: ReactNode
  tools?: ReactNode
  className?: string
  children: ReactNode
}) {
  const label = (
    <>
      <span className="rail-glyph" aria-hidden="true">
        {glyph}
      </span>
      <span className="rail-section-name">{title}</span>
      {status}
    </>
  )
  return (
    <>
      <div className={`rail-heading rail-heading-glyph rail-section-heading ${className ?? ''}`}>
        {onToggle ? (
          <button
            type="button"
            className="rail-section-toggle"
            aria-expanded={open}
            title={open ? `Fold ${title} away` : `Show ${title}`}
            onClick={onToggle}
          >
            {label}
            <svg
              className="rail-section-caret"
              viewBox="0 0 16 16"
              aria-hidden="true"
              style={{ transform: open ? 'rotate(90deg)' : undefined }}
            >
              <path d="m6 3 5 5-5 5" />
            </svg>
          </button>
        ) : (
          <span className="rail-section-toggle is-static">{label}</span>
        )}
        {tools}
      </div>
      {onToggle ? <Fold open={open}>{children}</Fold> : children}
    </>
  )
}
