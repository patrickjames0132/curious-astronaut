/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The tutor's visuals as work that outlives the screen (v10.1.0). Each
 * visual is a job, by key, kept at module level like a lesson being written
 * (`knowledge/useLessons`): its versions, which one is on screen, what Nova
 * is doing now, and why the last try failed. A view (`TutorWidget`) shows a
 * job and sends it the reader's requests; leaving it never stops the work,
 * so several visuals can be drawn at once and revisited while they run.
 *
 * The sandbox's verdict comes from `VisualChecker`, mounted once for the
 * whole app: it runs every attempt being checked in a hidden frame of its
 * own and reports here, so an attempt is checked whether or not anything
 * shows it. A refused attempt goes back to the tutor for one repair (told
 * the request it was for); one that passes becomes a version and is kept
 * (`keepWidget` on the server, and the job's own `onKept`, the Knowledge
 * Graph's node). A version that breaks later, mid-play on screen, is
 * repaired in place.
 *
 * While Nova works on a job it holds its key in `tools/busy.ts`, so a key
 * under `knowledge:<thread id>:` spins the paper's Knowledge Graph card.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { VisualDeclinedError, keepWidget, writeWidget } from '../api/knowledge'
import { markBusy } from '../tools/busy'

/** How many repairs an attempt gets before it is given up on. */
export const REPAIRS = 1

/** One version the sandbox passed: its code, and what made it. */
export type Version = {
  source: string
  /** The reader's request that made it, or null for a draft. */
  request: string | null
  /** What it is, on Nova's bar. */
  label: string
}

/** What a piece of work is for: the version it will make. */
type Plan = {
  request: string | null
  label: string
  /** It repairs the version on screen, which it replaces, rather than adding one. */
  replaces: boolean
}

/** What is happening now. */
export type Work =
  | { kind: 'idle' }
  | { kind: 'writing' }
  | { kind: 'refining'; request: string }
  | { kind: 'repairing'; problems: string[] }
  | { kind: 'checking'; source: string; repairs: number }

/** Why the last piece of work failed, and the attempt that failed. */
export type Notice = {
  problems: string[]
  source?: string
  request: string | null
  /** Nova judged it not worth drawing (v10.4.0): `problems` holds why, and
   *  asking again would only be judged the same. */
  declined?: boolean
}

/** A job as a view sees it. */
export type VisualState = {
  versions: Version[]
  /** The version on screen. */
  at: number
  work: Work
  notice: Notice | null
  /** When the current wait began, for its count of seconds. */
  since: number
  /**
   * What the reader asked for that Nova is working on (v10.1.0), so the
   * button that asked can stop it: a new draft or a change; null when
   * Nova is idle or mending a version that broke on its own.
   */
  asked: 'draft' | 'change' | null
}

/** What a job is of, and who else keeps what it makes. */
export type VisualSpec = {
  concept: string
  /** The lesson that grounds it, as it was when the job began. */
  lesson?: string
  /** A version was kept: the Knowledge Graph saves it on the node. */
  onKept?: (source: string) => void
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
  job.state.asked = !busy || job.plan.replaces ? null : job.plan.request ? 'change' : 'draft'
  if (busy && !job.release) job.release = markBusy(key)
  if (!busy && job.release) {
    job.release()
    job.release = undefined
  }
  changed()
}

/**
 * Give up on a job's work in hand, with what went wrong.
 *
 * @param key The job.
 * @param problems What went wrong.
 * @param source The attempt that failed, if one came back.
 * @param declined Nova judged it not worth drawing, rather than failing.
 */
function fail(key: string, problems: string[], source?: string, declined?: boolean) {
  const job = JOBS.get(key)
  if (!job) return
  const notice: Notice = { problems, source, request: job.plan.request }
  if (declined) notice.declined = true
  update(key, { work: { kind: 'idle' }, notice })
}

/**
 * Start a piece of work: ask the tutor, then hand what comes back to the
 * checker. Starting one stops any already out.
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
  ask: (spec: VisualSpec, signal: AbortSignal) => Promise<string>,
) {
  const job = JOBS.get(key)
  if (!job) return
  job.aborter?.abort()
  const controller = new AbortController()
  job.aborter = controller
  job.plan = plan
  update(key, { work: waiting, notice: null })
  ask(job.spec, controller.signal)
    .then((source) => {
      if (!controller.signal.aborted)
        update(key, { work: { kind: 'checking', source, repairs: 0 } })
    })
    .catch((error: Error) => {
      if (!controller.signal.aborted)
        fail(key, [error.message], undefined, error instanceof VisualDeclinedError)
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
    ({ concept, lesson }, signal) =>
      writeWidget({ concept, lesson, fresh: fresh || undefined }, signal),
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
  const { concept, lesson } = job.spec
  writeWidget(
    { concept, lesson, previous: source, problems, request: job.plan.request ?? undefined },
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
  void keepWidget({ concept: job.spec.concept, lesson: job.spec.lesson, source })
  job.spec.onKept?.(source)
}

/**
 * Open a job: start it if it is new, from a kept visual (no call to Nova)
 * or with a first draft. A job already there carries on as it is.
 *
 * @param key The job, e.g. `knowledge:<thread id>:visual:<node id>`.
 * @param spec What it is of.
 * @param initial A visual kept from before.
 */
export function openVisual(key: string, spec: VisualSpec, initial?: string): void {
  if (JOBS.has(key)) return
  JOBS.set(key, {
    spec,
    state: {
      versions: initial ? [{ source: initial, request: null, label: 'Kept' }] : [],
      at: 0,
      work: { kind: 'idle' },
      notice: null,
      since: Date.now(),
      asked: null,
    },
    plan: { request: null, label: 'First draft', replaces: false },
    aborter: null,
  })
  if (initial) changed()
  else draft(key, false)
}

/**
 * Ask for a change to the version on screen. The tutor gets it, the
 * request, and the requests behind the versions up to it.
 *
 * @param key The job.
 * @param request What the reader wants changed.
 */
export function refineVisual(key: string, request: string): void {
  const job = JOBS.get(key)
  const current = job?.state.versions[job.state.at]
  if (!job || !current) return
  const earlier = job.state.versions
    .slice(0, job.state.at + 1)
    .flatMap((version) => (version.request ? [version.request] : []))
  start(
    key,
    { request, label: request, replaces: false },
    { kind: 'refining', request },
    (spec, signal) =>
      writeWidget(
        { concept: spec.concept, lesson: spec.lesson, current: current.source, request, earlier },
        signal,
      ),
  )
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
 * Try the last failed piece of work again: the change, or a fresh draft.
 *
 * @param key The job.
 */
export function retryVisual(key: string): void {
  const request = JOBS.get(key)?.state.notice?.request
  if (request) refineVisual(key, request)
  else draft(key, true)
}

/**
 * Show another version, and keep it.
 *
 * @param key The job.
 * @param index The version.
 */
export function showVersion(key: string, index: number): void {
  const job = JOBS.get(key)
  const version = job?.state.versions[index]
  if (!job || !version) return
  update(key, { at: index, notice: null })
  keep(job, version.source)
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
  if (job.plan.replaces && versions[at]) {
    update(key, {
      versions: versions.map((version, index) => (index === at ? { ...version, source } : version)),
      work: { kind: 'idle' },
    })
  } else {
    // A change made from an earlier version drops the ones after it.
    const made = { source, request: job.plan.request, label: job.plan.label }
    update(key, {
      versions: [...versions.slice(0, at + 1), made],
      at: versions.length ? at + 1 : 0,
      work: { kind: 'idle' },
    })
  }
  keep(job, source)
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
 * a Regenerate or a change. The request is dropped, an attempt being
 * checked with it, and the version on screen stays as it was, with no
 * notice, since nothing failed.
 *
 * @param key The job.
 */
export function stopVisual(key: string): void {
  const job = JOBS.get(key)
  if (!job || job.state.work.kind === 'idle') return
  job.aborter?.abort()
  job.aborter = null
  update(key, { work: { kind: 'idle' }, notice: null })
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
