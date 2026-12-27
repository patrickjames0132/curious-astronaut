/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Sentinel's chime (v10.26.0, Patrick, 2026-12-26: "a soft two-note
 * chime"): a quiet rising two-note ping, under half a second, synthesized
 * with Web Audio, so no audio file ships. Played when a check keeps new
 * papers and Settings → Sentinel has the sound on (off by default), and
 * once as a preview when it's turned on. One audio context, made on first
 * use; a browser that won't play it (no Web Audio, or no gesture yet) stays
 * silent rather than failing.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** The two notes, rising: E5 then A5, in hertz. */
export const CHIME_NOTES = [659.25, 880] as const

/** How long each note rings, and when the second starts, in seconds. */
const NOTE_SECONDS = 0.22
const SECOND_AT = 0.13

/** How loud at its peak (0–1): quiet, it's a nudge. */
const PEAK = 0.08

let context: AudioContext | null = null

/**
 * The page's audio context, made on first use.
 *
 * @returns It, or null where the browser has no Web Audio.
 */
function audio(): AudioContext | null {
  if (context) return context
  const Context =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Context) return null
  context = new Context()
  return context
}

/**
 * One note: a sine that swells in fast and fades out.
 *
 * @param ctx The audio context.
 * @param frequency Its pitch, in hertz.
 * @param start When it starts, on the context's clock.
 */
function note(ctx: AudioContext, frequency: number, start: number) {
  const oscillator = ctx.createOscillator()
  const gain = ctx.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.value = frequency
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(PEAK, start + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + NOTE_SECONDS)
  oscillator.connect(gain).connect(ctx.destination)
  oscillator.start(start)
  oscillator.stop(start + NOTE_SECONDS + 0.02)
}

/** Play the chime; silent where the browser can't. */
export function chime() {
  try {
    const ctx = audio()
    if (!ctx) return
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    const now = ctx.currentTime
    note(ctx, CHIME_NOTES[0], now)
    note(ctx, CHIME_NOTES[1], now + SECOND_AT)
  } catch {
    // No sound is better than a broken notice.
  }
}

/** Forget the audio context (the tests' isolation). */
export function forgetChime() {
  context = null
}
