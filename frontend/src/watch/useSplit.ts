/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The line between the inbox's message list and its reading pane, dragged
 * (v10.23.0, Patrick: "so that I can expand/collapse whichever side for more
 * space"), held to each side's floor so neither hides the other (Patrick:
 * folding a side away by drag lost it). Arrow keys move it, Home and End
 * take it to either floor, a double-click puts it back. The place is
 * remembered across sessions (localStorage); the grid's own `clamp` keeps
 * both floors when the window narrows under a remembered width.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'

/** Where the list's width is kept. */
export const SPLIT_KEY = 'curious-astronaut.watch.split'

/** The list's width before any drag, px. */
export const SPLIT_DEFAULT = 340

/** The narrowest the list may be, px. */
export const LIST_MIN = 220

/** The narrowest the reading pane may be, px. */
export const READING_MIN = 320

/** A keypress's step, px. */
const STEP = 24

/**
 * Where a drag to `offset` leaves the list, in a mail panel `width` wide:
 * held to the list's floor and the reading pane's.
 *
 * @param offset The pointer's distance from the panel's left edge, px.
 * @param width The panel's width, px.
 * @returns The list's width, px.
 */
export function splitAt(offset: number, width: number): number {
  return Math.round(Math.min(Math.max(offset, LIST_MIN), Math.max(LIST_MIN, width - READING_MIN)))
}

/**
 * The grid's columns for a split, the floors kept by the grid itself.
 *
 * @param split The list's width, px.
 * @returns The `grid-template-columns`.
 */
export function columns(split: number): string {
  return `clamp(${LIST_MIN}px, ${split}px, calc(100% - ${READING_MIN + 9}px)) 9px minmax(0, 1fr)`
}

/** What the panel needs from the split. */
export interface Split {
  /** The list's width, px. */
  split: number
  /** True mid-drag: the grid doesn't animate then. */
  dragging: boolean
  /** The line's handlers: drag, keys, and a double-click to put it back. */
  handle: {
    onPointerDown: (event: ReactPointerEvent) => void
    onKeyDown: (event: KeyboardEvent) => void
    onDoubleClick: () => void
  }
}

/**
 * The split, dragged within `panel`.
 *
 * @param panel The mail panel the line divides.
 * @returns The split and its handle's wiring.
 */
export function useSplit(panel: RefObject<HTMLElement | null>): Split {
  const [split, setSplit] = useState<number>(() => {
    const stored = localStorage.getItem(SPLIT_KEY)
    const value = stored === null ? NaN : Number(stored)
    return Number.isFinite(value) ? value : SPLIT_DEFAULT
  })
  const [dragging, setDragging] = useState(false)
  const latest = useRef(split)
  latest.current = split

  const keep = useCallback((value: number) => {
    setSplit(value)
    localStorage.setItem(SPLIT_KEY, String(value))
  }, [])

  useEffect(() => {
    if (!dragging) return
    const onMove = (event: PointerEvent) => {
      const box = panel.current?.getBoundingClientRect()
      if (box) setSplit(splitAt(event.clientX - box.left, box.width))
    }
    const onUp = () => {
      setDragging(false)
      localStorage.setItem(SPLIT_KEY, String(latest.current))
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [dragging, panel])

  const onPointerDown = useCallback((event: ReactPointerEvent) => {
    event.preventDefault()
    setDragging(true)
  }, [])

  const onKeyDown = useCallback(
    (event: KeyboardEvent) => {
      const width = panel.current?.getBoundingClientRect().width ?? 0
      const now = splitAt(latest.current, width)
      const moves: Record<string, () => number> = {
        ArrowLeft: () => splitAt(now - STEP, width),
        ArrowRight: () => splitAt(now + STEP, width),
        Home: () => LIST_MIN,
        End: () => splitAt(width, width),
      }
      const move = moves[event.key]
      if (!move) return
      event.preventDefault()
      keep(move())
    },
    [panel, keep],
  )

  const onDoubleClick = useCallback(() => keep(SPLIT_DEFAULT), [keep])

  return { split, dragging, handle: { onPointerDown, onKeyDown, onDoubleClick } }
}
