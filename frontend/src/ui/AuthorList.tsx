/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Compact author metadata with an accessible disclosure for the complete list.
 * Opening and closing it eases the line's height (v9.41.0, Patrick) rather than jumping.
 * Closing keeps the whole list on screen while the line eases shut (v9.73.0): swapping
 * to the preview first left only empty space to ease, so the text snapped back.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import './authorList.css'

/** How long the list takes to open or close, in ms. */
const EASE_MS = 220

/**
 * Show a bounded author preview, preserving the full list behind a disclosure.
 * @param props Component props.
 * @param props.authors The provider's unmodified author string.
 * @returns Author text and, for long lists, an expand/collapse button.
 */
export default function AuthorList({ authors }: { authors: string }) {
  const [expandedFor, setExpandedFor] = useState<string | null>(null)
  // Closing: the whole list stays up while the line eases down to the
  // preview's height, and gives way to the preview when it gets there.
  const [closing, setClosing] = useState(false)
  const textId = useId()
  const expanded = expandedFor === authors
  const long = authors.length > 160
  const prefix = authors.slice(0, 160)
  const boundary = Math.max(prefix.lastIndexOf(','), 0) || prefix.lastIndexOf(' ')
  const preview = prefix.slice(0, boundary > 0 ? boundary : 160).trimEnd()
  // The list sits inline in its card's line, so the line itself is what
  // grows: its height is taken before the toggle and eased to the new one.
  const root = useRef<HTMLSpanElement>(null)
  const heightBefore = useRef<number | null>(null)
  useLayoutEffect(() => {
    const line = root.current?.parentElement
    const from = heightBefore.current
    heightBefore.current = null
    if (!line || from === null || typeof line.animate !== 'function') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const to = line.getBoundingClientRect().height
    if (Math.abs(to - from) < 1) return
    // Measured with the preview in place; now the whole list goes back up
    // (before the paint) to be clipped down to it.
    const shutting = to < from
    if (shutting) setClosing(true)
    const easing = line.animate(
      [
        { height: `${from}px`, overflow: 'hidden' },
        { height: `${to}px`, overflow: 'hidden' },
      ],
      // Shutting, the line holds the preview's height past the end until the
      // preview is in: let go first and the whole list flashed back at full
      // height for a frame (Patrick, v9.73.0).
      {
        duration: EASE_MS,
        easing: 'cubic-bezier(0.2, 0, 0, 1)',
        fill: shutting ? 'forwards' : 'none',
      },
    )
    if (!shutting) return
    easing.onfinish = () => {
      flushSync(() => setClosing(false))
      easing.cancel()
    }
    return () => easing.cancel()
  }, [expanded])

  return (
    <span className="author-list" ref={root}>
      <span id={textId}>{long && !expanded && !closing ? `${preview}…` : authors}</span>
      {long && ' '}
      {long && (
        <button
          type="button"
          className="author-list-toggle"
          aria-expanded={expanded}
          aria-controls={textId}
          onClick={() => {
            heightBefore.current =
              root.current?.parentElement?.getBoundingClientRect().height ?? null
            setClosing(false)
            setExpandedFor(expanded ? null : authors)
          }}
        >
          {expanded ? 'Show fewer' : 'Show all authors'}{' '}
          <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
        </button>
      )}
    </span>
  )
}
