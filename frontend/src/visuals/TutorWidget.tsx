/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A visual the tutor writes on request (v9.107.0): ask for one, run it in its
 * sandbox (`SandboxedWidget`), and when the frame says it failed (its
 * checks, or code that throws) send the attempt and its problems back for
 * one repair (also when it throws later, mid-play). The reader never sees a
 * broken one, only a notice with Try again. Writing a whole visual takes a
 * minute or so, so the wait counts its seconds.
 *
 * Refine (v9.108.0): a box under the visual asks Nova for a change ("make
 * the car slower", "add a graph beside it"). The tutor gets the visual on
 * screen, the request and the earlier requests, and the revision goes
 * through the same checks and repair (the repair told what it was for). The
 * versions stack, with ← and → between them; Regenerate adds a version too.
 * A refinement that fails leaves the visual as it was, with a notice. The
 * version on screen is kept as the concept's cached visual (`keepWidget`),
 * so asking again brings back what the reader last saw.
 *
 * It all sits in one card, the shell (v9.108.0): Nova's bar on top with
 * the versions (‹ 2 / 3 ›), Regenerate and the code; where the request
 * stands under it; the visual, dimmed while Nova changes it; and the Refine
 * box at the foot. "Show code" is there while the format is being judged,
 * at `#visuals`, on a failure too.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import { keepWidget, writeWidget } from '../api/knowledge'
import SandboxedWidget from './SandboxedWidget'

/** How many repairs an attempt gets before it is given up on. */
export const REPAIRS = 1

/** One version the sandbox showed: its code, and what made it. */
type Version = {
  source: string
  /** The reader's request that made it, or null for a draft. */
  request: string | null
  /** What it is, in the version switcher. */
  label: string
}

/** What a piece of work is for: the version it will make. */
type Job = {
  request: string | null
  label: string
  /** It repairs the version on screen, which it replaces, rather than adding one. */
  replaces: boolean
}

/** What is happening now. */
type Work =
  | { kind: 'idle' }
  | { kind: 'writing' }
  | { kind: 'refining'; request: string }
  | { kind: 'repairing'; problems: string[] }
  | { kind: 'checking'; source: string; repairs: number }

/** Why the last piece of work failed, and the attempt that failed. */
type Notice = { problems: string[]; source?: string; job: Job }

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
 * Ask the tutor for a visual, show it, and refine it on request.
 *
 * @param props Component props.
 * @param props.concept The idea to show.
 * @param props.lesson Its lesson, when there is one.
 * @returns The visual, or where its request stands.
 */
export default function TutorWidget({ concept, lesson }: { concept: string; lesson?: string }) {
  const [versions, setVersions] = useState<Version[]>([])
  const [at, setAt] = useState(0)
  const [work, setWork] = useState<Work>({ kind: 'writing' })
  const [notice, setNotice] = useState<Notice | null>(null)
  const [draft, setDraft] = useState('')
  const [showCode, setShowCode] = useState(false)
  // What the work in hand is for, and how to stop it.
  const job = useRef<Job>({ request: null, label: 'First draft', replaces: false })
  const aborter = useRef<AbortController | null>(null)
  // Read inside callbacks that outlive a render.
  const latest = useRef({ versions, at })
  latest.current = { versions, at }

  /**
   * Give up on the work in hand, with what went wrong.
   *
   * @param problems What went wrong.
   * @param source The attempt that failed, if one came back.
   */
  const fail = (problems: string[], source?: string) => {
    setWork({ kind: 'idle' })
    setNotice({ problems, source, job: job.current })
  }

  /**
   * Start a piece of work: ask the tutor, then check what comes back.
   *
   * @param next What it is for.
   * @param waiting What to show meanwhile.
   * @param ask The request to the tutor.
   */
  const start = (next: Job, waiting: Work, ask: (signal: AbortSignal) => Promise<string>) => {
    aborter.current?.abort()
    const controller = new AbortController()
    aborter.current = controller
    job.current = next
    setNotice(null)
    setWork(waiting)
    ask(controller.signal)
      .then((source) => {
        if (!controller.signal.aborted) setWork({ kind: 'checking', source, repairs: 0 })
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) fail([error.message])
      })
  }

  /**
   * A new draft: the first, or Regenerate (and Try again after a draft
   * failed), which asks afresh past the cache.
   *
   * @param fresh Skip the cached visual.
   * @returns Nothing; the work runs on.
   */
  const draftOne = (fresh: boolean) =>
    start(
      {
        request: null,
        label: latest.current.versions.length ? 'Regenerated' : 'First draft',
        replaces: false,
      },
      { kind: 'writing' },
      (signal) => writeWidget({ concept, lesson, fresh: fresh || undefined }, signal),
    )

  /**
   * Ask for a change to the version on screen.
   *
   * @param request What the reader wants changed.
   */
  const refine = (request: string) => {
    const { versions: stack, at: place } = latest.current
    const current = stack[place]
    if (!current) return
    const earlier = stack
      .slice(0, place + 1)
      .flatMap((version) => (version.request ? [version.request] : []))
    start({ request, label: request, replaces: false }, { kind: 'refining', request }, (signal) =>
      writeWidget({ concept, lesson, current: current.source, request, earlier }, signal),
    )
  }

  useEffect(() => {
    draftOne(false)
    return () => aborter.current?.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per concept
  }, [concept, lesson])

  /**
   * Repair an attempt the frame refused, or give up on it.
   *
   * @param source The attempt.
   * @param repairs How many repairs it has had.
   * @param problems What was wrong.
   * @returns Nothing; the work runs on.
   */
  const repair = (source: string, repairs: number, problems: string[]) => {
    if (repairs >= REPAIRS) return fail(problems, source)
    const signal = aborter.current?.signal
    setWork({ kind: 'repairing', problems })
    writeWidget(
      { concept, lesson, previous: source, problems, request: job.current.request ?? undefined },
      signal,
    )
      .then((fixed) => {
        if (!signal?.aborted) setWork({ kind: 'checking', source: fixed, repairs: repairs + 1 })
      })
      .catch((error: Error) => {
        if (!signal?.aborted) fail([error.message], source)
      })
  }

  /** The frame showed what it was given. */
  const shown = () => {
    if (work.kind !== 'checking') return
    const { versions: stack, at: place } = latest.current
    const made = { source: work.source, request: job.current.request, label: job.current.label }
    if (job.current.replaces && stack[place]) {
      setVersions(
        stack.map((version, index) =>
          index === place ? { ...version, source: work.source } : version,
        ),
      )
    } else {
      // A change made from an earlier version drops the ones after it.
      setVersions([...stack.slice(0, place + 1), made])
      setAt(stack.length ? place + 1 : 0)
    }
    setWork({ kind: 'idle' })
    void keepWidget({ concept, lesson, source: work.source })
  }

  /**
   * The frame refused what it was given: an attempt being checked, or the
   * version on screen breaking mid-play, which is repaired in place.
   *
   * @param problems What was wrong.
   * @returns Nothing; the work runs on.
   */
  const refused = (problems: string[]) => {
    if (work.kind === 'checking') return repair(work.source, work.repairs, problems)
    const current = latest.current.versions[latest.current.at]
    if (work.kind !== 'idle' || !current) return
    aborter.current?.abort()
    aborter.current = new AbortController()
    job.current = { request: current.request, label: current.label, replaces: true }
    repair(current.source, 0, problems)
  }

  /**
   * Show another version, and keep it as the concept's visual.
   *
   * @param index The version.
   */
  const go = (index: number) => {
    const version = versions[index]
    if (!version) return
    setAt(index)
    setNotice(null)
    void keepWidget({ concept, lesson, source: version.source })
  }

  const busy = work.kind !== 'idle'
  const waiting = work.kind === 'writing' || work.kind === 'refining' || work.kind === 'repairing'
  const seconds = useSeconds(waiting, work.kind)
  const current = versions[at]
  const frameSource = work.kind === 'checking' ? work.source : current?.source
  const code = frameSource ?? notice?.source
  const retry = (failed: Job) => (failed.request ? refine(failed.request) : draftOne(true))

  const failure = notice && (
    <>
      <ul>
        {notice.problems.map((problem) => (
          <li key={problem}>{problem}</li>
        ))}
      </ul>
      <button type="button" className="vis-pill" onClick={() => retry(notice.job)}>
        Try again
      </button>
    </>
  )

  return (
    <div className="vis-tutor">
      <section className="vis-shell" aria-label={`Nova’s visual: ${concept}`}>
        <header className="vis-shell-bar">
          <span className="vis-shell-mark">
            <span className="vis-shell-star" aria-hidden="true">
              ✦
            </span>
            Nova
          </span>
          {versions.length > 1 && (
            <span className="vis-pager" role="group" aria-label="Versions">
              <button
                type="button"
                className="vis-icon-button"
                aria-label="Previous version"
                title="Previous version"
                disabled={busy || at === 0}
                onClick={() => go(at - 1)}
              >
                ‹
              </button>
              <span className="vis-pager-count" title={`Version ${at + 1} of ${versions.length}`}>
                {at + 1} / {versions.length}
              </span>
              <button
                type="button"
                className="vis-icon-button"
                aria-label="Next version"
                title="Next version"
                disabled={busy || at === versions.length - 1}
                onClick={() => go(at + 1)}
              >
                ›
              </button>
            </span>
          )}
          <span className="vis-shell-label" title={current?.label}>
            {current ? (current.request ? `“${current.label}”` : current.label) : concept}
          </span>
          <span className="vis-shell-actions">
            {current && (
              <button
                type="button"
                className="vis-tool"
                title="Ask Nova for a new visual of this concept, as a new version"
                disabled={busy}
                onClick={() => draftOne(true)}
              >
                ↻ Regenerate
              </button>
            )}
            {code && (
              <button
                type="button"
                className={`vis-tool${showCode ? ' on' : ''}`}
                title="The module Nova wrote"
                onClick={() => setShowCode((on) => !on)}
              >
                {showCode ? 'Hide code' : 'Show code'}
              </button>
            )}
          </span>
        </header>
        {waiting || work.kind === 'checking' ? (
          <p className="vis-shell-status" role="status">
            {work.kind === 'writing' && (
              <>
                Nova is drawing “{concept}”… {seconds} s{' '}
                <span className="vis-status-hint">(usually about a minute)</span>
              </>
            )}
            {work.kind === 'refining' && (
              <>
                Nova is changing it: “{work.request}”… {seconds} s{' '}
                <span className="vis-status-hint">(usually about a minute)</span>
              </>
            )}
            {work.kind === 'repairing' && (
              <>
                Nova is fixing what went wrong ({work.problems[0]})… {seconds} s
              </>
            )}
            {work.kind === 'checking' && 'Checking it in the sandbox…'}
          </p>
        ) : null}
        {!current && !notice && !frameSource && (
          <div className="vis-shell-waiting" aria-hidden="true">
            <span>✦</span>
          </div>
        )}
        {notice && !current && (
          <div className="vis-shell-broken" role="note">
            <strong>Nova couldn’t draw “{concept}”.</strong>
            {failure}
          </div>
        )}
        {frameSource && (
          <div className={`vis-shell-body${work.kind === 'refining' ? ' busy' : ''}`}>
            <SandboxedWidget
              source={frameSource}
              title={`Interactive visual: ${concept}`}
              onShown={shown}
              onProblems={refused}
            />
          </div>
        )}
        {code && showCode && <pre className="vis-code">{code}</pre>}
        {current && (
          <footer className="vis-shell-foot">
            {notice && (
              <div className="vis-refine-failed" role="note">
                <strong>
                  Nova couldn’t make that change
                  {notice.job.request ? `: “${notice.job.request}”` : ''}. The visual is as it was.
                </strong>
                {failure}
              </div>
            )}
            <form
              className="vis-refine"
              onSubmit={(event) => {
                event.preventDefault()
                const request = draft.trim()
                if (!request || busy) return
                setDraft('')
                refine(request)
              }}
            >
              <label className="vis-refine-field">
                <span className="vis-shell-star" aria-hidden="true">
                  ✦
                </span>
                <input
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Ask Nova to change it: “make the animation slower”, “add a graph beside it”"
                  aria-label="What Nova should change in this visual"
                />
              </label>
              <button type="submit" className="vis-pill vis-play" disabled={busy || !draft.trim()}>
                Refine
              </button>
            </form>
          </footer>
        )}
      </section>
    </div>
  )
}
