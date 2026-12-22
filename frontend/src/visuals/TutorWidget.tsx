/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A visual the tutor writes on request (v9.107.0): ask for one, run it in its
 * sandbox (`SandboxedWidget`), and when the frame says it failed (its
 * checks, or code that throws) send the attempt and its problems back for
 * one repair (also when it throws later, mid-play). A visual that fails
 * again shows what went wrong and a Try again; the reader never sees a
 * broken one, only a notice. Writing a whole visual takes a minute or so, so
 * the wait counts its seconds. Regenerate asks for a new one, skipping and
 * replacing the cached visual (as Try again does). "Show Nova's code" is there while the format
 * is being judged, at `#visuals`, on a failure too.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import { writeWidget } from '../api/knowledge'
import SandboxedWidget from './SandboxedWidget'

/** How many repairs a widget gets before it is given up on. */
export const REPAIRS = 1

/** Where a request stands. */
type Stage =
  | { kind: 'writing' }
  | { kind: 'repairing'; problems: string[] }
  | { kind: 'running'; source: string; repairs: number }
  | { kind: 'shown'; source: string; repairs: number }
  | { kind: 'failed'; problems: string[]; source?: string }

/**
 * Seconds since a wait began, ticking while it lasts.
 *
 * @param waiting A wait is on; a new one restarts the count.
 * @param key Changes when a new wait begins.
 * @returns Whole seconds waited.
 */
function useSeconds(waiting: boolean, key: unknown): number {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    setSeconds(0)
    if (!waiting) return
    const started = Date.now()
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - started) / 1000)),
      1000,
    )
    return () => window.clearInterval(timer)
  }, [waiting, key])
  return seconds
}

/**
 * Ask the tutor for a widget and show it.
 *
 * @param props Component props.
 * @param props.concept The idea to show.
 * @param props.lesson Its lesson, when there is one.
 * @returns The widget, or where its request stands.
 */
export default function TutorWidget({ concept, lesson }: { concept: string; lesson?: string }) {
  const [stage, setStage] = useState<Stage>({ kind: 'writing' })
  const [attempt, setAttempt] = useState(0)
  const aborter = useRef<AbortController | null>(null)
  const [showCode, setShowCode] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    aborter.current = controller
    setStage({ kind: 'writing' })
    // After the first, every request is fresh: Regenerate, or Try again
    // after a failure, must not get the cached visual back.
    writeWidget({ concept, lesson, fresh: attempt > 0 || undefined }, controller.signal)
      .then((source) => setStage({ kind: 'running', source, repairs: 0 }))
      .catch((error: Error) => {
        if (!controller.signal.aborted) setStage({ kind: 'failed', problems: [error.message] })
      })
    return () => controller.abort()
  }, [concept, lesson, attempt])

  /**
   * The frame refused the widget: repair it, or give up.
   *
   * @param source The attempt that failed.
   * @param repairs How many repairs it has had.
   * @param problems What was wrong.
   */
  const failed = (source: string, repairs: number, problems: string[]) => {
    if (repairs >= REPAIRS) {
      setStage({ kind: 'failed', problems, source })
      return
    }
    setStage({ kind: 'repairing', problems })
    writeWidget({ concept, lesson, previous: source, problems }, aborter.current?.signal)
      .then((fixed) => setStage({ kind: 'running', source: fixed, repairs: repairs + 1 }))
      .catch((error: Error) => {
        if (!aborter.current?.signal.aborted)
          setStage({ kind: 'failed', problems: [error.message] })
      })
  }

  const live = stage.kind === 'running' || stage.kind === 'shown' ? stage : null
  const waiting = stage.kind === 'writing' || stage.kind === 'repairing'
  const seconds = useSeconds(waiting, stage.kind)
  const code = live?.source ?? (stage.kind === 'failed' ? stage.source : undefined)
  return (
    <div className="vis-tutor">
      {stage.kind === 'writing' && (
        <p className="vis-status" role="status">
          Nova is drawing “{concept}”… {seconds} s{' '}
          <span className="vis-status-hint">(usually about a minute)</span>
        </p>
      )}
      {stage.kind === 'repairing' && (
        <p className="vis-status" role="status">
          Nova is fixing what went wrong ({stage.problems[0]})… {seconds} s
        </p>
      )}
      {stage.kind === 'running' && (
        <p className="vis-status" role="status">
          Checking it in the sandbox…
        </p>
      )}
      {stage.kind === 'failed' && (
        <div className="vis-widget vis-broken" role="note">
          <strong>Nova couldn’t draw “{concept}”.</strong>
          <ul>
            {stage.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
          <button
            type="button"
            className="vis-pill"
            onClick={() => setAttempt((count) => count + 1)}
          >
            Try again
          </button>
        </div>
      )}
      {live && (
        <SandboxedWidget
          source={live.source}
          title={`Interactive visual: ${concept}`}
          onShown={() => setStage({ kind: 'shown', source: live.source, repairs: live.repairs })}
          onProblems={(problems) => failed(live.source, live.repairs, problems)}
        />
      )}
      {(stage.kind === 'shown' || code) && (
        <div className="vis-tutor-tools">
          {stage.kind === 'shown' && (
            <button
              type="button"
              className="vis-code-toggle"
              title="Ask Nova for a new visual of this concept, replacing this one"
              onClick={() => setAttempt((count) => count + 1)}
            >
              ↻ Regenerate
            </button>
          )}
          {code && (
            <button
              type="button"
              className="vis-code-toggle"
              onClick={() => setShowCode((on) => !on)}
            >
              {showCode ? 'Hide Nova’s code' : 'Show Nova’s code'}
            </button>
          )}
        </div>
      )}
      {code && showCode && <pre className="vis-code">{code}</pre>}
    </div>
  )
}
