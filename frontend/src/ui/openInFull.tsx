/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The pieces of "open in full", the view a click on a card opens over its
 * darkened page (Patrick: "sort of like a full screen view"): the timings
 * and easing of its two steps each way (slide to the middle as it is, then
 * grow; fold, then slide home), the checks and transform the motion needs,
 * and the pyramid cards' expand / collapse mark. Shared by the Criticisms
 * card's pairs (v9.96.0) and Frontier's open questions (v9.101.0).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** How long a card takes to slide between the page and the full view:
 *  unhurried (Patrick: slow it down). */
export const MOVE_MS = 760

/** How long its cards take to grow or fold, there. */
export const GROW_MS = 600

/** Ease in and out (cubic): a slow start up to speed, then a slow settle,
 *  for the slide and the growing alike. */
export const OPEN_EASE = 'cubic-bezier(0.65, 0, 0.35, 1)'

/**
 * Whether an element can be animated: not under reduced motion, and only
 * where the Web Animations API is there (not jsdom).
 *
 * @param element The element.
 * @returns Whether to animate it.
 */
export function canAnimate(element: HTMLElement | null): element is HTMLElement {
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  return !!element && !still && typeof element.animate === 'function'
}

/**
 * The move that puts an element where another is, as a transform.
 *
 * @param from Where it should seem to be.
 * @param to The element as laid out.
 * @returns The translation.
 */
export function shiftTo(from: HTMLElement, to: HTMLElement): string {
  const source = from.getBoundingClientRect()
  const box = to.getBoundingClientRect()
  return `translate(${source.left - box.left}px, ${source.top - box.top}px)`
}

/**
 * The expand or collapse mark, as the Knowledge Graph's pyramid cards draw
 * it: two chevrons on the diagonal, no shafts, pointing out to the corners
 * (expand) or in to the centre (collapse).
 *
 * @param props Component props.
 * @param props.collapse Point the chevrons in.
 * @returns The mark.
 */
export function ResizeMark({ collapse }: { collapse: boolean }) {
  const centre = 8
  const reach = 5.5
  const gap = 1.5
  const head = 3.5
  const path = [-1, 1]
    .map((sign) => {
      // Each chevron's tip where it points, its arms back along the axes.
      const tip = centre + sign * (collapse ? gap : reach)
      const back = collapse ? sign : -sign
      return `M${tip + back * head} ${tip}L${tip} ${tip}L${tip} ${tip + back * head}`
    })
    .join('')
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d={path}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
