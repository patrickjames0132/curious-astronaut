/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A visual's playback: a step count from 0 to a last step that Play advances
 * on a timer, Step advances by one, and Reset sends back to 0. The picture
 * animates between steps itself (motion's transitions), so the count is
 * whole; Play from the end starts again from 0.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useState } from 'react'

/** What a visual reads and calls. */
export type Playback = {
  /** The step now, 0 to `last`. */
  step: number
  /** The last step. */
  last: number
  /** Play is on. */
  playing: boolean
  /** Start or stop playing. */
  toggle: () => void
  /** One step on, if not at the end. */
  forward: () => void
  /** Back to 0, stopped. */
  reset: () => void
  /** Go to a step, stopped (a scrub, or Try this). */
  seek: (step: number) => void
}

/**
 * Step through a visual.
 *
 * @param last The last step.
 * @param stepMs How long each step lasts while playing.
 * @param start The step to open on: 0, or `last` to open on the finished picture.
 * @returns The playback.
 */
export function usePlayback(last: number, stepMs = 700, start = 0): Playback {
  const [step, setStep] = useState(start)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    if (!playing) return
    if (step >= last) {
      setPlaying(false)
      return
    }
    const timer = window.setTimeout(() => setStep((current) => Math.min(current + 1, last)), stepMs)
    return () => window.clearTimeout(timer)
  }, [playing, step, last, stepMs])

  const toggle = useCallback(() => {
    if (playing) return setPlaying(false)
    if (step >= last) setStep(0)
    setPlaying(true)
  }, [playing, step, last])
  const forward = useCallback(() => setStep((current) => Math.min(current + 1, last)), [last])
  const reset = useCallback(() => {
    setPlaying(false)
    setStep(0)
  }, [])
  const seek = useCallback(
    (target: number) => {
      setPlaying(false)
      setStep(Math.max(0, Math.min(last, Math.round(target))))
    },
    [last],
  )
  return { step: Math.min(step, last), last, playing, toggle, forward, reset, seek }
}
