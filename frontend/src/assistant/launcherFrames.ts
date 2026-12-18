/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The launcher astronaut's frames, and which one follows which (v9.9.0,
 * Patrick). Hovered, Nova turns to face you and bobs up and down for as long
 * as the pointer stays; let go, he finishes the drop he is in and turns back
 * to where he started. A turn that is let go of half way unwinds from where
 * it got to, and a turn back that is hovered again runs back into the bob, so
 * no change of mind ever jumps a frame.
 *
 * The frames are one sprite sheet (`public/astronaut-frames.webp`), cut from
 * Patrick's video in three runs laid end to end:
 *
 * - `0–12` the turn in. Frame 0 is the resting pose, the same picture as
 *   `public/astronaut-still.png`, so swapping still for sheet doesn't jump.
 * - `13–62` the bob: the rise, the video's half-second hang at the top (kept
 *   whole — Patrick tried it cut to a beat and preferred the pause), the drop
 *   and its dip below rest, then a rebound (Patrick asked for more bounce and
 *   momentum at the bottom): from the frame where the video's spring-back is
 *   rising fastest, a damped spring takes over, so he whips past rest, swings
 *   back below it, wobbles once more and settles — his settled frame shifted
 *   along the spring's path. (Earlier tries, and why they went, are in the
 *   package README.) Settled, he **rests a moment before rising again**
 *   (Patrick) — held on the bob's last frame, and only while hovered, so a
 *   pointer leaving mid-rest turns him back at once.
 *
 * Both turns play `TURN_SPEED` (1.25×) faster than the video (Patrick), forwards
 * or unwinding; the bob keeps the video's own rate.
 *   Its last frame is closer to its first than most neighbouring frames are
 *   to each other, so it loops without a seam.
 * - `63–75` the turn back, whose last frame is the resting pose again.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** The sprite sheet, and how it is laid out: 192px frames, left to right, top to bottom. */
export const SHEET = '/astronaut-frames.webp'
export const SHEET_COLUMNS = 8
export const SHEET_ROWS = 10
/** The video's own rate, 23.976 frames a second. */
export const FRAME_MS = 1001 / 24

/** How long he rests between bobs, once the rebound settles. */
export const BOB_REST_MS = 500
/** The turns run quicker than the video (Patrick), either way round. */
export const TURN_SPEED = 1.25

/** The resting pose: the sheet's first frame, and the still. */
export const REST = 0
const TURN_IN_END = 12
const BOB_START = 13
const BOB_END = 62
const TURN_BACK_END = 75

/**
 * The thinking Nova's pose at each frame (Patrick, 2026-12-17): there is one
 * thinking painting rather than a sheet, so while he thinks he plays the same
 * choreography by moving that picture as the sheet's frames move him —
 * `[turn in degrees, x, y]`, in the 192px frame's pixels: turned about
 * (99, 100), the point the turn-in's turn holds still (`shell.css`'s
 * `.assistant-launcher-thinking`), then shifted.
 *
 * Measured, not drawn: the constellation on his visor was found in every
 * frame (light-blue pixels on the dark glass) and its two ends compared with
 * frame 0's. The turn is those ends' angle, smoothed through the turns
 * (a frame's measure jitters a degree or two) and held at the standing pose's
 * 23.2° through the bob; x and y are where the constellation's middle sits
 * past where that turn alone would put it — y is the bob itself (the rise to
 * 41px up, the hang, the drop to a 15.6px dip and the spring's rebound).
 * Frame 37's sideways 3px, motion blur in the drop, is evened to its
 * neighbours'. A turn can't swing his body round to face us as the painted
 * frames do, but at 96px the turned picture sits on frame 12 almost exactly.
 */
export const THINKING_POSES: readonly (readonly [number, number, number])[] = [
  [0, 0.0, 0.0],
  [0, 0.0, 0.3],
  [0, -0.1, 1.0],
  [0.5, -0.6, 1.7],
  [3.5, -1.2, 3.7],
  [5, -1.2, 4.2],
  [8, -0.2, 3.4],
  [10.5, -0.7, 2.7],
  [14, -0.9, 1.7],
  [17.5, -0.9, 0.4],
  [20.5, -1.2, 0.5],
  [22.5, -0.5, -0.5],
  [23.2, 0.1, 0.0],
  [23.2, -0.1, -1.0],
  [23.2, -0.3, -6.9],
  [23.2, -0.3, -7.7],
  [23.2, -0.3, -11.7],
  [23.2, -0.2, -15.8],
  [23.2, 0.4, -17.9],
  [23.2, -0.5, -22.0],
  [23.2, -0.2, -31.5],
  [23.2, -0.5, -40.0],
  [23.2, -0.3, -41.4],
  [23.2, -0.8, -41.0],
  [23.2, -0.3, -41.0],
  [23.2, -0.4, -41.0],
  [23.2, -0.4, -41.0],
  [23.2, -0.3, -40.9],
  [23.2, -0.4, -41.0],
  [23.2, -0.4, -41.0],
  [23.2, -0.4, -41.0],
  [23.2, -0.4, -41.0],
  [23.2, -0.4, -41.0],
  [23.2, -0.4, -41.0],
  [23.2, -0.6, -40.7],
  [23.2, -0.6, -37.2],
  [23.2, -0.4, -32.5],
  [23.2, -0.4, -19.3],
  [23.2, -0.4, -19.0],
  [23.2, -0.9, -14.5],
  [23.2, -0.5, -8.6],
  [23.2, 0.1, 4.2],
  [23.2, -0.3, 5.1],
  [23.2, -0.3, 9.5],
  [23.2, 0.1, 15.6],
  [23.2, -0.1, 7.3],
  [23.2, -1.1, -0.9],
  [23.2, -1.1, -8.4],
  [23.2, -1.1, -11.9],
  [23.2, -1.3, -11.5],
  [23.2, -1.1, -8.9],
  [23.2, -0.9, -5.0],
  [23.2, -1.1, -0.9],
  [23.2, -1.6, 1.8],
  [23.2, -1.3, 3.0],
  [23.2, -1.3, 3.0],
  [23.2, -1.3, 1.6],
  [23.2, -1.1, 0.1],
  [23.2, -1.1, -0.9],
  [23.2, -1.1, -1.9],
  [23.2, -1.3, -2.5],
  [23.2, -1.3, -2.5],
  [23.2, -1.1, -1.9],
  [21, -0.4, -0.9],
  [19, 0.2, -1.1],
  [17.5, 0.5, -1.3],
  [16, 1.1, -0.8],
  [14.5, 1.8, 1.3],
  [12, 2.6, 2.3],
  [10, 1.8, 2.0],
  [7, 0.2, 1.4],
  [5, -0.2, 0.6],
  [3, -0.3, 0.7],
  [1.5, 0.5, 0.4],
  [0.5, 0.2, 0.2],
  [0, -0.2, 0.0],
]

/**
 * The frame after this one.
 *
 * @param frame The frame showing now.
 * @param hovered Whether the pointer is (still) over him.
 * @returns The next frame, or null once he is at rest and should stay there.
 */
export function nextFrame(frame: number, hovered: boolean): number | null {
  if (hovered) {
    // The turn in, then the bob, round and round. Caught turning back, he
    // runs the turn back in reverse into the bottom of the bob.
    if (frame < BOB_END) return frame + 1
    if (frame === BOB_END) return BOB_START
    return frame - 1
  }
  // Let go: a turn in unwinds; a bob finishes its drop, then turns back.
  if (frame === REST) return null
  if (frame <= TURN_IN_END) return frame - 1
  if (frame < TURN_BACK_END) return frame + 1
  return REST
}

/**
 * How long a frame stays up before the next.
 *
 * @param frame The frame showing now.
 * @param hovered Whether the pointer is (still) over him.
 * @returns Its time on screen, in milliseconds.
 */
export function frameDuration(frame: number, hovered: boolean): number {
  if (frame === BOB_END && hovered) return BOB_REST_MS
  if (frame <= TURN_IN_END || frame > BOB_END) return FRAME_MS / TURN_SPEED
  return FRAME_MS
}

/**
 * Where a frame sits on the sheet, as a CSS `background-position`.
 *
 * @param frame The frame.
 * @returns Its position, in percent of the sheet.
 */
export function framePosition(frame: number): string {
  const column = frame % SHEET_COLUMNS
  const row = Math.floor(frame / SHEET_COLUMNS)
  return `${(column * 100) / (SHEET_COLUMNS - 1)}% ${(row * 100) / (SHEET_ROWS - 1)}%`
}
