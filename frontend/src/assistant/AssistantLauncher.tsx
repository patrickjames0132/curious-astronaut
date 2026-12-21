/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The floating astronaut that opens the assistant while it is closed (v9.0.0,
 * the OnePager's "One assistant", stage 3): one button over every view, where
 * each tool used to keep a 🎓 of its own. It starts in the top-right corner
 * of the view's canvas (the shell's overlay layer), where those were, clear
 * of the find bars the views keep at the bottom right and of the graphs'
 * detail panels beside their canvas.
 *
 * **Still until you reach for it** (Patrick): the astronaut is a still frame
 * until the pointer is over it. Hovered, he turns to face you and bobs up and
 * down for as long as the pointer stays; the pointer leaving, he finishes the
 * drop he is in and turns back to rest (v9.9.0 — which frame follows which is
 * `launcherFrames.ts`). An `<img>` can't be told to play part of an animation,
 * so he is drawn from a sprite sheet, a frame at a time at the video's own
 * rate. A click stills him at once. With reduced motion asked for, he never
 * moves.
 *
 * **Draggable** (Patrick, back with the astronaut): drag it anywhere over the
 * view and it stays there, remembered across reloads and views; once moved,
 * a ↺ beside it on hover puts it back in the corner. The 🎓 was draggable
 * for one round of testing too, and Patrick preferred it staying put then.
 * A press that moves less than a few pixels is a click, so opening it is
 * unchanged. Its spot is kept as its distance from the top-right corner, and
 * the stylesheet keeps it on the canvas however small the canvas gets.
 *
 * **Thinking, with the chat closed** (Patrick, 2026-12-17): while Nova is
 * still answering, anywhere, he is his thinking painting (`public/
 * nova-thinking.webp`, cut to the still's own framing so the swap doesn't
 * jump), and a bright star travels the constellation across his forehead,
 * point to point at a constant speed, fading in at the first and out at the
 * last (`shell.css`'s `nova-think-star`). Hovered, he turns and bobs just as
 * he does at rest, on the same frames and rules. His body is the sheet's
 * own frame, so it turns to face you and bobs exactly as the hover does; only
 * his head is the thinking painting, cut to the helmet (`shell.css`) and laid
 * over the frame's, moved to each frame's pose (`launcherFrames.ts`'s
 * `THINKING_POSES`), the star moving with it (Patrick, 2026-12-20: until
 * then the whole painting was turned, so his body leaned rather than turned).
 *
 * **The floating chat pops out of him** (v9.15.0): as he leaves he notes
 * where he stood (`launcherBox`), and the chat grows from that box and later
 * shrinks back into him.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react'
import { LAUNCHER_SPOT_KEY, noteLauncherBox, takeLauncherArrival } from './launcherBox'
import {
  FRAME_MS,
  REST,
  THINKING_POSES,
  frameDuration,
  SHEET,
  SHEET_COLUMNS,
  SHEET_ROWS,
  framePosition,
  nextFrame,
} from './launcherFrames'

/** The astronaut at rest (`public/`, the sprite sheet's first frame). */
const STILL = '/astronaut-still.png'
/** The astronaut thinking (`public/`), framed exactly as `STILL` is. */
const THINKING = '/nova-thinking.webp'
/**
 * The constellation on his visor, in the 192px picture's own pixels: the four
 * points the star lights in turn, measured from Patrick's frames (each later
 * frame differenced against the first, the star at the brightest gain).
 */
const CONSTELLATION = 'M63.4 80L71.8 70L83.9 70.9L89.6 61.3'
/** Back from a hidden tab, he picks up where he was rather than racing to catch up. */
const MAX_CATCH_UP_MS = 250
/** How far a press must move before it is a drag rather than a click. */
const DRAG_THRESHOLD = 4

/** Its distance from the top-right corner of the view's canvas, in pixels. */
interface Spot {
  top: number
  right: number
}

/**
 * The remembered spot, or null for the corner.
 *
 * @returns The spot.
 */
function storedSpot(): Spot | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LAUNCHER_SPOT_KEY) ?? 'null')
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as Spot).top === 'number' &&
      typeof (parsed as Spot).right === 'number'
    )
      return parsed as Spot
  } catch {
    // Unreadable or blocked storage: the corner.
  }
  return null
}

/**
 * Remember a spot, or forget it for the corner.
 *
 * @param spot The spot, or null.
 */
function storeSpot(spot: Spot | null): void {
  try {
    if (spot) localStorage.setItem(LAUNCHER_SPOT_KEY, JSON.stringify(spot))
    else localStorage.removeItem(LAUNCHER_SPOT_KEY)
  } catch {
    // Not remembered; it still moves for this sitting.
  }
}

/**
 * The inline position for a spot, clamped by the stylesheet's
 * `--launcher-size` so a canvas that shrinks never loses him.
 *
 * @param spot The spot, or null for the corner.
 * @returns The style, or nothing for the corner.
 */
function spotStyle(spot: Spot | null): CSSProperties | undefined {
  return spot
    ? {
        top: `min(${spot.top}px, calc(100% - var(--launcher-size)))`,
        right: `min(${spot.right}px, calc(100% - var(--launcher-size)))`,
      }
    : undefined
}

/**
 * Render the floating launcher.
 *
 * @param props Component props.
 * @param props.onOpen Open the assistant.
 * @param props.thinking Whether Nova is still answering somewhere.
 * @returns The astronaut, and its way back to the corner once moved.
 */
export default function AssistantLauncher({
  onOpen,
  thinking = false,
}: {
  onOpen: () => void
  thinking?: boolean
}) {
  const [frame, setFrame] = useState(REST)
  const frameRef = useRef(REST)
  const hovered = useRef(false)
  const animation = useRef<number | null>(null)
  const [spot, setSpot] = useState<Spot | null>(storedSpot)
  const [dragging, setDragging] = useState(false)
  const press = useRef<{ startX: number; startY: number; from: Spot; moved: boolean } | null>(null)
  const dragged = useRef(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const stillOnly =
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  // The sheet is fetched up front, so the first hover has it to hand.
  useEffect(() => {
    if (stillOnly) return
    const sheet = new Image()
    sheet.src = SHEET
    const thinkingArt = new Image()
    thinkingArt.src = THINKING
  }, [stillOnly])
  // Leaving (Nova opened, by him or anything else), he notes where he stood,
  // for the floating chat to pop out of (`launcherBox`). A layout effect's
  // cleanup, so his element is still attached to measure.
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    return () => {
      if (wrap) noteLauncherBox(wrap)
    }
  }, [])
  // Arriving where the floating chat was dragged to (v9.15.0, Patrick): the
  // chat sends the box (`sendLauncherTo`) and he makes it his spot, on his
  // own canvas, remembered like a drag. Written straight onto him as well,
  // so the chat's shrink, measured in this same commit, lands on him there.
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    const canvas = wrap?.offsetParent
    const target = takeLauncherArrival()
    if (!wrap || !canvas || !target) return
    const bounds = canvas.getBoundingClientRect()
    const size = wrap.offsetWidth
    const keep = (value: number, room: number) =>
      Math.round(Math.max(0, Math.min(value, room - size)))
    const arrived = {
      top: keep(target.top - bounds.top, bounds.height),
      right: keep(bounds.right - target.left - target.width, bounds.width),
    }
    Object.assign(wrap.style, spotStyle(arrived))
    storeSpot(arrived)
    setSpot(arrived)
  }, [])
  // Gone mid-bob (the assistant opened), he stops with it.
  useEffect(
    () => () => {
      if (animation.current !== null) cancelAnimationFrame(animation.current)
    },
    [],
  )

  /** Step through the frames until he comes to rest; a no-op while already stepping. */
  const animate = () => {
    if (stillOnly || animation.current !== null) return
    let last: number | null = null
    const tick = (now: number) => {
      // The first tick steps straight away, so he moves the moment he's hovered.
      if (last === null) last = now - FRAME_MS
      let current = frameRef.current
      let resting = false
      for (;;) {
        // Frames don't all last the same: he rests between bobs.
        const duration = frameDuration(current, hovered.current)
        if (now - last < duration) break
        if (now - last > duration + MAX_CATCH_UP_MS) last = now - duration
        last += duration
        const next = nextFrame(current, hovered.current)
        if (next === null) {
          resting = true
          break
        }
        current = next
      }
      frameRef.current = current
      setFrame(current)
      animation.current = resting ? null : requestAnimationFrame(tick)
    }
    animation.current = requestAnimationFrame(tick)
  }

  /** Back to rest at once, as a click asks. */
  const still = () => {
    if (animation.current !== null) cancelAnimationFrame(animation.current)
    animation.current = null
    hovered.current = false
    frameRef.current = REST
    setFrame(REST)
  }

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    const wrap = wrapRef.current
    const canvas = wrap?.offsetParent
    if (!wrap || !canvas) return
    // Where it is now, measured, so a spot the stylesheet clamped drags from
    // where it shows.
    const box = wrap.getBoundingClientRect()
    const bounds = canvas.getBoundingClientRect()
    press.current = {
      startX: event.clientX,
      startY: event.clientY,
      from: { top: box.top - bounds.top, right: bounds.right - box.right },
      moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const pressed = press.current
    const wrap = wrapRef.current
    const canvas = wrap?.offsetParent
    if (!pressed || !wrap || !canvas) return
    const deltaX = event.clientX - pressed.startX
    const deltaY = event.clientY - pressed.startY
    if (!pressed.moved && Math.hypot(deltaX, deltaY) < DRAG_THRESHOLD) return
    pressed.moved = true
    setDragging(true)
    // Carried about, he keeps bobbing.
    hovered.current = true
    animate()
    const bounds = canvas.getBoundingClientRect()
    const size = wrap.offsetWidth
    setSpot({
      top: Math.round(Math.min(Math.max(pressed.from.top + deltaY, 0), bounds.height - size)),
      right: Math.round(Math.min(Math.max(pressed.from.right - deltaX, 0), bounds.width - size)),
    })
  }

  const onPointerUp = () => {
    const pressed = press.current
    press.current = null
    if (!pressed?.moved) return
    dragged.current = true
    setDragging(false)
    setSpot((current) => {
      storeSpot(current)
      return current
    })
  }

  const style = spotStyle(spot)

  return (
    <div
      ref={wrapRef}
      className={`assistant-launcher-wrap${dragging ? ' dragging' : ''}`}
      style={style}
    >
      <button
        type="button"
        className="assistant-launcher"
        data-tour="assistant-btn"
        onClick={() => {
          // The click that ends a drag isn't a request to open it.
          if (dragged.current) {
            dragged.current = false
            return
          }
          still()
          onOpen()
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerEnter={() => {
          hovered.current = true
          animate()
        }}
        onPointerLeave={() => {
          hovered.current = false
        }}
        title={thinking ? 'Nova is thinking… — click to open' : 'Ask Nova'}
        aria-label={thinking ? 'Open Nova (thinking)' : 'Open Nova'}
      >
        {/* His body: the still at rest, else the sheet's frame. Thinking,
            his thinking head is laid over it, posed to the frame. */}
        {frame === REST ? (
          <img src={STILL} alt="" draggable={false} />
        ) : (
          <span
            className="assistant-launcher-sprite"
            style={{
              backgroundImage: `url(${SHEET})`,
              backgroundSize: `${SHEET_COLUMNS * 100}% ${SHEET_ROWS * 100}%`,
              backgroundPosition: framePosition(frame),
            }}
          />
        )}
        {thinking && (
          <span
            className="assistant-launcher-thinking"
            style={
              {
                '--pose-turn': `${THINKING_POSES[frame][0]}deg`,
                '--pose-x': THINKING_POSES[frame][1],
                '--pose-y': THINKING_POSES[frame][2],
              } as CSSProperties
            }
          >
            <img src={THINKING} alt="" draggable={false} />
            <svg viewBox="0 0 192 192" aria-hidden="true" focusable="false">
              <path className="nova-think-star" d={CONSTELLATION} pathLength={100} />
            </svg>
          </span>
        )}
      </button>
      {spot && !dragging && (
        <button
          type="button"
          className="assistant-launcher-home"
          onClick={() => {
            setSpot(null)
            storeSpot(null)
          }}
          title="Put Nova back in the corner"
          aria-label="Put Nova back in the corner"
        >
          {/* Drawn rather than the ↺ character, which sat small and off
              centre in its ring at this size. */}
          <svg viewBox="0 0 16 16" width="10" height="10" aria-hidden="true" focusable="false">
            <path
              d="M3.5 8a4.5 4.5 0 1 0 1.4-3.3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M3 1.8v3.6h3.6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}
    </div>
  )
}
