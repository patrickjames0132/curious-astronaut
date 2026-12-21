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
 * choreography with the sheet's frames for his body and that picture's head
 * moved to each frame's pose —
 * `[turn in degrees, x, y]`, in the 192px frame's pixels: turned about
 * (99, 100), the point the turn-in's turn holds still (`shell.css`'s
 * `.assistant-launcher-thinking`), then shifted.
 *
 * Fitted, not drawn (2026-12-20): his body is the sheet's own frame and only
 * the thinking head is laid over it, so each pose is the one that sets the
 * resting helmet on that frame's helmet most exactly. For every frame, the
 * helmet's rim and ear pieces (a ring 27–40px from (84, 82), leaving out the
 * visor, whose face changes) were matched to the frame's by least squares
 * over the turn and both shifts. Fitting the whole rim, rather than reading
 * the four points of the constellation as the first poses did, takes out the
 * pixel or so of frame-to-frame jitter that made the head bobble on its body
 * (Patrick), and holds still through the hang; motion-blurred frames (37, 41)
 * fit where the eye puts them. The turn settles at about 25.3°: the painted
 * frames turn his face to us, which a flat turn only approximates.
 */
export const THINKING_POSES: readonly (readonly [number, number, number])[] = [
  [0.0, 0.0, 0.0],
  [0.93, -0.74, 0.88],
  [0.08, -0.67, 1.03],
  [1.27, -1.2, 1.93],
  [4.23, -1.83, 3.89],
  [5.83, -1.95, 4.48],
  [10.56, -1.94, 3.88],
  [12.39, -1.93, 3.12],
  [15.79, -1.96, 1.9],
  [18.82, -1.89, 0.85],
  [20.92, -1.74, 0.36],
  [24.05, -1.64, 0.14],
  [25.42, -1.54, 0.06],
  [25.05, -1.81, -0.89],
  [25.37, -2.02, -6.51],
  [25.44, -2.05, -7.49],
  [25.69, -2.22, -11.63],
  [26.15, -2.47, -15.02],
  [26.25, -2.58, -16.78],
  [26.57, -2.74, -21.67],
  [27.07, -3.03, -31.22],
  [27.33, -3.19, -39.52],
  [27.3, -3.18, -40.67],
  [27.29, -3.17, -40.65],
  [27.31, -3.17, -40.65],
  [27.31, -3.17, -40.65],
  [27.31, -3.17, -40.65],
  [27.3, -3.16, -40.65],
  [27.29, -3.16, -40.65],
  [27.31, -3.17, -40.65],
  [27.31, -3.17, -40.65],
  [27.31, -3.17, -40.65],
  [27.3, -3.17, -40.65],
  [27.31, -3.17, -40.65],
  [27.34, -3.19, -40.54],
  [26.99, -3.07, -36.78],
  [27.18, -3.18, -32.41],
  [26.82, -3.03, -23.21],
  [26.46, -2.84, -18.52],
  [26.59, -2.86, -13.99],
  [26.24, -2.68, -8.32],
  [26.03, -2.44, 0.05],
  [25.73, -2.12, 5.84],
  [25.49, -1.87, 9.73],
  [25.47, -1.67, 15.83],
  [25.68, -2.12, 7.12],
  [25.3, -2.38, -1.02],
  [25.28, -2.38, -8.33],
  [25.28, -2.37, -11.88],
  [25.23, -2.35, -11.46],
  [25.3, -2.38, -8.75],
  [25.31, -2.39, -4.78],
  [25.3, -2.38, -1.02],
  [25.3, -2.38, 1.69],
  [25.32, -2.39, 2.94],
  [25.32, -2.39, 2.94],
  [25.33, -2.4, 1.89],
  [25.34, -2.4, 0.23],
  [25.3, -2.38, -1.02],
  [25.31, -2.39, -2.07],
  [25.24, -2.36, -2.48],
  [25.24, -2.36, -2.48],
  [25.31, -2.39, -2.07],
  [22.8, -1.71, -1.09],
  [20.81, -1.21, -1.09],
  [19.52, -0.95, -1.06],
  [17.98, -0.21, -0.45],
  [15.3, 1.27, 1.44],
  [13.07, 1.81, 2.44],
  [10.73, 1.22, 2.16],
  [6.39, -0.08, 1.03],
  [4.88, -0.45, 0.58],
  [3.55, -0.32, 0.47],
  [2.15, -0.16, 0.27],
  [0.1, -0.02, -0.02],
  [0.01, -0.05, -0.0],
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
