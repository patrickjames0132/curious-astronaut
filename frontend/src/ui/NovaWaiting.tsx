/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Nova, large, over a line of words, where a dialog has nothing to show yet
 * (the Library, Skills, Lookout), teleporting to and from its header (Patrick,
 * 2026-12-28): as this one leaves, the small one by the ✕ (`DialogHeader`'s
 * `art`) arrives, and back, one crossfade on one clock (`--motion-teleport`).
 *
 * What replaces it takes its place at once, so it can't stay to fade: it
 * leaves a copy of the picture on the dialog, exactly where it stood, which
 * fades over the new content and moves none of it. The words go at once. The
 * copy lives in the dialog, so one that closes takes it along. It
 * notes where it stands every frame: by the time it is told it's leaving, the
 * parts of the dialog that go with it may have gone, and moved it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { exitsCannotPlay } from './usePresence'

/** Longer than the fade: removes the copy even if its `animationend` is missed. */
const FALLBACK_MS = 600

/**
 * Leave a copy of a picture where it stands, fading out.
 *
 * @param picture The picture, still on the page.
 * @param box Where it stood.
 */
function leaveFading(picture: HTMLImageElement, box: DOMRect): void {
  const dialog = picture.closest('[role="dialog"]')
  if (!dialog || !box.width) return
  const ghost = document.createElement('img')
  ghost.src = picture.src
  ghost.alt = ''
  ghost.className = 'nova-leaving'
  // Its glow is in the ink of wherever it stood.
  ghost.style.filter = getComputedStyle(picture).filter
  dialog.append(ghost)
  const stand = () => {
    const holder = ghost.offsetParent ?? dialog
    const bounds = holder.getBoundingClientRect()
    ghost.style.left = `${box.left - bounds.left - holder.clientLeft + holder.scrollLeft}px`
    ghost.style.top = `${box.top - bounds.top - holder.clientTop + holder.scrollTop}px`
  }
  stand()
  // Again before the first paint, once the new content is in: a dialog that
  // resizes to it (Skills' editor) would carry the copy along.
  requestAnimationFrame(stand)
  ghost.style.width = `${box.width}px`
  ghost.style.height = `${box.height}px`
  ghost.addEventListener('animationend', () => ghost.remove())
  window.setTimeout(() => ghost.remove(), FALLBACK_MS)
}

/**
 * Render Nova waiting.
 *
 * @param props Component props.
 * @param props.picture The picture, by its URL.
 * @param props.className The place's own class.
 * @param props.children The words under it.
 * @returns The picture and the words.
 */
export default function NovaWaiting({
  picture,
  className,
  children,
}: {
  picture: string
  className: string
  children: ReactNode
}) {
  const image = useRef<HTMLImageElement>(null)
  // A layout effect's cleanup, so it is still on the page to measure.
  useLayoutEffect(() => {
    const here = image.current
    if (!here || exitsCannotPlay()) return
    let box = here.getBoundingClientRect()
    let frame = 0
    const note = () => {
      box = here.getBoundingClientRect()
      frame = requestAnimationFrame(note)
    }
    frame = requestAnimationFrame(note)
    return () => {
      cancelAnimationFrame(frame)
      leaveFading(here, box)
    }
  }, [])
  return (
    <div className={`nova-waiting ${className}`}>
      <img ref={image} src={picture} alt="" />
      <p>{children}</p>
    </div>
  )
}
