/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The pieces of "open in full", the view a click on a card opens over its
 * darkened page (Patrick: "sort of like a full screen view"): the timings
 * and easing of its two steps each way (slide to the middle as it is, then
 * grow; fold, then slide home), the checks and transform the motion needs,
 * and the pyramid cards' expand / collapse mark. Shared by the Criticisms
 * card's pairs (v9.96.0) and Frontier's open questions (v9.101.0); since
 * v9.104.0 the view itself too (`FullView`), which each had its own copy
 * of, so a fix to its motion lands in both.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react'
import { createPortal } from 'react-dom'
import './openInFull.css'

/** How long a card takes to slide between the page and the full view:
 *  unhurried (Patrick: slow it down; then, 2026-12-22, a little quicker,
 *  760 → 640). openInFull.css's dim fades over the same. */
export const MOVE_MS = 640

/** How long its cards take to grow or fold, there (600 → 500 with the
 *  slide; the dim's fade-out waits this long). */
export const GROW_MS = 500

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

/**
 * A card in full, over its darkened page (Patrick: "sort of like a full
 * screen view"), in two steps each way: it first slides from its place on
 * the page to the middle as it is, then grows to show everything, never
 * taller than the window less a margin. A click on the dark, Esc, or the
 * collapse mark plays it backwards: it folds where it is, then slides home.
 *
 * What grows is the moved element itself (Frontier's question, held at its
 * page height until then), or the parts of it `grows` picks (the Criticisms
 * pair's two cards, which grow from their middles, level, so the arrow runs
 * centre to centre). Each folds back to the height of its twin on the page.
 *
 * @param props Component props.
 * @param props.sourceId The page element's DOM id: where it flies from and back to.
 * @param props.as The moved element's tag.
 * @param props.className Its classes; ` full` and ` expanded` are added.
 * @param props.grows The parts that grow, by selector; omitted, the element itself.
 * @param props.keep Clicks inside these don't close it (besides buttons and links).
 * @param props.label The dialog's name.
 * @param props.closeTitle The collapse mark's tooltip.
 * @param props.host Where the view covers, if not the nearest positioned ancestor.
 * @param props.onClosed Called once it is back on the page.
 * @param props.children The card's insides, the same as on the page.
 * @returns The view.
 */
export function FullView({
  sourceId,
  as: Tag = 'div',
  className,
  grows,
  keep,
  label,
  closeTitle,
  host,
  onClosed,
  children,
}: {
  sourceId: string
  as?: 'div' | 'article'
  className: string
  grows?: string
  keep: string
  label: string
  closeTitle: string
  host?: HTMLElement
  onClosed: () => void
  children: ReactNode
}) {
  const moved = useRef<HTMLElement>(null)
  const source = useCallback(() => document.getElementById(sourceId), [sourceId])
  // The page element's size, kept: only the height changes as it opens.
  const [frame] = useState(() => {
    const box = source()?.getBoundingClientRect()
    return box ? { width: box.width, height: box.height } : null
  })
  const [expanded, setExpanded] = useState(false)
  const [closing, setClosing] = useState(false)
  // Whether a step is under way (a close waits for the opening to finish).
  const busy = useRef(true)
  // The heights before growing or folding, glided from; and what to do
  // once done.
  const heightsBefore = useRef<number[] | null>(null)
  const afterGlide = useRef<(() => void) | null>(null)
  const parts = (root: HTMLElement | null): HTMLElement[] => {
    if (!root) return []
    return grows ? Array.from(root.querySelectorAll<HTMLElement>(grows)) : [root]
  }
  const heights = (root: HTMLElement | null) =>
    parts(root).map((part) => part.getBoundingClientRect().height)

  // First step in: slide, as it is, from the page to the middle; then grow.
  useLayoutEffect(() => {
    const element = moved.current
    const from = source()
    const grow = () => {
      heightsBefore.current = heights(moved.current)
      setExpanded(true)
    }
    if (!canAnimate(element) || !from) {
      grow()
      return
    }
    element
      .animate([{ transform: shiftTo(from, element) }, { transform: 'none' }], {
        duration: MOVE_MS,
        easing: OPEN_EASE,
      })
      .finished.then(grow, grow)
    // Once, as it opens: the view is keyed by what it shows.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [source])

  // Growing (or folded back): each part glides from its old height.
  useLayoutEffect(() => {
    const before = heightsBefore.current
    const after = afterGlide.current
    heightsBefore.current = null
    afterGlide.current = null
    if (!before) {
      after?.()
      return
    }
    const finish = () => {
      busy.current = false
    }
    const glides = canAnimate(moved.current)
      ? parts(moved.current).map((part, index) =>
          part.animate(
            [
              { height: `${before[index]}px` },
              { height: `${part.getBoundingClientRect().height}px` },
            ],
            { duration: GROW_MS, easing: OPEN_EASE },
          ),
        )
      : []
    if (!glides.length) finish()
    else Promise.all(glides.map((glide) => glide.finished)).then(finish, finish)
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded])

  const close = useCallback(() => {
    if (busy.current) return
    busy.current = true
    setClosing(true)
    const from = source()
    // First step out: fold to the page heights where it is, still laid out
    // expanded, so it shrinks in place: the growing, backwards. Folding in
    // the collapsed layout would jump each part's top.
    const pageHeights = heights(from)
    const folds =
      canAnimate(moved.current) && pageHeights.length
        ? parts(moved.current).map((part, index) =>
            part.animate(
              [
                { height: `${part.getBoundingClientRect().height}px` },
                { height: `${pageHeights[index]}px` },
              ],
              { duration: GROW_MS, easing: OPEN_EASE, fill: 'forwards' },
            ),
          )
        : []
    // Second step out, once folded and laid out collapsed again: slide home.
    afterGlide.current = () => {
      folds.forEach((fold) => fold.cancel())
      const element = moved.current
      if (!canAnimate(element) || !from) {
        onClosed()
        return
      }
      element
        .animate([{ transform: 'none' }, { transform: shiftTo(from, element) }], {
          duration: MOVE_MS,
          easing: OPEN_EASE,
          fill: 'forwards',
        })
        .finished.then(onClosed, onClosed)
    }
    const collapse = () => setExpanded(false)
    if (!folds.length) collapse()
    else Promise.all(folds.map((fold) => fold.finished)).then(collapse, collapse)
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [onClosed, source])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      close()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [close])

  // Held to its page height until it grows, when it grows itself.
  const style = frame
    ? { width: frame.width, height: !grows && !expanded ? frame.height : undefined }
    : undefined
  const view = (
    <div
      className={`full-view${closing ? ' closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <div className="full-view-dim" aria-hidden="true" />
      <div
        className="full-view-stage"
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest(`${keep}, button, a`)) close()
        }}
      >
        {/* The card and its collapse mark, which rides its top-right corner
            as it grows and folds (Patrick, 2026-12-22: in the page's
            corner it sat far from the card). */}
        <div className="full-view-frame">
          <Tag
            ref={moved as Ref<HTMLDivElement>}
            className={`${className} full${expanded ? ' expanded' : ''}`}
            style={style}
          >
            {children}
          </Tag>
          <button
            type="button"
            className="full-view-close"
            onClick={close}
            title={closeTitle}
            aria-label="Close"
            autoFocus
          >
            <ResizeMark collapse />
          </button>
        </div>
      </div>
    </div>
  )
  return host ? createPortal(view, host) : view
}
