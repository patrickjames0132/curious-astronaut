/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A visual the tutor writes on request (v9.107.0): ask for one, run it in its
 * sandbox, and when the sandbox refuses it (its checks, or code that throws)
 * send the attempt and its problems back for one repair (also when it
 * throws later, mid-play). The reader never sees a broken one, only a notice
 * with Try again. Writing a whole visual takes a minute or so, so the wait
 * counts its seconds.
 *
 * Refine (v9.108.0): a box at the foot asks Nova for a change ("make the
 * car slower", "add a graph beside it"). The tutor gets the visual on
 * screen, the request and the earlier requests, and the revision goes
 * through the same checks and repair. The versions stack (‹ 2 / 3 ›), and
 * Regenerate adds one too. A refinement that fails leaves the visual as it
 * was, with a notice. The version on screen is kept as the concept's
 * visual.
 *
 * Since v10.1.0 this is only a view: the work is a job (`jobs.ts`), by
 * `visualKey`, which outlives it, so a visual carries on being drawn when
 * the reader leaves and shows where it got to when they come back, and two
 * views of one job (the lesson's and full screen's) show the same thing.
 * Attempts are checked by `VisualChecker`; the frame here shows only the
 * version on screen.
 *
 * The button that asked stops it (v10.1.0): while Nova works on a
 * Regenerate or a change, that button spins and reads Stop under the
 * pointer, and a click drops the request, the visual staying as it was.
 *
 * It all sits in one card, the shell (v9.108.0): Nova's bar on top with
 * the versions, Regenerate, the code, full screen or its ✕ (where offered),
 * the code opening under it;
 * where the request stands under it; the visual, dimmed while Nova changes
 * it; and the Refine box at the foot.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState } from 'react'
import SandboxedWidget from './SandboxedWidget'
import { ClockIcon, formatDuration } from '../teacher/ResponseTimer'
import {
  brokeOnScreen,
  openVisual,
  refineVisual,
  regenerateVisual,
  retryVisual,
  showVersion,
  stopVisual,
  useVisual,
} from './jobs'

/**
 * Seconds since a moment, ticking while a wait lasts.
 *
 * @param waiting A wait is on.
 * @param since When it began.
 * @returns Whole seconds waited.
 */
function useSeconds(waiting: boolean, since: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!waiting) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [waiting, since])
  return waiting ? Math.max(0, Math.floor((now - since) / 1000)) : 0
}

/**
 * Show a concept's visual, starting its job if it has none, and refine it
 * on request.
 *
 * @param props Component props.
 * @param props.visualKey The job, e.g. `knowledge:<thread id>:visual:<node id>`.
 * @param props.concept The idea to show.
 * @param props.lesson Its lesson, when there is one.
 * @param props.initial A visual kept from before (the Knowledge Graph's
 *   node): the job's first version, with no call to Nova.
 * @param props.onKept A version was kept.
 * @param props.onFullScreen Open it full screen, when that is offered.
 * @param props.onClose Close it, when it is full screen: a ✕ ends Nova's bar.
 * @returns The visual, or where its request stands.
 */
export default function TutorWidget({
  visualKey,
  concept,
  lesson,
  initial,
  onKept,
  onFullScreen,
  onClose,
}: {
  visualKey: string
  concept: string
  lesson?: string
  initial?: string
  onKept?: (source: string) => void
  onFullScreen?: () => void
  onClose?: () => void
}) {
  const [draft, setDraft] = useState('')
  const [showCode, setShowCode] = useState(false)
  // A job begins with its first view; one already running carries on.
  useEffect(() => {
    openVisual(visualKey, { concept, lesson, onKept }, initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per job
  }, [visualKey])
  const state = useVisual(visualKey)
  const work = state?.work ?? { kind: 'writing' }
  const versions = state?.versions ?? []
  const at = state?.at ?? 0
  const notice = state?.notice ?? null
  const busy = work.kind !== 'idle'
  const waiting = work.kind === 'writing' || work.kind === 'refining' || work.kind === 'repairing'
  const seconds = useSeconds(waiting, state?.since ?? 0)
  const current = versions[at]
  // The button that asked is the one that stops it (v10.1.0, Patrick):
  // while Nova works on a Regenerate or a change, that button spins with
  // what it's doing and turns into Stop under the pointer.
  const asked = state?.asked ?? null
  const code = (work.kind === 'checking' ? work.source : current?.source) ?? notice?.source
  // A decline is Nova's judgement, not a failure (v10.4.0): its reason, and
  // no Try again, which would only be judged the same.
  const failure = notice && (
    <>
      {notice.declined ? (
        <p className="vis-declined">{notice.problems[0]}</p>
      ) : (
        <ul>
          {notice.problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      {!notice.declined && (
        <button type="button" className="vis-pill" onClick={() => retryVisual(visualKey)}>
          Try again
        </button>
      )}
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
                onClick={() => showVersion(visualKey, at - 1)}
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
                onClick={() => showVersion(visualKey, at + 1)}
              >
                ›
              </button>
            </span>
          )}
          <span className="vis-shell-label" title={current?.label}>
            {current ? (current.request ? `“${current.label}”` : current.label) : concept}
          </span>
          <span className="vis-shell-actions">
            {current &&
              (asked === 'draft' ? (
                <button
                  type="button"
                  className="vis-tool vis-stoppable"
                  title="Stop: keep the visual as it is"
                  aria-label="Stop regenerating"
                  onClick={() => stopVisual(visualKey)}
                >
                  <span className="vis-working">
                    <span className="vis-spin" />
                    <span className="vis-tool-word"> Regenerating</span>
                  </span>
                  <span className="vis-stop">
                    <span className="vis-stop-glyph" aria-hidden="true" />
                    <span className="vis-tool-word"> Stop</span>
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  className="vis-tool"
                  title="Ask Nova for a new visual of this concept, as a new version"
                  aria-label="↻ Regenerate"
                  disabled={busy}
                  onClick={() => regenerateVisual(visualKey)}
                >
                  ↻<span className="vis-tool-word"> Regenerate</span>
                </button>
              ))}
            {code && (
              <button
                type="button"
                className={`vis-tool${showCode ? ' on' : ''}`}
                title={showCode ? 'Hide the module Nova wrote' : 'Show the module Nova wrote'}
                onClick={() => setShowCode((on) => !on)}
              >
                {showCode ? 'Hide code' : 'Code'}
              </button>
            )}
            {onFullScreen && (
              <button
                type="button"
                className="vis-tool vis-tool-icon"
                title="Full screen"
                aria-label="Full screen"
                onClick={onFullScreen}
              >
                {/* Drawn, not the ⤢ character, so it sits dead centre (v10.5.1). */}
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                </svg>
              </button>
            )}
            {onClose && (
              <button
                type="button"
                className="vis-tool"
                title="Close full screen (Esc)"
                aria-label="Close full screen"
                onClick={onClose}
              >
                ✕
              </button>
            )}
          </span>
        </header>
        {/* The code opens where its button is, under the bar (Patrick):
            at the foot it looked as if the button did nothing. It slides
            open and shut rather than appearing, so it stays mounted. */}
        {code && (
          <div className={`vis-code-wrap${showCode ? ' open' : ''}`} aria-hidden={!showCode}>
            <div className="vis-code-clip">
              <pre className="vis-code" tabIndex={showCode ? 0 : -1}>
                {code}
              </pre>
            </div>
          </div>
        )}
        {waiting || work.kind === 'checking' ? (
          <p className="vis-shell-status" role="status">
            <span className="vis-status-text">
              {work.kind === 'writing' && <>Nova is drawing “{concept}”…</>}
              {work.kind === 'refining' && <>Nova is changing it: “{work.request}”…</>}
              {work.kind === 'repairing' && (
                <>Nova is fixing what went wrong ({work.problems[0]})…</>
              )}
              {work.kind === 'checking' && 'Checking it in the sandbox…'}
            </span>
            {/* The wait, at the right (v10.5.1, Patrick), on the chat's clock. */}
            {waiting && (
              <span className="vis-status-time">
                {work.kind !== 'repairing' && (
                  <span className="vis-status-hint">usually about a minute</span>
                )}
                <span className="vis-status-clock">
                  <ClockIcon />
                  {formatDuration(seconds * 1000)}
                </span>
              </span>
            )}
          </p>
        ) : null}
        {!current && !notice && (
          <div className="vis-shell-waiting" aria-hidden="true">
            <span>✦</span>
          </div>
        )}
        {notice && !current && (
          <div className="vis-shell-broken" role="note">
            <strong>
              {notice.declined
                ? `Nova didn’t draw “${concept}”.`
                : `Nova couldn’t draw “${concept}”.`}
            </strong>
            {failure}
          </div>
        )}
        {current && (
          <div className={`vis-shell-body${work.kind === 'refining' ? ' busy' : ''}`}>
            <SandboxedWidget
              source={current.source}
              title={`Interactive visual: ${concept}`}
              onProblems={(problems) => brokeOnScreen(visualKey, current.source, problems)}
            />
          </div>
        )}
        {current && (
          <footer className="vis-shell-foot">
            {notice && (
              <div className="vis-refine-failed" role="note">
                <strong>
                  {notice.declined
                    ? 'Nova didn’t make that change'
                    : 'Nova couldn’t make that change'}
                  {notice.request ? `: “${notice.request}”` : ''}. The visual is as it was.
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
                refineVisual(visualKey, request)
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
              {asked === 'change' ? (
                <button
                  type="button"
                  className="vis-pill vis-play vis-stoppable"
                  title="Stop: keep the visual as it is"
                  aria-label="Stop refining"
                  onClick={() => stopVisual(visualKey)}
                >
                  <span className="vis-working">
                    <span className="vis-spin" /> Refining
                  </span>
                  <span className="vis-stop">
                    <span className="vis-stop-glyph" aria-hidden="true" /> Stop
                  </span>
                </button>
              ) : (
                <button
                  type="submit"
                  className="vis-pill vis-play"
                  disabled={busy || !draft.trim()}
                >
                  Refine
                </button>
              )}
            </form>
          </footer>
        )}
      </section>
    </div>
  )
}
