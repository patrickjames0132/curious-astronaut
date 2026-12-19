/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Fold a row of buttons to their icons when it doesn't fit (v9.78.0,
 * Patrick): the selection bar over a narrow canvas, the lesson's footer in a
 * narrow panel. Measured, not a breakpoint, since what a row holds varies.
 * Whenever its container is resized or its contents change, the row is laid
 * out in full once, before paint, and folds if that overflows; so the full
 * layout is never seen when it doesn't fit. Only the container is watched:
 * a row's own size changes as it folds, which would measure it again.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

/**
 * Whether a row should show its icons alone.
 *
 * @param rowRef The row.
 * @param overflows Whether the row, laid out in full, is too wide.
 * @param contents What the row holds, by value: a change measures again.
 * @returns True when it should fold.
 */
export function useFold(
  rowRef: RefObject<HTMLElement | null>,
  overflows: (row: HTMLElement) => boolean,
  contents: readonly unknown[],
): boolean {
  const [folded, setFolded] = useState(false)
  const [resized, setResized] = useState(0)
  const measuring = useRef(false)

  useEffect(() => {
    const container = rowRef.current?.parentElement
    if (!container || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() => setResized((count) => count + 1))
    observer.observe(container)
    return () => observer.disconnect()
  }, [rowRef])

  useLayoutEffect(() => {
    measuring.current = true
    setFolded(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the contents, by value
  }, [resized, ...contents])
  useLayoutEffect(() => {
    const row = rowRef.current
    if (!measuring.current || folded || !row) return
    measuring.current = false
    if (overflows(row)) setFolded(true)
  })
  return folded
}
