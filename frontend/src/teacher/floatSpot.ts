/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Where the floating chat window (v9.15.0) sits over the view: opened
 * **beside the astronaut** (Patrick), and then wherever it is dragged.
 *
 * **Beside him means in his place.** He is hidden while the chat is open, so
 * the window takes the corner of the view he is nearest and is pinned at his
 * matching corner: dragged to the bottom left, he opens a window whose
 * bottom-left corner is his. It reads as Nova unfolding into the chat, and
 * the window always opens toward the middle of the view, never off its edge.
 * It is then kept a margin inside the view.
 *
 * **Kept from the top-right**, as the astronaut's own spot is
 * (`AssistantLauncher`): the window's left edge is its resize handle, and a
 * right-anchored box grows leftward under the pointer the way the docked
 * panel does. The inline style clamps the spot again in CSS, so a view that
 * shrinks while the window is open never loses it.
 *
 * **Closed after a drag, the astronaut lands in the window's place**
 * (`launcherInWindow`), the same rule run backward, so he and the window
 * keep handing the spot to each other.
 *
 * Pure: the caller measures, this places.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { CSSProperties } from 'react'
import type { ScreenBox } from '../assistant/launcherBox'

/** The window's distance from the view's top-right corner, in pixels. */
export interface FloatSpot {
  top: number
  right: number
}

/** How far inside the view's edges the window is kept. */
export const FLOAT_MARGIN = 12

/**
 * Keep a spot inside the view, a margin from every edge; when the view is too
 * small for that, the window keeps to the top-right margins.
 *
 * @param spot Where it is asked to go.
 * @param view The view's width and height.
 * @param view.width The view's width.
 * @param view.height The view's height.
 * @param panel The window's width and height.
 * @param panel.width The window's width.
 * @param panel.height The window's height.
 * @returns The spot, kept inside.
 */
export function clampSpot(
  spot: FloatSpot,
  view: { width: number; height: number },
  panel: { width: number; height: number },
): FloatSpot {
  const keep = (value: number, room: number) =>
    Math.round(Math.max(FLOAT_MARGIN, Math.min(value, room - FLOAT_MARGIN)))
  return {
    top: keep(spot.top, view.height - panel.height),
    right: keep(spot.right, view.width - panel.width),
  }
}

/**
 * Where the window opens: in the astronaut's place, pinned at his corner
 * nearest the view's own.
 *
 * @param view The view's box on screen.
 * @param panel The window's width and height.
 * @param panel.width The window's width.
 * @param panel.height The window's height.
 * @param nova The astronaut's box on screen.
 * @returns The spot beside him, kept inside the view.
 */
export function besideLauncher(
  view: ScreenBox,
  panel: { width: number; height: number },
  nova: ScreenBox,
): FloatSpot {
  const novaLeft = nova.left - view.left
  const novaTop = nova.top - view.top
  const onLeft = novaLeft + nova.width / 2 < view.width / 2
  const onTop = novaTop + nova.height / 2 < view.height / 2
  const left = onLeft ? novaLeft : novaLeft + nova.width - panel.width
  const top = onTop ? novaTop : novaTop + nova.height - panel.height
  return clampSpot({ top, right: view.width - left - panel.width }, view, panel)
}

/**
 * Where the astronaut lands when a dragged window closes: the mirror of
 * `besideLauncher`, his box pinned at the window's corner nearest the view's
 * own, so the next open puts the window back where it was left.
 *
 * @param view The view's box on screen.
 * @param chat The window's box on screen.
 * @param size His width and height.
 * @returns His box on screen.
 */
export function launcherInWindow(view: ScreenBox, chat: ScreenBox, size: number): ScreenBox {
  const onLeft = chat.left + chat.width / 2 < view.left + view.width / 2
  const onTop = chat.top + chat.height / 2 < view.top + view.height / 2
  return {
    left: onLeft ? chat.left : chat.left + chat.width - size,
    top: onTop ? chat.top : chat.top + chat.height - size,
    width: size,
    height: size,
  }
}

/**
 * The inline position for a spot, clamped again in CSS against the view's
 * live size (`--panel-width`, the window's width; `--float-height`, its
 * height, teacher.css).
 *
 * @param spot The spot, or null for the stylesheet's top-right corner.
 * @returns The style, or nothing for the corner.
 */
export function spotStyle(spot: FloatSpot | null): CSSProperties {
  if (!spot) return {}
  const edge = `${FLOAT_MARGIN}px`
  return {
    top: `clamp(${edge}, ${spot.top}px, calc(100% - var(--float-height) - ${edge}))`,
    right: `clamp(${edge}, ${spot.right}px, calc(100% - var(--panel-width) - ${edge}))`,
  }
}
