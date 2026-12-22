/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A reusable, data-driven coach-mark tour: dims the screen, spotlights one
 * target element at a time, and anchors an explainer bubble beside it, with
 * Back / Next, a step counter, a title that doubles as a jump-to-any-stop
 * select, a Skip link, and a ✕ — the Yotpo-style product tour. Purely
 * presentational over a `steps` array; the caller owns when it mounts
 * (mounting starts the tour) and what "seen" means (`onClose`).
 *
 * Steps whose target selector matches nothing — or matches an element that is
 * currently hidden — are skipped, so one step list can describe optional UI
 * (a slider that only renders on multi-year graphs, a panel that may be
 * collapsed) without the tour ever pointing at a blank spot.
 *
 * **It renders into `document.body`** (a portal), wherever it is mounted.
 * Its spotlight and bubble are `position: fixed` and placed from viewport
 * rects, which only holds while no ancestor is a containing block for fixed
 * descendants. The settings modal mounts its tour inside itself, and its
 * `modal-in` entrance animates `transform` with fill `both` (v8.11.0), which
 * makes the modal exactly such an ancestor: the spotlight landed offset by
 * the modal's own position and missed every target (fixed in v8.16.0).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePresence } from '../ui/usePresence'
import './tour.css'

/** One stop on a tour. */
export interface TourStep {
  /** CSS selector of the element this step spotlights; no match = skipped. */
  target: string
  /** The bubble's heading. */
  title: string
  /** The bubble's body text. */
  body: string
  /** Short points listed under the body, one per line (v9.81.0): for a
   *  stop that sums up several things, like a graph's help ⓘ. */
  bullets?: string[]
  /** What this step needs the caller to stage first (open a drawer/panel) —
   *  passed to `onStage` on entry. A staged step's target is allowed to be
   *  absent at mount; the tour polls for it briefly after staging. */
  stage?: string
  /** Selector that must match at mount for a *staged* step to join the walk —
   *  its own target only exists after staging, so presence is judged by this
   *  proxy instead (e.g. the panel's own toggle button). */
  presentIf?: string
  /** Only with Nova set up (`'nova'`), or only without (`'keyless'`): a stop
   *  that teaches Nova goes when no AI model is configured, and its keyless
   *  twin takes its place (v9.45.0). Applied by `forNova` in `steps.ts`. */
  needs?: 'nova' | 'keyless'
}

/** Props for {@link Tour}. */
export interface TourProps {
  /** The stops, in order; absent/hidden targets are skipped at mount. */
  steps: TourStep[]
  /** Close the tour. `completed` is true when the user walked to the end
   *  (Done), false for Skip / ✕ / Esc — callers usually persist "seen"
   *  either way, so re-runs stay a deliberate "?" click. */
  onClose: (completed: boolean) => void
  /** Called with the entering step's `stage` on every step change —
   *  `undefined` when the step needs nothing, so the caller can put staged
   *  UI away again. */
  onStage?: (stage: string | undefined) => void
}

/** How far the spotlight halo extends past the target's box, px. */
const SPOTLIGHT_PAD = 6
/** Gap between the spotlight edge and the bubble, px. */
const BUBBLE_GAP = 14
/** The bubble's CSS width (kept in sync with .tour-bubble), for placement. */
const BUBBLE_WIDTH = 300
/** Fallback bubble height for placement until the real one is measured, px. */
const BUBBLE_EST_HEIGHT = 210
/** Target polling: a staged panel needs a beat to mount before its target
 *  can be measured; a step whose target never shows within the window is
 *  dropped from the walk. Staged steps get a longer window — their content
 *  can be lazy-loaded (the detail panel's sections hydrate after selection),
 *  not just waiting on a mount. */
const MEASURE_RETRY_MS = 60
const MEASURE_TRIES = 8
const STAGED_MEASURE_TRIES = 25

/**
 * Whether a matched element can actually be pointed at right now.
 *
 * `checkVisibility` catches `display: none` ancestors (a collapsed panel's
 * lecture grid) and `visibility: hidden`; jsdom doesn't implement it, so its
 * absence counts as visible — the tests build presence, not pixels.
 *
 * @param element The step's resolved target.
 * @returns True when the element is safe to spotlight.
 */
function isVisible(element: Element): boolean {
  return element.checkVisibility?.() ?? true
}

/**
 * Where a glide back is headed, per box, for as long as it's under way. A
 * stop that arrives mid-glide (two scrolling stops in a row: the Reader's
 * notes, then its citation) would otherwise note where the box happens to be
 * on its way back as the place to return to, and every later stop inherited
 * that halfway point: the walk's last glide back "stops just shy" of the top
 * (Patrick, 2026-11-30).
 */
const RETURNING = new WeakMap<Element, { top: number; left: number; until: number }>()
/** Long enough for a smooth scroll to finish. */
const RETURN_MS = 1500
/** Until when some glide back may still be moving the page. */
let returningUntil = 0

/**
 * Where a box is, or where it's gliding back to if it's on its way.
 *
 * @param box A scrolling box.
 * @returns Its resting scroll offsets.
 */
function restingScroll(box: Element): { top: number; left: number } {
  const returning = RETURNING.get(box)
  if (returning && returning.until > performance.now()) return returning
  return { top: box.scrollTop, left: box.scrollLeft }
}

/**
 * Note the scroll position of every scrolling ancestor of an element (and the
 * page's), so a stop that scrolls its target into view can put them back.
 *
 * @param element The target about to be scrolled into view.
 * @returns Puts each one back where it was.
 */
function rememberScroll(element: Element): () => void {
  const saved: { box: Element; top: number; left: number }[] = []
  for (let box = element.parentElement; box; box = box.parentElement) {
    if (box.scrollHeight > box.clientHeight || box.scrollWidth > box.clientWidth)
      saved.push({ box, ...restingScroll(box) })
  }
  const pageTop = window.scrollY
  const pageLeft = window.scrollX
  return () => {
    const behavior = scrollBehavior()
    for (const { box, top, left } of saved) {
      if (!box.isConnected) continue
      RETURNING.set(box, { top, left, until: performance.now() + RETURN_MS })
      returningUntil = performance.now() + RETURN_MS
      if (box.scrollTo) box.scrollTo({ top, left, behavior })
      else {
        box.scrollTop = top
        box.scrollLeft = left
      }
    }
    if (window.scrollY !== pageTop || window.scrollX !== pageLeft)
      window.scrollTo({ top: pageTop, left: pageLeft, behavior })
  }
}

/** How long a scrolling stop waits for its target before showing anyway. */
const ARRIVAL_FALLBACK_MS = 1200

/** The spotlight with no hole: the dimmer alone, while a stop's page glides. */
const DIM_ONLY = { top: '50%', left: '50%', width: 0, height: 0 }

/**
 * Whether a rect has scrolled into the window: wholly, or for one taller
 * than the window, in part.
 *
 * @param rect The target's rect.
 * @returns True once it's there.
 */
function inWindow(rect: DOMRect): boolean {
  return rect.height > window.innerHeight
    ? rect.top < window.innerHeight && rect.bottom > 0
    : rect.top >= 0 && rect.bottom <= window.innerHeight
}

/**
 * Smooth, unless the reader asked for less motion.
 *
 * @returns The scroll behavior to use.
 */
function scrollBehavior(): ScrollBehavior {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
}

/**
 * Whether an element shows inside the window and every box that clips it:
 * wholly, or, for one taller than the frame (the Reader's whole page), in
 * part. Such a target counting as off screen once scrolled it to its own
 * middle, cutting short the glide back to the top the stop before had
 * started (Patrick: it "stops just shy of it").
 *
 * @param element The target.
 * @returns True when nothing needs scrolling to show it.
 */
function onScreen(element: Element): boolean {
  const rect = element.getBoundingClientRect()
  const shows = (top: number, bottom: number) =>
    rect.height > bottom - top
      ? rect.top < bottom && rect.bottom > top
      : rect.top >= top && rect.bottom <= bottom
  if (!shows(0, window.innerHeight)) return false
  for (let box = element.parentElement; box; box = box.parentElement) {
    if (box.scrollHeight <= box.clientHeight) continue
    const frame = box.getBoundingClientRect()
    if (!shows(frame.top, frame.bottom)) return false
  }
  return true
}

/**
 * Render the coach-mark overlay for the steps whose targets exist.
 *
 * @returns The tour overlay, or null when no step has a visible target.
 */
export default function Tour({ steps, onClose, onStage }: TourProps) {
  // Resolve once, AFTER the mount commit (an effect, not render-time memo —
  // when the tour mounts in the same commit as its targets, querySelector
  // during render sees none of them). null = not resolved yet. A tour is
  // short-lived, so mid-run DOM churn is handled per-step (below), not by
  // re-resolving the whole list. A staged step's own target may not exist
  // until its panel opens, so its presence is judged by its `presentIf`
  // proxy (or assumed, when it has none).
  const [stops, setStops] = useState<TourStep[] | null>(null)
  const [index, setIndex] = useState(0)
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null)
  // A stop that scrolls its target into view rides along with it: nothing
  // shows (bar the dimmer) until the target has scrolled into the window,
  // and then the spotlight sticks to it with no easing, as if part of the
  // page (Patrick, 2026-11-30: the box and bubble arriving first while the
  // paper slid in behind them looked buggy).
  const [riding, setRiding] = useState(false)
  const [arrived, setArrived] = useState(true)
  // The bubble's real height, measured after paint — placement needs it to
  // decide above-vs-below and to clamp without pinching off at the viewport
  // bottom (bodies vary in length per step).
  const bubbleRef = useRef<HTMLDivElement | null>(null)
  const [bubbleHeight, setBubbleHeight] = useState(BUBBLE_EST_HEIGHT)
  useLayoutEffect(() => {
    if (bubbleRef.current) setBubbleHeight(bubbleRef.current.offsetHeight)
  }, [index, targetRect])
  // Quitting fades the whole overlay out before the caller unmounts it
  // (Patrick, 2026-12-22): `leaving` holds how the tour ended (finished or
  // not) while the exit plays, and `usePresence` says when it's done — at
  // once under reduced motion, where no exit plays.
  const [leaving, setLeaving] = useState<boolean | null>(null)
  const presence = usePresence(leaving === null)
  const close = useCallback((completed: boolean) => {
    setLeaving((current) => current ?? completed)
  }, [])
  useEffect(() => {
    if (!presence.present && leaving !== null) onClose(leaving)
  }, [presence.present, leaving, onClose])
  useEffect(() => {
    setStops(
      steps.filter((step) => {
        // presentIf tests EXISTENCE, not visibility — it gates on the data
        // condition (a picker only renders once there's something to pick),
        // while staging is what makes the element visible when reached.
        if (step.presentIf) return document.querySelector(step.presentIf) !== null
        if (step.stage !== undefined) return true // staged, no proxy: assume stageable
        const element = document.querySelector(step.target)
        return element !== null && isVisible(element)
      }),
    )
    // A new list is a new tour (the caller swapped phases) — start it over.
    setIndex(0)
  }, [steps])

  const step = stops?.[index]

  // Nothing to point at (no graph tools on screen) — close immediately rather
  // than rendering an empty dimmer.
  useEffect(() => {
    if (stops !== null && stops.length === 0) onClose(false)
  }, [stops, onClose])

  // Tell the caller what the entering step needs staged (its drawer/panel
  // opened) — undefined for steps that need nothing, so staged UI gets put
  // away again as the walk moves on.
  useEffect(() => {
    onStage?.(step?.stage)
  }, [step, onStage])

  // Measure the active step's target, polling briefly: a staged panel mounts
  // a beat after `onStage` asks for it, and a target that vanished mid-tour
  // gets the same grace window before its stop is dropped from the walk.
  // Once found, the target is tracked every animation frame rather than on
  // resize/scroll alone: on a fresh window the first-launch tour starts while
  // the layout is still settling (web fonts swapping in, panels animating
  // open), none of which fires an event, so a once-measured rect went stale
  // and the spotlight sat beside its target.
  useEffect(() => {
    if (!stops || !step) return undefined
    // The last stop's glide back may still be moving the page under this
    // one's target: stick to it rather than easing after it.
    setRiding(performance.now() < returningUntil)
    setArrived(true)
    let tries = 0
    let timer: number | undefined
    let frame: number | undefined
    let lastRect: DOMRect | null = null
    // Where everything that can scroll sat before this stop brought its
    // target into view, put back when the walk moves on (Patrick,
    // 2026-11-30: a stop deep in the paper shouldn't leave you there).
    let restore: (() => void) | null = null
    let waiting = false
    let arrivalTimer: number | undefined
    // The element under the spotlight carries `data-tour-spot` while it's
    // there, so CSS can show what normally waits for a hover (the rail's ⋮
    // and ＋) while the stop is explaining it.
    let spotlit: Element | null = null
    const maxTries = step.stage !== undefined ? STAGED_MEASURE_TRIES : MEASURE_TRIES
    const track = (element: Element) => {
      if (!element.isConnected || !isVisible(element)) {
        // Gone from under the spotlight: back to polling, same grace window.
        lastRect = null
        attempt()
        return
      }
      const rect = element.getBoundingClientRect()
      if (waiting && inWindow(rect)) {
        waiting = false
        setArrived(true)
      }
      if (
        !lastRect ||
        rect.top !== lastRect.top ||
        rect.left !== lastRect.left ||
        rect.width !== lastRect.width ||
        rect.height !== lastRect.height
      ) {
        lastRect = rect
        setTargetRect(rect)
      }
      frame = window.requestAnimationFrame(() => track(element))
    }
    const attempt = () => {
      const element = document.querySelector(step.target)
      if (element && isVisible(element)) {
        // Bring a below-the-fold section (deep in a scrollable panel) into
        // view first — once, on arrival, so it never fights the user's scroll.
        // Glided there, centred, like the Reader's own jumps (Patrick,
        // 2026-11-30), and only when it's off screen: one already in view
        // stays put rather than being nudged to the middle.
        if (!restore && !onScreen(element)) {
          restore = rememberScroll(element)
          waiting = true
          setRiding(true)
          setArrived(false)
          // A target the glide can't bring wholly into the window still
          // shows, rather than leaving the stop blank.
          arrivalTimer = window.setTimeout(() => {
            waiting = false
            setArrived(true)
          }, ARRIVAL_FALLBACK_MS)
          element.scrollIntoView?.({ block: 'center', behavior: scrollBehavior() })
        }
        if (spotlit !== element) {
          spotlit?.removeAttribute('data-tour-spot')
          spotlit = element
          element.setAttribute('data-tour-spot', '')
        }
        track(element)
        return
      }
      setTargetRect(null)
      if (tries < maxTries) {
        tries += 1
        timer = window.setTimeout(attempt, MEASURE_RETRY_MS)
        return
      }
      // Never appeared (or vanished for good): drop the stop, stay in bounds.
      setStops((current) => current && current.filter((other) => other !== step))
      setIndex((current) => Math.min(current, Math.max(stops.length - 2, 0)))
    }
    attempt()
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(arrivalTimer)
      if (frame !== undefined) window.cancelAnimationFrame(frame)
      spotlit?.removeAttribute('data-tour-spot')
      restore?.()
    }
  }, [stops, step])

  const isLast = stops !== null && index === stops.length - 1
  const next = useCallback(() => {
    if (isLast) close(true)
    else setIndex((current) => current + 1)
  }, [isLast, close])
  const back = useCallback(() => setIndex((current) => Math.max(current - 1, 0)), [])

  // Keyboard: Esc quits, arrows navigate — the same contract as the lightbox.
  // Except while the jump select has focus: there the arrows belong to the
  // select's own option-walking, and stepping the tour under it too would
  // fight the user.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLSelectElement && event.key !== 'Escape') return
      if (event.key === 'Escape') close(false)
      else if (event.key === 'ArrowRight') next()
      else if (event.key === 'ArrowLeft') back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close, next, back])

  // Each card fades in where it lands (Patrick, 2026-12-22): on every new
  // stop, and on a stop's arrival after its target scrolled into view. Played
  // through the Web Animations API rather than a CSS class so the bubble stays
  // mounted — remounting it would drop the focus off Next under a keyboard.
  const shown = targetRect !== null && arrived
  useLayoutEffect(() => {
    const bubble = bubbleRef.current
    if (!shown || !bubble || typeof bubble.animate !== 'function') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const animation = bubble.animate(
      [
        { opacity: 0, transform: 'translateY(4px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 200, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' },
    )
    return () => animation.cancel()
  }, [index, shown])

  if (!stops || !step) return null

  // Spotlight box: the target's rect plus a halo pad.
  const spot = targetRect && {
    top: targetRect.top - SPOTLIGHT_PAD,
    left: targetRect.left - SPOTLIGHT_PAD,
    width: targetRect.width + SPOTLIGHT_PAD * 2,
    height: targetRect.height + SPOTLIGHT_PAD * 2,
  }

  // Bubble placement: beside the spotlight on whichever horizontal side has
  // room (right first — the controls live top-left), else beneath it — or
  // above it when the target hugs the bottom of the screen (the ask bar) and
  // below would pinch off. Always clamped into the viewport, using the
  // bubble's measured height (a body's length varies per step).
  let bubbleTop = 0
  let bubbleLeft = 0
  if (spot) {
    const fitsRight = spot.left + spot.width + BUBBLE_GAP + BUBBLE_WIDTH <= window.innerWidth
    const fitsLeft = spot.left - BUBBLE_GAP - BUBBLE_WIDTH >= 0
    if (fitsRight || fitsLeft) {
      bubbleLeft = fitsRight
        ? spot.left + spot.width + BUBBLE_GAP
        : spot.left - BUBBLE_GAP - BUBBLE_WIDTH
      bubbleTop = spot.top
    } else {
      bubbleLeft = Math.max(spot.left, 8)
      const below = spot.top + spot.height + BUBBLE_GAP
      const fitsBelow = below + bubbleHeight + 8 <= window.innerHeight
      bubbleTop = fitsBelow ? below : spot.top - BUBBLE_GAP - bubbleHeight
    }
    bubbleLeft = Math.min(Math.max(bubbleLeft, 8), window.innerWidth - BUBBLE_WIDTH - 8)
    bubbleTop = Math.min(Math.max(bubbleTop, 8), window.innerHeight - bubbleHeight - 8)
  }

  return createPortal(
    <div
      className={`tour-backdrop${presence.closing ? ' closing' : ''}`}
      role="dialog"
      aria-label="Guided tour"
      onAnimationEnd={presence.onAnimationEnd}
    >
      {spot &&
        (arrived ? (
          <div className={`tour-spotlight${riding ? ' riding' : ''}`} style={spot} />
        ) : (
          // The dimmer alone while the page glides: a hole of nothing.
          <div className="tour-spotlight riding waiting" style={DIM_ONLY} />
        ))}
      {/* Hidden, not unmounted, until its target is found: a staged stop's
          target mounts a beat after its panel opens, and one that never shows
          (a Force-only control in Timeline, a chat filter on a one-place
          chat) is dropped — either way the bubble used to flash up in the
          corner first. Kept mounted so its height is measured for placement. */}
      <div
        className="tour-bubble"
        ref={bubbleRef}
        style={{
          top: bubbleTop,
          left: bubbleLeft,
          visibility: spot && arrived ? undefined : 'hidden',
        }}
      >
        <div className="tour-bubble-head">
          {/* The title doubles as the jump select: the h4 is the visual, and
              an invisible native <select> stretched over it supplies the
              dropdown — click the title, pick any stop. */}
          <span className="tour-jump">
            <h4>{step.title}</h4>
            <span className="tour-jump-caret" aria-hidden="true">
              ▾
            </span>
            <select
              value={index}
              onChange={(event) => setIndex(Number(event.target.value))}
              aria-label="Jump to a tip"
            >
              {stops.map((stop, stopIndex) => (
                <option key={stopIndex} value={stopIndex}>
                  {stopIndex + 1}. {stop.title}
                </option>
              ))}
            </select>
          </span>
          <button
            type="button"
            className="tour-close"
            onClick={() => close(false)}
            aria-label="Quit the tour"
          >
            ✕
          </button>
        </div>
        <p>{step.body}</p>
        {step.bullets && (
          <ul className="tour-bullets">
            {step.bullets.map((bullet) => (
              <li key={bullet}>{bullet}</li>
            ))}
          </ul>
        )}
        <div className="tour-foot">
          <button type="button" className="tour-skip" onClick={() => close(false)}>
            Skip tips
          </button>
          <span className="tour-count">
            {index + 1} / {stops.length}
          </span>
          <div className="tour-nav">
            <button type="button" onClick={back} disabled={index === 0}>
              Back
            </button>
            <button type="button" className="tour-next" onClick={next}>
              {isLast ? 'Done' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
