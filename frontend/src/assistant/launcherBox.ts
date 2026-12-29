/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Where the astronaut is on screen, for the floating chat (v9.15.0) to pop
 * out of and shrink back into.
 *
 * The two ends of that animation see him differently. **Closing**, he is
 * already back: the shell mounts him in the same commit that collapses the
 * chat, so the chat measures him where he stands. **Opening**, he is gone by
 * the time the chat lays out, whatever opened it (his own click, a
 * highlight's Explain, the full-screen chat taking the reader to a paper). So
 * the launcher notes his box as he leaves (`noteLauncherBox`, from a layout
 * effect's cleanup, while his element is still attached), and the chat reads
 * that note.
 *
 * Measured with offsets against his canvas, not `getBoundingClientRect` on
 * him: he pops in with a scale, and a box read mid-pop would be his scaled
 * one. The canvas's own box is read fresh each time, so a window resized
 * while the chat was open still lands the shrink on him.
 *
 * **Closed floating, he lands where the window was dragged** (Patrick):
 * `sendLauncherTo` posts the box he should take, and he picks it up as he
 * mounts (`takeLauncherArrival`), turning it into a spot on his own canvas,
 * which only he can measure.
 *
 * **Closed from a dock, he goes home** (Patrick): `sendLauncherHome` forgets
 * his dragged spot just before the chat closes, so he mounts in the corner.
 * His spot's storage key lives here for that reason; `AssistantLauncher`
 * reads and writes it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** A box on screen, in viewport pixels. */
export interface ScreenBox {
  left: number
  top: number
  width: number
  height: number
}

/** Where he was dragged to, remembered (`AssistantLauncher`). */
export const LAUNCHER_SPOT_KEY = 'ca.launcherSpot'

/** The launcher's wrapper, as the stylesheet and `AssistantLauncher` name it,
 *  or the large Nova that stands in for it in Skylab (`skylab/SkylabNova`). */
const LAUNCHER_SELECTOR = '.assistant-launcher-wrap, .skylab-nova-ask'

/** Where he was when he last left. */
let noted: ScreenBox | null = null

/** Where he is to land when he next mounts. */
let arrival: ScreenBox | null = null

/**
 * Measure the launcher, ignoring any transform it is animating through.
 *
 * @param element The launcher's wrapper.
 * @returns Its box on screen, or null when it isn't laid out.
 */
function measure(element: HTMLElement): ScreenBox | null {
  const canvas = element.offsetParent
  if (!canvas || !element.offsetWidth) return null
  const bounds = canvas.getBoundingClientRect()
  return {
    left: bounds.left + element.offsetLeft,
    top: bounds.top + element.offsetTop,
    width: element.offsetWidth,
    height: element.offsetHeight,
  }
}

/**
 * Remember where the launcher is, as it leaves.
 *
 * @param element The launcher's wrapper.
 */
export function noteLauncherBox(element: HTMLElement): void {
  noted = measure(element) ?? noted
}

/**
 * Where the astronaut is: measured when he is on screen, else where he was
 * when he last left.
 *
 * @returns His box, or null when he has never been seen.
 */
export function launcherBox(): ScreenBox | null {
  const element = document.querySelector<HTMLElement>(LAUNCHER_SELECTOR)
  return (element && measure(element)) ?? noted
}

/**
 * Send him back to his corner: forget where he was dragged. Called just
 * before the chat closes, so he mounts there.
 */
export function sendLauncherHome(): void {
  try {
    localStorage.removeItem(LAUNCHER_SPOT_KEY)
  } catch {
    // Blocked storage: he stays where he was.
  }
}

/**
 * Have him land at a box on screen the next time he mounts. Called just
 * before the chat closes.
 *
 * @param box Where he is to stand.
 */
export function sendLauncherTo(box: ScreenBox): void {
  arrival = box
}

/**
 * Take the box he was sent to, once.
 *
 * @returns The box, or null when he wasn't sent anywhere.
 */
export function takeLauncherArrival(): ScreenBox | null {
  const box = arrival
  arrival = null
  return box
}
