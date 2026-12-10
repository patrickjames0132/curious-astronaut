/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Compact author metadata with an accessible disclosure for the complete list.
 * Opening and closing it eases the line's height (v9.41.0, Patrick) rather than jumping.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useId, useLayoutEffect, useRef, useState } from 'react'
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
    line.animate(
      [
        { height: `${from}px`, overflow: 'hidden' },
        { height: `${to}px`, overflow: 'hidden' },
      ],
      { duration: EASE_MS, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    )
  }, [expanded])

  return (
    <span className="author-list" ref={root}>
      <span id={textId}>{long && !expanded ? `${preview}…` : authors}</span>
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
