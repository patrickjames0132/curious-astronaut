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
 * The conversation (v10.9.0, replacing v9.108.0's one-shot Refine): at the
 * foot, a thread of what the reader and Nova said about the visual, and a
 * box to say more. Ask for a change ("make the car slower", "add a graph
 * beside it") and Nova's reply says what it changed, with a chip naming the
 * version it made; ask a question ("why does it settle?") and Nova answers
 * in words, the visual untouched. While Nova works, its reply waits in the
 * thread with what it is doing and the clock. A change goes through the
 * same checks and repair; one that fails leaves the visual as it was, said
 * in the thread with Try again. The versions stack (‹ 2 / 3 ›), and
 * Regenerate adds one too. The version on screen is kept as the concept's
 * visual, and the conversation with it.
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
 * where a draft stands under it; the visual; and the conversation at the
 * foot.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import SandboxedWidget from './SandboxedWidget'
import MathText from '../notation/MathText'
import { ClockIcon, formatDuration } from '../teacher/ResponseTimer'
import {
  brokeOnScreen,
  openVisual,
  regenerateVisual,
  retryVisual,
  showVersion,
  showVersionNumbered,
  stopVisual,
  trySuggestion,
  talkToVisual,
  useVisual,
  type VisualChat,
  type VisualMessage,
  type Work,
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

/** The least of what Nova is drawing kept beside the hint, in px: “… */
const REST_MIN = 28

/**
 * Whether the status line has room for "usually about a minute" (v10.11.0,
 * Patrick): it goes only when it and what Nova is doing ("Nova is drawing",
 * and a sliver of what) can't both fit beside the clock. Measured, since
 * that depends on the words, not on a width CSS could name.
 *
 * @param on The status line is up.
 * @returns A ref for the line, and whether the hint fits.
 */
function useHintRoom(on: boolean) {
  const line = useRef<HTMLParagraphElement>(null)
  const hintWidth = useRef(0)
  const [room, setRoom] = useState(true)
  useLayoutEffect(() => {
    const element = line.current
    if (!on || !element) return
    const measure = () => {
      const style = getComputedStyle(element)
      const inner =
        element.clientWidth -
        parseFloat(style.paddingLeft || '0') -
        parseFloat(style.paddingRight || '0')
      const width = (selector: string) =>
        element.querySelector<HTMLElement>(selector)?.getBoundingClientRect().width ?? 0
      const hint = width('.vis-status-hint')
      if (hint) hintWidth.current = hint
      // The gaps: the line's between its two halves, the time's between hint and clock.
      const need =
        width('.vis-status-lead') +
        REST_MIN +
        12 +
        hintWidth.current +
        10 +
        width('.vis-status-clock')
      setRoom(!element.clientWidth || need <= inner)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [on])
  return { line, room }
}

/**
 * What Nova is doing on a turn of the conversation, as its waiting reply says.
 *
 * @param work The job's work.
 * @returns The line.
 */
function turnStatus(work: Work): string {
  if (work.kind === 'checking') return 'Checking the change in the sandbox…'
  if (work.kind === 'repairing') return `Fixing what went wrong (${work.problems[0]})…`
  return 'Thinking it over…'
}

/**
 * Show a concept's visual, starting its job if it has none, and talk with
 * Nova about it.
 *
 * @param props Component props.
 * @param props.visualKey The job, e.g. `knowledge:<thread id>:visual:<node id>`.
 * @param props.concept The idea to show.
 * @param props.lesson Its lesson, when there is one.
 * @param props.figure A pinned figure it rebuilds (v10.11.0).
 * @param props.brief What Nova told the visualizer the figure shows.
 * @param props.initial A visual kept from before (the Knowledge Graph's
 *   node): the job's first version, with no call to Nova.
 * @param props.chat The conversation kept with it, and its last versions.
 * @param props.onKept A version was kept.
 * @param props.onChat The conversation changed.
 * @param props.onFullScreen Open it full screen, when that is offered.
 * @param props.onClose Close it, when it is full screen: a ✕ ends Nova's bar.
 * @returns The visual, or where its request stands.
 */
export default function TutorWidget({
  visualKey,
  concept,
  lesson,
  figure,
  brief,
  initial,
  chat,
  onKept,
  onChat,
  onFullScreen,
  onClose,
}: {
  visualKey: string
  concept: string
  lesson?: string
  figure?: string
  brief?: string
  initial?: string
  chat?: VisualChat
  onKept?: (source: string) => void
  onChat?: (chat: VisualChat) => void
  onFullScreen?: () => void
  onClose?: () => void
}) {
  const [draft, setDraft] = useState('')
  const [showCode, setShowCode] = useState(false)
  // A job begins with its first view; one already running carries on.
  useEffect(() => {
    openVisual(visualKey, { concept, lesson, figure, brief, onKept, onChat }, initial, chat)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per job
  }, [visualKey])
  const state = useVisual(visualKey)
  const work = state?.work ?? { kind: 'writing' }
  const versions = state?.versions ?? []
  const at = state?.at ?? 0
  const notice = state?.notice ?? null
  const busy = work.kind !== 'idle'
  const waiting = work.kind === 'writing' || work.kind === 'replying' || work.kind === 'repairing'
  const seconds = useSeconds(waiting, state?.since ?? 0)
  const current = versions[at]
  const last = versions[versions.length - 1]
  const messages = state?.messages ?? []
  const inThread = state?.inThread ?? false
  const [threadOpen, setThreadOpen] = useState(true)
  const statusUp = !inThread && (waiting || work.kind === 'checking')
  const { line: statusLine, room: hintRoom } = useHintRoom(statusUp)
  const threadRef = useRef<HTMLOListElement>(null)
  const boxRef = useRef<HTMLTextAreaElement>(null)
  // The box grows a line at a time as the message does (to a cap in CSS),
  // and starts one line high, the Send button's height.
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    box.style.height = 'auto'
    if (draft) box.style.height = `${box.scrollHeight}px`
  }, [draft])
  // The thread follows the conversation: a new line, or Nova's waiting reply, scrolls into view.
  useEffect(() => {
    const thread = threadRef.current
    if (thread) thread.scrollTop = thread.scrollHeight
  }, [messages.length, inThread, work.kind, threadOpen])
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
        <>
          <p className="vis-declined">{notice.problems[0]}</p>
          {/* What Nova would draw instead, a button away (v10.15.0). */}
          {notice.suggestion && (
            <button
              type="button"
              className="vis-pill vis-suggestion"
              title={`Draw Nova’s suggestion: ${notice.suggestion}`}
              onClick={() => trySuggestion(visualKey)}
            >
              <span className="vis-shell-star" aria-hidden="true">
                ✦
              </span>{' '}
              Try the suggestion
            </button>
          )}
        </>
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
              <span className="vis-pager-count" title={`Version ${current?.id} of ${last.id}`}>
                {current?.id} / {last.id}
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
            {/* A first draft stops here too (v10.11.0, Patrick): a visual
                asked for from the chat has no Show me to stop it. */}
            {(current || asked === 'draft') &&
              (asked === 'draft' ? (
                <button
                  type="button"
                  className="vis-tool vis-stoppable"
                  title={current ? 'Stop: keep the visual as it is' : 'Stop drawing it'}
                  aria-label={current ? 'Stop regenerating' : 'Stop drawing'}
                  onClick={() => stopVisual(visualKey)}
                >
                  <span className="vis-working">
                    <span className="vis-spin" />
                    <span className="vis-tool-word">{current ? ' Regenerating' : ' Drawing'}</span>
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
                aria-label={showCode ? 'Hide code' : 'Code'}
                onClick={() => setShowCode((on) => !on)}
              >
                {/* On a narrow card, the word gives way to </> (v10.11.0, Patrick). */}
                <svg
                  className="vis-tool-glyph"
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
                  <path d="M16 18l6-6-6-6M8 6l-6 6 6 6" />
                </svg>
                <span className="vis-tool-word">{showCode ? 'Hide code' : 'Code'}</span>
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
        {statusUp ? (
          <p className="vis-shell-status" role="status" ref={statusLine}>
            <span
              className="vis-status-text"
              // The whole line, under the pointer, when it's cut short.
              title={
                work.kind === 'writing'
                  ? `Nova is drawing “${concept}”…`
                  : work.kind === 'repairing'
                    ? `Nova is fixing what went wrong (${work.problems[0]})…`
                    : undefined
              }
            >
              {/* What Nova is doing stays whole; only what it's doing it to
                  gives way to an ellipsis (v10.11.0, Patrick). */}
              {/* Once the hint has no room, the name goes too: just "Nova
                  is drawing…" beside the clock (Patrick). */}
              {work.kind === 'writing' &&
                (hintRoom ? (
                  <>
                    <span className="vis-status-lead">Nova is drawing</span>{' '}
                    <span className="vis-status-rest">“{concept}”…</span>
                  </>
                ) : (
                  <span className="vis-status-lead">Nova is drawing…</span>
                ))}
              {work.kind === 'repairing' && (
                <>
                  <span className="vis-status-lead">Nova is fixing what went wrong</span>{' '}
                  <span className="vis-status-rest">({work.problems[0]})…</span>
                </>
              )}
              {work.kind === 'checking' && (
                <span className="vis-status-lead">Checking it in the sandbox…</span>
              )}
            </span>
            {/* The wait, at the right (v10.5.1, Patrick), on the chat's clock. */}
            {waiting && (
              <span className="vis-status-time">
                {work.kind !== 'repairing' && hintRoom && (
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
        {!current && !notice && work.kind !== 'idle' && (
          <div className="vis-shell-waiting" aria-hidden="true">
            <span>✦</span>
          </div>
        )}
        {/* A first draft stopped: nothing drawn, and a way to start again. */}
        {!current && !notice && work.kind === 'idle' && (
          <div className="vis-shell-broken vis-shell-stopped" role="note">
            <strong>Stopped before Nova drew “{concept}”.</strong>
            <button type="button" className="vis-pill" onClick={() => regenerateVisual(visualKey)}>
              ✦ Draw it
            </button>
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
          <div className="vis-shell-body">
            <SandboxedWidget
              source={current.source}
              title={`Interactive visual: ${concept}`}
              onProblems={(problems) => brokeOnScreen(visualKey, current.source, problems)}
            />
          </div>
        )}
        {current && (
          <footer className="vis-shell-foot">
            {/* The thread slides out from under the box when the
                conversation starts, and folds open and shut, so it stays
                mounted: grid rows from nothing to its height (v10.9.0,
                Patrick: "animation animation animation"). It grows to a
                fixed height, then scrolls. */}
            <div
              className={`vis-slide${messages.length > 0 || inThread ? ' open' : ''}`}
              aria-hidden={!(messages.length > 0 || inThread)}
            >
              <div className="vis-slide-clip">
                <div className="vis-thread-wrap">
                  <button
                    type="button"
                    className="vis-thread-toggle"
                    tabIndex={messages.length > 0 || inThread ? 0 : -1}
                    aria-expanded={threadOpen}
                    title={threadOpen ? 'Hide the conversation' : 'Show the conversation'}
                    onClick={() => setThreadOpen((open) => !open)}
                  >
                    <span
                      className={`vis-thread-caret${threadOpen ? ' open' : ''}`}
                      aria-hidden="true"
                    >
                      ▸
                    </span>
                    Conversation
                    <span className="vis-thread-count">
                      {messages.filter((line) => !line.kind).length}
                    </span>
                  </button>
                  <div className={`vis-slide${threadOpen ? ' open' : ''}`}>
                    <div className="vis-slide-clip">
                      <ol
                        className="vis-thread"
                        ref={threadRef}
                        aria-label={`Your conversation with Nova about “${concept}”`}
                      >
                        {messages.map((line, index) => (
                          <ThreadLine
                            key={line.id}
                            line={line}
                            onScreen={current.id}
                            known={(id) => versions.some((version) => version.id === id)}
                            canRetry={index === messages.length - 1 && !busy}
                            onShow={(id) => showVersionNumbered(visualKey, id)}
                            onRetry={() => retryVisual(visualKey)}
                          />
                        ))}
                        {inThread && (
                          <li className="vis-line vis-line-nova vis-line-waiting" role="status">
                            <span className="vis-line-mark" aria-hidden="true">
                              ✦
                            </span>
                            <span className="vis-line-body">
                              <span className="vis-status-text">{turnStatus(work)}</span>
                              {waiting && (
                                <span className="vis-status-clock">
                                  <ClockIcon />
                                  {formatDuration(seconds * 1000)}
                                </span>
                              )}
                            </span>
                          </li>
                        )}
                      </ol>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <form
              className="vis-refine"
              onSubmit={(event) => {
                event.preventDefault()
                const message = draft.trim()
                if (!message || busy) return
                setDraft('')
                setThreadOpen(true)
                talkToVisual(visualKey, message)
              }}
            >
              <label className="vis-refine-field">
                <span className="vis-shell-star" aria-hidden="true">
                  ✦
                </span>
                <textarea
                  ref={boxRef}
                  rows={1}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    // Enter sends, Shift+Enter starts a new line, as in the chat.
                    if (
                      event.key === 'Enter' &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault()
                      event.currentTarget.form?.requestSubmit()
                    }
                  }}
                  placeholder="Ask Nova about this visual, or for a change"
                  aria-label="What to say to Nova about this visual"
                />
              </label>
              {asked === 'change' ? (
                <button
                  type="button"
                  className="vis-pill vis-play vis-stoppable"
                  title="Stop: keep the visual as it is"
                  aria-label="Stop Nova’s reply"
                  onClick={() => stopVisual(visualKey)}
                >
                  <span className="vis-working">
                    <span className="vis-spin" /> Working
                  </span>
                  <span className="vis-stop">
                    <span className="vis-stop-glyph" aria-hidden="true" /> Stop
                  </span>
                </button>
              ) : (
                <button
                  type="submit"
                  className="vis-pill vis-play"
                  title="Send (Enter); Shift+Enter for a new line"
                  disabled={busy || !draft.trim()}
                >
                  Send
                </button>
              )}
            </form>
          </footer>
        )}
      </section>
    </div>
  )
}

/**
 * One line of the conversation: the reader's message, Nova's reply (with a
 * chip for the version it made), or what happened (drawn afresh, stopped, a
 * change that failed, with Try again on the last).
 *
 * @param props Component props.
 * @param props.line The line.
 * @param props.onScreen The number of the version on screen.
 * @param props.known Whether a version is still at hand, by its number (a
 *   saved conversation keeps only the last few).
 * @param props.canRetry It is the last line, and Nova is idle.
 * @param props.onShow Show a version, by its number.
 * @param props.onRetry Try the failed change again.
 * @returns The line.
 */
function ThreadLine({
  line,
  onScreen,
  known,
  canRetry,
  onShow,
  onRetry,
}: {
  line: VisualMessage
  onScreen: number
  known: (id: number) => boolean
  canRetry: boolean
  onShow: (id: number) => void
  onRetry: () => void
}) {
  const chip = line.version !== undefined && (
    <button
      type="button"
      className={`vis-version-chip${line.version === onScreen ? ' on' : ''}`}
      disabled={!known(line.version)}
      title={
        !known(line.version)
          ? 'An earlier version, no longer kept'
          : line.version === onScreen
            ? 'This version is on screen'
            : `Show version ${line.version}`
      }
      onClick={() => line.version !== undefined && onShow(line.version)}
    >
      {`v${line.version}`}
    </button>
  )
  if (line.from === 'reader')
    return (
      <li className="vis-line vis-line-reader">
        <span className="vis-line-body">{line.text}</span>
      </li>
    )
  return (
    <li className={`vis-line vis-line-nova${line.kind ? ` vis-line-${line.kind}` : ''}`}>
      <span className="vis-line-mark" aria-hidden="true">
        ✦
      </span>
      <span className="vis-line-body">
        <span className="vis-line-text">
          <MathText>{line.text}</MathText>
        </span>
        {chip}
        {line.kind === 'failed' && line.problems?.length ? (
          <ul className="vis-line-problems">
            {line.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        ) : null}
        {line.kind === 'failed' && canRetry && (
          <button type="button" className="vis-pill" onClick={onRetry}>
            Try again
          </button>
        )}
      </span>
    </li>
  )
}
