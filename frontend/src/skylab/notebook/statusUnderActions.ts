/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The notebook bar's "Saved" lined up under its buttons (v9.41.0, Patrick).
 * In a narrow pane the bar wraps: the buttons wrap among themselves, and
 * the save status drops to a line of its own, pushed to the bar's right
 * edge. But a wrapped row of buttons stops short of that edge, so "Saved"
 * hung out past them. It should end where the farthest-right button ends.
 * CSS can't tell where wrapped items stop (a wrapping box is as wide as
 * its line), so this measures them and gives the status the difference as
 * a right margin, again whenever the bar's size changes.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useLayoutEffect, type RefObject } from 'react'

/**
 * How far the status should stand in from the bar's right edge.
 *
 * @param status The status's box, with no margin of its own.
 * @param buttons The boxes of the bar's buttons.
 * @returns The right margin, in px: 0 while the status shares a line with
 *   the buttons, or when they reach as far as it does.
 */
export function statusInset(status: DOMRect, buttons: DOMRect[]): number {
  if (!buttons.length) return 0
  const lowest = Math.max(...buttons.map((box) => box.bottom))
  // On a line of its own only once it sits below every button.
  if (status.top < lowest - 1) return 0
  const reach = Math.max(...buttons.map((box) => box.right))
  return Math.max(0, status.right - reach)
}

/**
 * Keep the status under the buttons' right end.
 *
 * @param actions The bar's group of buttons.
 * @param status The save status.
 */
export function useStatusUnderActions(
  actions: RefObject<HTMLElement | null>,
  status: RefObject<HTMLElement | null>,
): void {
  useLayoutEffect(() => {
    const group = actions.current
    const word = status.current
    if (!group || !word || typeof ResizeObserver === 'undefined') return
    const align = () => {
      word.style.marginRight = ''
      const inset = statusInset(
        word.getBoundingClientRect(),
        [...group.children].map((child) => child.getBoundingClientRect()),
      )
      if (inset > 0) word.style.marginRight = `${inset}px`
    }
    align()
    // The bar for the pane's width; the group for its buttons' labels
    // coming and going (a container query) at the same width.
    const observer = new ResizeObserver(align)
    observer.observe(group)
    if (group.parentElement) observer.observe(group.parentElement)
    return () => observer.disconnect()
  }, [actions, status])
}
