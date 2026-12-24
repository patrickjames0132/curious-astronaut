/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The tutor's visuals as work that outlives the screen (v10.1.0). Each
 * visual is a job, by key, kept at module level like a lesson being written
 * (`knowledge/useLessons`): its versions, which one is on screen, what Nova
 * is doing now, the conversation about it, and why the last try failed. A
 * view (`TutorWidget`) shows a job and sends it the reader's messages;
 * leaving it never stops the work, so several visuals can be drawn at once
 * and revisited while they run.
 *
 * The conversation (v10.9.0, replacing v9.108.0's one-shot Refine): the
 * reader talks with Nova about the visual on screen, turn after turn. Each
 * reply either changes the visual, making a version and saying what it
 * changed, or answers in words alone. Regenerating, stopping and failing
 * show in the thread too, so it reads as the visual's history. Versions
 * are only ever added, each with a number of its own, so a reply's version
 * chip always names the same one.
 *
 * The sandbox's verdict comes from `VisualChecker`, mounted once for the
 * whole app: it runs every attempt being checked in a hidden frame of its
 * own and reports here, so an attempt is checked whether or not anything
 * shows it. A refused attempt goes back to the tutor for one repair (told
 * the request it was for); one that passes becomes a version and is kept
 * (`keepWidget` on the server, and the job's own `onKept`, the Knowledge
 * Graph's node). A version that breaks later, mid-play on screen, is
 * repaired in place. The conversation, with the last few versions, goes to
 * the job's `onChat` (the node too), so it survives a reload.
 *
 * While Nova works on a job it holds its key in `tools/busy.ts`, so a key
 * under `knowledge:<thread id>:` spins the paper's Knowledge Graph card.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { VisualDeclinedError, keepWidget, talkAboutWidget, writeWidget } from '../api/knowledge'
import { markBusy } from '../tools/busy'

/** How many repairs an attempt gets before it is given up on. */
export const REPAIRS = 1
/** How many versions, and how many messages, a saved conversation keeps: an
 *  exploration is saved on unload too, where a request's body is capped. */
export const SAVED_VERSIONS = 5
export const SAVED_MESSAGES = 40

/** One version the sandbox passed: its code, and what made it. */
export type Version = {
  /** Its number, from 1, never reused (v10.9.0): what chips and the pager show. */
  id: number
  source: string
  /** The reader's message that made it, or null for a draft. */
  request: string | null
  /** What it is, on Nova's bar. */
  label: string
}

/** One line of the conversation about a visual (v10.9.0). */
export type VisualMessage = {
  id: number
  from: 'reader' | 'nova'
  text: string
  /** The version a Nova line made, by its `id`. */
  version?: number
  /**
   * A Nova line that is no reply: `event` for what happened (drawn afresh,
   * stopped), `failed` for a change that could not be made, with `problems`.
   */
  kind?: 'event' | 'failed'
  problems?: string[]
  /** What Try again re-sends after a failure: the reader's message, or null
   *  for a fresh draft. */
  retry?: string | null
}

/** What a job saves so it survives a reload: the conversation and its last versions. */
export type VisualChat = { versions: Version[]; messages: VisualMessage[] }

/** What a piece of work is for: the version it will make. */
type Plan = {
  request: string | null
  label: string
  /** It repairs the version on screen, which it replaces, rather than adding one. */
  replaces: boolean
  /** A turn of the conversation: Nova replies in the thread. */
  turn?: boolean
  /** What Nova said with the change it is checking. */
  reply?: string
}

/** What is happening now. */
export type Work =
  | { kind: 'idle' }
  | { kind: 'writing' }
  | { kind: 'replying'; request: string }
  | { kind: 'repairing'; problems: string[] }
  | { kind: 'checking'; source: string; repairs: number }

/** Why the first draft failed, and the attempt that failed. */
export type Notice = {
  problems: string[]
  source?: string
  request: string | null
  /** Nova judged it not worth drawing (v10.4.0): `problems` holds why, and
   *  asking again would only be judged the same. */
  declined?: boolean
  /** What Nova would draw instead (v10.15.0): ✦ Try the suggestion asks
   *  for it. */
  suggestion?: string
}

/** A job as a view sees it. */
export type VisualState = {
  versions: Version[]
  /** The version on screen, by its place in `versions`. */
  at: number
  work: Work
  /** Why the first draft failed; once there is a version, failures are in the thread. */
  notice: Notice | null
  /** The conversation, oldest first. */
  messages: VisualMessage[]
  /** When the current wait began, for its count of seconds. */
  since: number
  /**
   * What the reader asked for that Nova is working on (v10.1.0), so the
   * button that asked can stop it: a new draft or a message; null when
   * Nova is idle or mending a version that broke on its own.
   */
  asked: 'draft' | 'change' | null
  /** Nova is working on a turn of the conversation: it waits in the thread. */
  inThread: boolean
}

/** What a job is of, and who else keeps what it makes. */
export type VisualSpec = {
  concept: string
  /** The lesson that grounds it, as it was when the job began. */
  lesson?: string
  /** A pinned figure it rebuilds (v10.11.0: Nova's `make_interactive`). */
  figure?: string
  /** What Nova told the visualizer the figure shows. */
  brief?: string
  /** A version was kept: the Knowledge Graph saves it on the node. */
  onKept?: (source: string) => void
  /** The conversation changed: the Knowledge Graph saves it on the node. */
  onChat?: (chat: VisualChat) => void
}

/** A job and its machinery. */
type Job = {
  spec: VisualSpec
  state: VisualState
  plan: Plan
  aborter: AbortController | null
  /** Its hold on `tools/busy.ts` while Nova works. */
  release?: () => void
}

/** Every job, by key. */
const JOBS = new Map<string, Job>()
/** Who to tell when any changes. */
const LISTENERS = new Set<() => void>()
/** Bumped on every change, so snapshots of derived lists stay stable. */
let revision = 0

/** Tell the views. */
function changed() {
  revision += 1
  for (const listener of LISTENERS) listener()
}

/**
 * Change a job's state, holding its busy key while Nova works.
 *
 * @param key The job.
 * @param patch What changes.
 */
function update(key: string, patch: Partial<VisualState>) {
  const job = JOBS.get(key)
  if (!job) return
  const before = job.state.work.kind
  job.state = { ...job.state, ...patch }
  if (patch.work && patch.work.kind !== before) job.state.since = Date.now()
  const busy = job.state.work.kind !== 'idle'
  // A suggested first draft carries a request but is a draft (v10.15.0):
  // only a turn of the conversation is a change.
  job.state.asked =
    !busy || job.plan.replaces ? null : job.plan.request && job.plan.turn ? 'change' : 'draft'
  job.state.inThread = busy && !!job.plan.turn
  if (busy && !job.release) job.release = markBusy(key)
  if (!busy && job.release) {
    job.release()
    job.release = undefined
  }
  changed()
}

/**
 * The next number for a list of numbered things.
 *
 * @param items Versions or messages.
 * @returns One past the highest.
 */
function nextId(items: { id: number }[]): number {
  return items.reduce((highest, item) => Math.max(highest, item.id), 0) + 1
}

/**
 * A line added to the conversation.
 *
 * @param job The job.
 * @param line The line, without its number.
 * @returns The messages with it.
 */
function said(job: Job, line: Omit<VisualMessage, 'id'>): VisualMessage[] {
  return [...job.state.messages, { ...line, id: nextId(job.state.messages) }]
}

/**
 * What a job saves: its conversation, and its last versions with the one on
 * screen among them.
 *
 * @param state The job's state.
 * @returns The chat to save.
 */
export function savedChat(state: VisualState): VisualChat {
  const onScreen = state.versions[state.at]
  let versions = state.versions.slice(-SAVED_VERSIONS)
  if (onScreen && !versions.includes(onScreen))
    versions = [onScreen, ...state.versions.slice(-(SAVED_VERSIONS - 1))]
  return { versions, messages: state.messages.slice(-SAVED_MESSAGES) }
}

/**
 * Hand the conversation to the job's keeper.
 *
 * @param key The job.
 */
function persist(key: string) {
  const job = JOBS.get(key)
  if (job?.spec.onChat && (job.state.messages.length || job.state.versions.length > 1))
    job.spec.onChat(savedChat(job.state))
}

/**
 * Give up on a job's work in hand, with what went wrong: before there is a
 * version, as the notice; after, as a line in the thread.
 *
 * @param key The job.
 * @param problems What went wrong.
 * @param source The attempt that failed, if one came back.
 * @param declined Nova judged it not worth drawing, rather than failing.
 * @param suggestion What Nova would draw instead, when it declined.
 * @returns Nothing; the job is idle.
 */
function fail(
  key: string,
  problems: string[],
  source?: string,
  declined?: boolean,
  suggestion?: string | null,
) {
  const job = JOBS.get(key)
  if (!job) return
  if (!job.state.versions.length) {
    const notice: Notice = { problems, source, request: job.plan.request }
    if (declined) notice.declined = true
    if (declined && suggestion) notice.suggestion = suggestion
    return update(key, { work: { kind: 'idle' }, notice })
  }
  const { plan } = job
  const text = plan.turn
    ? 'I couldn’t make that change. The visual is as it was.'
    : plan.replaces
      ? 'The visual broke, and I couldn’t mend it.'
      : 'I couldn’t draw it afresh. The visual is as it was.'
  update(key, {
    work: { kind: 'idle' },
    notice: null,
    messages: said(job, {
      from: 'nova',
      kind: 'failed',
      text,
      problems,
      retry: plan.turn ? plan.request : null,
    }),
  })
  persist(key)
}

/** What a call to the tutor came back with: a module, and anything Nova said. */
type Answer = { source: string | null; reply?: string }

/**
 * Start a piece of work: ask the tutor, then hand what comes back to the
 * checker, or, for an answer in words, to the thread. Starting one stops
 * any already out.
 *
 * @param key The job.
 * @param plan What it is for.
 * @param waiting What to show meanwhile.
 * @param ask The request to the tutor.
 */
function start(
  key: string,
  plan: Plan,
  waiting: Work,
  ask: (spec: VisualSpec, signal: AbortSignal) => Promise<Answer>,
) {
  const job = JOBS.get(key)
  if (!job) return
  job.aborter?.abort()
  const controller = new AbortController()
  job.aborter = controller
  job.plan = plan
  update(key, { work: waiting, notice: null })
  ask(job.spec, controller.signal)
    .then(({ source, reply }) => {
      if (controller.signal.aborted) return
      if (source === null) {
        update(key, {
          work: { kind: 'idle' },
          messages: said(job, { from: 'nova', text: reply || 'I have nothing to add.' }),
        })
        return persist(key)
      }
      job.plan = { ...job.plan, reply }
      update(key, { work: { kind: 'checking', source, repairs: 0 } })
    })
    .catch((error: Error) => {
      if (!controller.signal.aborted) {
        const declined = error instanceof VisualDeclinedError
        fail(key, [error.message], undefined, declined, declined ? error.suggestion : null)
      }
    })
}

/**
 * A new draft: the first, or Regenerate (and Try again after a draft
 * failed), which asks afresh past the cache.
 *
 * @param key The job.
 * @param fresh Skip the cached visual.
 */
function draft(key: string, fresh: boolean) {
  const job = JOBS.get(key)
  if (!job) return
  start(
    key,
    {
      request: null,
      label: job.state.versions.length ? 'Regenerated' : 'First draft',
      replaces: false,
    },
    { kind: 'writing' },
    ({ concept, lesson, figure, brief }, signal) =>
      writeWidget({ concept, lesson, figure, brief, fresh: fresh || undefined }, signal).then(
        (source) => ({ source }),
      ),
  )
}

/**
 * A first draft of what a decline suggested instead (v10.15.0): the
 * suggestion goes as the request, and the visualizer draws it.
 *
 * @param key The job.
 * @param suggestion What Nova suggested.
 */
function suggested(key: string, suggestion: string) {
  start(
    key,
    { request: suggestion, label: 'Nova’s suggestion', replaces: false },
    { kind: 'writing' },
    ({ concept, lesson, figure, brief }, signal) =>
      writeWidget({ concept, lesson, figure, brief, request: suggestion }, signal).then(
        (source) => ({ source }),
      ),
  )
}

/**
 * Repair an attempt the sandbox refused, or give up on it.
 *
 * @param key The job.
 * @param source The attempt.
 * @param repairs How many repairs it has had.
 * @param problems What was wrong.
 * @returns Nothing; the work runs on.
 */
function repair(key: string, source: string, repairs: number, problems: string[]) {
  const job = JOBS.get(key)
  if (!job) return
  if (repairs >= REPAIRS) return fail(key, problems, source)
  const signal = job.aborter?.signal
  update(key, { work: { kind: 'repairing', problems } })
  const { concept, lesson, figure, brief } = job.spec
  writeWidget(
    {
      concept,
      lesson,
      figure,
      brief,
      previous: source,
      problems,
      request: job.plan.request ?? undefined,
    },
    signal,
  )
    .then((fixed) => {
      if (!signal?.aborted)
        update(key, { work: { kind: 'checking', source: fixed, repairs: repairs + 1 } })
    })
    .catch((error: Error) => {
      if (!signal?.aborted) fail(key, [error.message], source)
    })
}

/**
 * Keep a version as the concept's visual: on the server, and with the
 * job's keeper.
 *
 * @param job The job.
 * @param source The version's module.
 */
function keep(job: Job, source: string) {
  const { concept, lesson, figure } = job.spec
  void keepWidget({ concept, lesson, source, figure })
  job.spec.onKept?.(source)
}

/**
 * Open a job: start it if it is new, from a kept visual (no call to Nova)
 * or with a first draft. A job already there carries on as it is.
 *
 * @param key The job, e.g. `knowledge:<thread id>:visual:<node id>`.
 * @param spec What it is of.
 * @param initial A visual kept from before.
 * @param chat The conversation kept with it (v10.9.0), with its versions.
 */
export function openVisual(
  key: string,
  spec: VisualSpec,
  initial?: string,
  chat?: VisualChat,
): void {
  if (JOBS.has(key)) return
  let versions: Version[] = initial
    ? [{ id: 1, source: initial, request: null, label: 'Kept' }]
    : []
  let at = 0
  if (initial && chat?.versions.length) {
    const found = chat.versions.findIndex((version) => version.source === initial)
    versions =
      found >= 0
        ? chat.versions
        : [
            ...chat.versions,
            { id: nextId(chat.versions), source: initial, request: null, label: 'Kept' },
          ]
    at = found >= 0 ? found : versions.length - 1
  }
  JOBS.set(key, {
    spec,
    state: {
      versions,
      at,
      work: { kind: 'idle' },
      notice: null,
      messages: initial ? (chat?.messages ?? []) : [],
      since: Date.now(),
      asked: null,
      inThread: false,
    },
    plan: { request: null, label: 'First draft', replaces: false },
    aborter: null,
  })
  if (initial) changed()
  else draft(key, false)
}

/**
 * A turn of the conversation, sent: the tutor gets the version on screen,
 * the message and what was said before.
 *
 * @param key The job.
 * @param message What the reader said.
 * @param again Try again: the message is in the thread already.
 */
function talk(key: string, message: string, again: boolean) {
  const job = JOBS.get(key)
  const current = job?.state.versions[job.state.at]
  if (!job || !current) return
  const { versions } = job.state
  const conversation = job.state.messages.map((line) => ({
    from: line.from,
    text: line.text,
    version: line.version,
  }))
  if (!again) job.state = { ...job.state, messages: said(job, { from: 'reader', text: message }) }
  const last = versions[versions.length - 1]
  const onScreen = versions.length > 1 ? `${current.id} of ${last.id}` : undefined
  start(
    key,
    { request: message, label: message, replaces: false, turn: true },
    { kind: 'replying', request: message },
    (spec, signal) =>
      talkAboutWidget(
        {
          concept: spec.concept,
          lesson: spec.lesson,
          figure: spec.figure,
          brief: spec.brief,
          current: current.source,
          request: message,
          conversation,
          onScreen,
        },
        signal,
      ),
  )
  persist(key)
}

/**
 * Say something to Nova about the version on screen (v10.9.0): a change to
 * make, or a question. The reply lands in the thread.
 *
 * @param key The job.
 * @param message What the reader said.
 */
export function talkToVisual(key: string, message: string): void {
  talk(key, message, false)
}

/**
 * A new draft past the cache, as a new version.
 *
 * @param key The job.
 */
export function regenerateVisual(key: string): void {
  draft(key, true)
}

/**
 * Try the last failed piece of work again: the first draft, the message,
 * or a fresh draft.
 *
 * @param key The job.
 * @returns Nothing; the work runs on.
 */
export function retryVisual(key: string): void {
  const job = JOBS.get(key)
  if (!job) return
  const last = job.state.messages[job.state.messages.length - 1]
  if (job.state.versions.length && last?.kind === 'failed' && last.retry)
    return talk(key, last.retry, true)
  // A suggested draft that failed is tried again as the suggestion.
  const asked = job.state.notice?.request
  if (!job.state.versions.length && asked) return suggested(key, asked)
  draft(key, true)
}

/**
 * ✦ Try the suggestion (v10.15.0, Patrick: "can we add a quick button for
 * trying it's suggestion?"): draw what Nova suggested when it declined.
 *
 * @param key The job.
 */
export function trySuggestion(key: string): void {
  const suggestion = JOBS.get(key)?.state.notice?.suggestion
  if (suggestion) suggested(key, suggestion)
}

/**
 * Show another version, and keep it.
 *
 * @param key The job.
 * @param index The version, by its place in the list.
 */
export function showVersion(key: string, index: number): void {
  const job = JOBS.get(key)
  const version = job?.state.versions[index]
  if (!job || !version) return
  update(key, { at: index, notice: null })
  keep(job, version.source)
  persist(key)
}

/**
 * Show a version by its number, as a reply's chip asks.
 *
 * @param key The job.
 * @param id The version's number.
 */
export function showVersionNumbered(key: string, id: number): void {
  const index = JOBS.get(key)?.state.versions.findIndex((version) => version.id === id) ?? -1
  if (index >= 0) showVersion(key, index)
}

/**
 * The checker's verdict on an attempt: shown, it becomes a version (or
 * replaces the one it repaired) and is kept; refused, it is repaired.
 * A verdict on anything but the attempt being checked is ignored.
 *
 * @param key The job.
 * @param source The attempt the verdict is on.
 * @param problems What was wrong, or nothing when it passed.
 * @returns Nothing; the job moves on.
 */
export function checked(key: string, source: string, problems: string[] | null): void {
  const job = JOBS.get(key)
  const work = job?.state.work
  if (!job || work?.kind !== 'checking' || work.source !== source) return
  if (problems) return repair(key, source, work.repairs, problems)
  const { versions, at } = job.state
  const { plan } = job
  if (plan.replaces && versions[at]) {
    update(key, {
      versions: versions.map((version, index) => (index === at ? { ...version, source } : version)),
      work: { kind: 'idle' },
    })
  } else {
    // Versions are only ever added (v10.9.0), so a chip names one for good.
    const made: Version = {
      id: nextId(versions),
      source,
      request: plan.request,
      label: plan.label,
    }
    const line: Omit<VisualMessage, 'id'> | null = plan.turn
      ? { from: 'nova', text: plan.reply || 'I changed it.', version: made.id }
      : versions.length
        ? { from: 'nova', kind: 'event', text: 'Drew it afresh.', version: made.id }
        : null
    update(key, {
      versions: [...versions, made],
      at: versions.length,
      work: { kind: 'idle' },
      messages: line ? said(job, line) : job.state.messages,
    })
  }
  keep(job, source)
  persist(key)
}

/**
 * The version on screen broke mid-play: repair it in place.
 *
 * @param key The job.
 * @param source The version that broke.
 * @param problems What went wrong.
 */
export function brokeOnScreen(key: string, source: string, problems: string[]): void {
  const job = JOBS.get(key)
  const current = job?.state.versions[job.state.at]
  if (!job || job.state.work.kind !== 'idle' || current?.source !== source) return
  job.aborter?.abort()
  job.aborter = new AbortController()
  job.plan = { request: current.request, label: current.label, replaces: true }
  repair(key, source, 0, problems)
}

/**
 * Stop what Nova is doing on a job (v10.1.0): the reader thought better of
 * a Regenerate or a message. The request is dropped, an attempt being
 * checked with it, and the version on screen stays as it was; nothing
 * failed, so there is no notice, only "Stopped." in the thread.
 *
 * @param key The job.
 */
export function stopVisual(key: string): void {
  const job = JOBS.get(key)
  if (!job || job.state.work.kind === 'idle') return
  job.aborter?.abort()
  job.aborter = null
  const messages = job.state.versions.length
    ? said(job, { from: 'nova', kind: 'event', text: 'Stopped.' })
    : job.state.messages
  update(key, { work: { kind: 'idle' }, notice: null, messages })
  persist(key)
}

/**
 * Stop a job and forget it (the gallery's visuals when they go, and tests).
 *
 * @param key The job.
 */
export function forgetVisual(key: string): void {
  const job = JOBS.get(key)
  if (!job) return
  job.aborter?.abort()
  job.release?.()
  JOBS.delete(key)
  changed()
}

/**
 * Subscribe to every job.
 *
 * @param listener Called on any change.
 * @returns The unsubscribe.
 */
function subscribe(listener: () => void) {
  LISTENERS.add(listener)
  return () => LISTENERS.delete(listener)
}

/**
 * A job's state, live.
 *
 * @param key The job.
 * @returns Its state, or undefined while there is none.
 */
export function useVisual(key: string): VisualState | undefined {
  const read = useCallback(() => JOBS.get(key)?.state, [key])
  return useSyncExternalStore(subscribe, read)
}

/** The attempts being checked, cached per revision so the snapshot is stable. */
let checking: { revision: number; list: { key: string; source: string }[] } = {
  revision: -1,
  list: [],
}

/**
 * Every attempt being checked now, for `VisualChecker`.
 *
 * @returns Each job's key and the attempt's source.
 */
function readChecking(): { key: string; source: string }[] {
  if (checking.revision !== revision) {
    const list: { key: string; source: string }[] = []
    for (const [key, job] of JOBS)
      if (job.state.work.kind === 'checking') list.push({ key, source: job.state.work.source })
    const same =
      list.length === checking.list.length &&
      list.every(
        (item, index) =>
          item.key === checking.list[index].key && item.source === checking.list[index].source,
      )
    checking = { revision, list: same ? checking.list : list }
  }
  return checking.list
}

/**
 * The attempts being checked, live.
 *
 * @returns Each job's key and the attempt's source.
 */
export function useChecking(): { key: string; source: string }[] {
  return useSyncExternalStore(subscribe, readChecking)
}

/**
 * The jobs under a prefix Nova is working on now, as a sorted, joined
 * string so the snapshot compares by value.
 *
 * @param prefix A key's start.
 * @returns Their keys, joined by newlines.
 */
function workingUnder(prefix: string): string {
  const keys: string[] = []
  for (const [key, job] of JOBS)
    if (key.startsWith(prefix) && job.state.work.kind !== 'idle') keys.push(key)
  return keys.sort().join('\n')
}

/**
 * The keys of the jobs under a prefix Nova is working on, live (the
 * Knowledge Graph's dashed rings).
 *
 * @param prefix A key's start.
 * @returns Their keys.
 */
export function useWorkingVisuals(prefix: string): string[] {
  const read = useCallback(() => workingUnder(prefix), [prefix])
  const joined = useSyncExternalStore(subscribe, read)
  return useMemo(() => (joined ? joined.split('\n') : []), [joined])
}

/**
 * Whether a job exists.
 *
 * @param key The job.
 * @returns It does.
 */
export function hasVisual(key: string): boolean {
  return JOBS.has(key)
}
