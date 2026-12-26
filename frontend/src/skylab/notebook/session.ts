/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A notebook's life apart from its view (Skylab stage 5, step 2): its cells,
 * its kernel, its run queue and its saving, kept for as long as the page is
 * open, so a run goes on when the reader closes Skylab or opens another file.
 * Before this they were `NotebookEditor`'s own state, and leaving the
 * notebook unmounted it: the queue stopped, the kernel shut down, and Nova's
 * runs and edits had nowhere to land.
 *
 * - **One session per notebook path**, made the first time the notebook is
 *   opened ({@link notebookSession}) and kept until the page closes or the
 *   notebook goes to the Trash. The editor shows it and changes it through
 *   it; Nova's runs and edits (`useSkylabView`) reach it whether the
 *   notebook is on screen or not.
 * - **The kernel stays until the page closes** (Patrick, 2026-12-10, as in
 *   Jupyter): a model trained while the reader was elsewhere is still there
 *   on return. Closing the page shuts every kernel down (`pagehide`), and
 *   Restart is still the way to clear one.
 * - **Reopening a notebook reads it from disk again**, as it always did,
 *   unless a run is still going or a change is still waiting to save: then
 *   what's in memory is newer, and it shows as it stands, outputs that
 *   streamed meanwhile included.
 * - **A run in flight is registered in `tools/busy`** under
 *   `skylab:<path>`, which Skylab's card on the paper's page reads
 *   (`useSkylabRunning`) to show "Running…".
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useSyncExternalStore } from 'react'
import {
  KernelRequestError,
  SkylabRequestError,
  fetchSkylabPython,
  buildSkylabPython,
  interruptSkylabKernel,
  readSkylabNote,
  restartSkylabKernel,
  runSkylabCell,
  shutdownSkylabKernel,
  startSkylabKernel,
  type CellEvent,
} from '../../api'
import { markBusy } from '../../tools/busy'
import type { SkylabCells } from '../onScreen'
import { isWithin, movedPath } from '../paths'
import { Autosaver } from '../useAutosave'
import { EMPTY_HISTORY, record, redo, undo, type NotebookHistory } from './history'
import {
  appendOutput,
  newCell,
  parseNotebook,
  serializeNotebook,
  type Notebook,
  type NotebookCell,
} from './model'

/** How often to ask whether the notebooks' Python has finished building, in ms. */
export const SETUP_POLL_MS = 1500

/** The busy registry's prefix for a notebook's runs: `skylab:<path>`. */
export const RUN_BUSY_PREFIX = 'skylab:'

/** Where the notebook's kernel stands, for the header's chip. */
export type KernelState =
  | 'checking'
  | 'building'
  | 'setup-failed'
  | 'no-lab'
  | 'starting'
  | 'idle'
  | 'busy'
  | 'failed'

/** What a notebook's view shows of its session. */
export interface SessionState {
  /** The notebook, once read. */
  notebook: Notebook | null
  /** Bumped when the notebook is replaced wholesale, so every cell's editor is rebuilt. */
  epoch: number
  /** The cell in focus. */
  selected: string | null
  kernelState: KernelState
  /** Where the kernel runs: a Jupyter server's `host:port`, null for this
   *  computer, undefined until the first start has asked. */
  kernelServer?: string | null
  /** A message for the reader (a kernel that had to be replaced, a failure). */
  notice: string
  /** The cell running now. */
  running: string | null
  /** The cells waiting to run, in order. */
  queued: string[]
  /** Whether Undo and Redo have anything to take. */
  canTravel: { undo: boolean; redo: boolean }
  /** The cells Autonomous answers changed (rewrote, added or ran) since the
   *  reader last kept or reverted them, for Keep all / Revert all. */
  novaChanged: string[]
  /** An Autonomous answer about this notebook is still going: the review
   *  waits for it to end. */
  novaAnswering: boolean
  /** Revert all put back cells Nova had run: the kernel still holds what
   *  they ran, and Restart is the way to clear it. */
  kernelAhead: boolean
}

/** A change to the notebook's cells that Undo can take back. */
export interface Remember {
  /** The cell typed in, so the keystrokes that follow join this step. */
  typedIn?: string
}

/**
 * The message of anything thrown.
 *
 * @param error What was thrown.
 * @returns Its message.
 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** One notebook's cells, kernel, run queue and saving. */
export class NotebookSession {
  /** The notebook's workspace-relative path (a rename changes it). */
  path: string
  /** Its saving, a moment after each change. */
  readonly saver: Autosaver
  /** The kernel's id, once it has one. */
  kernel: string | null = null
  private state: SessionState = {
    notebook: null,
    epoch: 0,
    selected: null,
    kernelState: 'checking',
    notice: '',
    running: null,
    queued: [],
    canTravel: { undo: false, redo: false },
    novaChanged: [],
    novaAnswering: false,
    kernelAhead: false,
  }
  private listeners = new Set<() => void>()
  private history: NotebookHistory = EMPTY_HISTORY
  private queue: string[] = []
  private draining = false
  private starting: Promise<string | null> | null = null
  /** Nova's runs in flight: each cell's way to show its events. */
  private novaRuns = new Map<string, (event: CellEvent) => void>()
  private releaseBusy: (() => void) | null = null
  private disposed = false
  /** Autonomous answers in flight about this notebook. */
  private answers = 0
  /** What Autonomous answers changed, for Revert all: each cell's state
   *  before an answer first touched it, or null for a cell Nova added. */
  private review = new Map<string, NotebookCell | null>()
  /** Whether any cell under review was run by Nova (the kernel holds it). */
  private reviewRan = false

  /**
   * A notebook's session.
   *
   * @param path Its workspace-relative path.
   */
  constructor(path: string) {
    this.path = path
    this.saver = new Autosaver(path)
  }

  /**
   * Subscribe to changes, for `useSyncExternalStore`.
   *
   * @param listener Called after each change.
   * @returns The unsubscribe.
   */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /**
   * What the view shows now (the same object until it changes).
   *
   * @returns It.
   */
  snapshot = (): SessionState => this.state

  /**
   * Change what the view shows, and tell it.
   *
   * @param change The parts that change.
   */
  private set(change: Partial<SessionState>) {
    this.state = { ...this.state, ...change }
    for (const listener of this.listeners) listener()
  }

  /**
   * The notebook as it stands.
   *
   * @returns It, or null before it's read.
   */
  get notebook(): Notebook | null {
    return this.state.notebook
  }

  /**
   * The notebook's cells as they stand.
   *
   * @returns Them (none before it's read).
   */
  get cells(): NotebookCell[] {
    return this.state.notebook?.cells ?? []
  }

  /**
   * Whether anything is running or waiting to: a run of the reader's or Nova's.
   *
   * @returns True while it is.
   */
  busy(): boolean {
    return this.draining || this.queue.length > 0 || this.novaRuns.size > 0 || this.answers > 0
  }

  /** Hold the busy registry's key while anything runs, and let it go after. */
  private syncBusy() {
    if (this.busy() && !this.disposed) {
      this.releaseBusy ??= markBusy(RUN_BUSY_PREFIX + this.path)
    } else {
      this.releaseBusy?.()
      this.releaseBusy = null
    }
  }

  /**
   * The notebook moved (a rename or a drag): its saves, and its run's key, follow.
   *
   * @param path Where it is now.
   */
  moveTo(path: string) {
    const holding = this.releaseBusy !== null
    this.releaseBusy?.()
    this.releaseBusy = null
    this.path = path
    this.saver.path = path
    if (holding) this.syncBusy()
  }

  /**
   * The notebook opened in a view: read it from disk, unless what's in memory
   * is newer (a run still going, or a change still waiting to save).
   *
   * @param onMissing Called when it's gone from disk.
   * @returns Once read (or kept).
   */
  async open(onMissing: () => void): Promise<void> {
    if (this.state.notebook && (this.busy() || this.saver.dirty())) return
    try {
      const note = await readSkylabNote(this.path)
      if (this.disposed) return
      // A run started, or the reader typed, while it was being read.
      if (this.state.notebook && (this.busy() || this.saver.dirty())) return
      try {
        const parsed = parseNotebook(note.content)
        this.saver.loaded(note.content, note.version)
        this.history = EMPTY_HISTORY
        const keep = parsed.cells.some((cell) => cell.id === this.state.selected)
        this.set({
          notebook: parsed,
          epoch: this.state.notebook ? this.state.epoch + 1 : this.state.epoch,
          selected: keep ? this.state.selected : (parsed.cells[0]?.id ?? null),
          canTravel: { undo: false, redo: false },
        })
      } catch (error) {
        this.saver.failed(messageOf(error))
      }
    } catch (error) {
      if (error instanceof SkylabRequestError && error.status === 404) onMissing()
      this.saver.failed(messageOf(error))
    }
  }

  /**
   * Put a new history in place, and tell the toolbar.
   *
   * @param next The history.
   */
  private setHistory(next: NotebookHistory) {
    this.history = next
    const canTravel = { undo: next.past.length > 0, redo: next.future.length > 0 }
    const now = this.state.canTravel
    if (now.undo !== canTravel.undo || now.redo !== canTravel.redo) this.set({ canTravel })
  }

  /**
   * Change the notebook's cells, and save. It commits at once, so the next
   * change (the next streamed output, Undo straight after) already sees it.
   *
   * @param change Turns the cells into the new cells.
   * @param remember Make it a step Undo can take back: `{}`, or the cell typed
   *   in, so the keystrokes that follow join it. A run's outputs aren't.
   */
  updateCells = (change: (cells: NotebookCell[]) => NotebookCell[], remember?: Remember) => {
    const now = this.state.notebook
    if (!now) return
    const cells = change(now.cells)
    if (cells === now.cells) return
    const next = { ...now, cells }
    this.set({ notebook: next })
    if (remember)
      this.setHistory(
        record(this.history, {
          before: now.cells,
          after: cells,
          typedIn: remember.typedIn,
          at: Date.now(),
        }),
      )
    this.saver.changed(serializeNotebook(next))
  }

  /**
   * Change one cell.
   *
   * @param cellId The cell.
   * @param change Turns it into the new cell.
   * @param remember Make it a step Undo can take back (see {@link updateCells}).
   */
  updateCell = (
    cellId: string,
    change: (cell: NotebookCell) => NotebookCell,
    remember?: Remember,
  ) => {
    this.updateCells(
      (cells) => cells.map((cell) => (cell.id === cellId ? change(cell) : cell)),
      remember,
    )
  }

  /**
   * Undo the notebook's last change, or redo the last one undone.
   *
   * @param direction Which.
   */
  travel = (direction: 'undo' | 'redo') => {
    const now = this.state.notebook
    if (!now) return
    const went = (direction === 'undo' ? undo : redo)(this.history, now.cells)
    if (!went) return
    const next = { ...now, cells: went.cells }
    this.set({ notebook: next, ...(went.select && { selected: went.select }) })
    this.setHistory(went.history)
    this.saver.changed(serializeNotebook(next))
  }

  /**
   * Put a cell in focus.
   *
   * @param cellId The cell, or null for none.
   */
  select = (cellId: string | null) => {
    if (cellId !== this.state.selected) this.set({ selected: cellId })
  }

  /**
   * Show a message, or clear it with "".
   *
   * @param notice The message.
   */
  setNotice = (notice: string) => {
    this.set({ notice })
  }

  /**
   * Make sure the notebook has a running kernel, building the notebooks'
   * Python first if it doesn't exist yet. Two asks at once share one start.
   *
   * @returns The kernel's id, or null when one can't run.
   */
  ensureKernel = (): Promise<string | null> => {
    if (this.kernel) return Promise.resolve(this.kernel)
    this.starting ??= this.startKernel().finally(() => {
      this.starting = null
    })
    return this.starting
  }

  /**
   * Start the kernel (see {@link ensureKernel}).
   *
   * @returns Its id, or null.
   */
  private async startKernel(): Promise<string | null> {
    this.set({ kernelState: 'checking' })
    try {
      let python = await fetchSkylabPython()
      if (!python.lab) {
        this.set({ kernelState: 'no-lab' })
        return null
      }
      if (python.state === 'missing') python = await buildSkylabPython()
      while (python.state === 'building') {
        this.set({ kernelState: 'building' })
        await new Promise((resolve) => window.setTimeout(resolve, SETUP_POLL_MS))
        if (this.disposed) return null
        python = await fetchSkylabPython()
      }
      if (python.state !== 'ready') {
        this.set({ notice: python.detail, kernelState: 'setup-failed' })
        return null
      }
      this.set({ kernelState: 'starting', kernelServer: python.server ?? null })
      const started = await startSkylabKernel(this.path)
      if (this.disposed) {
        shutdownSkylabKernel(started)
        return null
      }
      this.kernel = started
      this.set({ kernelState: this.busy() ? 'busy' : 'idle' })
      return started
    } catch (error) {
      if (error instanceof KernelRequestError && error.missingExtra)
        this.set({ kernelState: 'no-lab' })
      else this.set({ notice: messageOf(error), kernelState: 'failed' })
      return null
    }
  }

  /**
   * Show a run in a cell: its old outputs cleared now, then each of the
   * kernel's events as it comes. The reader's own runs and Nova's show the
   * same way.
   *
   * @param cellId The cell.
   * @returns `apply`, for each event; `clean`, whether no error has shown yet.
   */
  private showRun(cellId: string) {
    let clearOnNext = false
    let clean = true
    this.updateCell(cellId, (prev) => ({ ...prev, outputs: [], executionCount: null }))
    const apply = (event: CellEvent) => {
      if (event.type === 'count') {
        this.updateCell(cellId, (prev) => ({ ...prev, executionCount: event.execution_count }))
      } else if (event.type === 'output') {
        if (event.output.output_type === 'error') clean = false
        const wipe = clearOnNext
        clearOnNext = false
        this.updateCell(cellId, (prev) => ({
          ...prev,
          outputs: appendOutput(wipe ? [] : prev.outputs, event.output),
        }))
      } else if (event.type === 'clear') {
        if (event.wait) clearOnNext = true
        else this.updateCell(cellId, (prev) => ({ ...prev, outputs: [] }))
      } else if (event.type === 'gone') {
        clean = false
      }
    }
    return { apply, clean: () => clean }
  }

  /**
   * Run one cell to completion, its outputs filling in as they stream.
   *
   * @param cellId The cell.
   * @param kernelId Its kernel.
   * @returns Whether it ran without an error (an error stops the queue).
   */
  private async runOne(cellId: string, kernelId: string): Promise<boolean> {
    const cell = this.cells.find((each) => each.id === cellId)
    if (!cell || cell.type !== 'code') return true
    const run = this.showRun(cellId)
    await runSkylabCell(kernelId, cell.source, run.apply)
    return run.clean()
  }

  /**
   * Show one step of a run Nova made in the kernel (stage 5): the kernel runs
   * the cell for the answer, and its events arrive through the answer's
   * stream, whether the notebook is on screen or not.
   *
   * @param cellId The cell.
   * @param event The step: `start`, then the kernel's events.
   */
  novaRun = (cellId: string, event: CellEvent | { type: 'start' }) => {
    if (event.type === 'start') {
      this.novaRuns.set(cellId, this.showRun(cellId).apply)
      this.set({ running: cellId, kernelState: 'busy' })
      this.syncBusy()
      return
    }
    this.novaRuns.get(cellId)?.(event)
    if (event.type === 'done' || event.type === 'gone') {
      this.novaRuns.delete(cellId)
      this.set({
        running: this.state.running === cellId ? null : this.state.running,
        ...(!this.draining && this.kernel && { kernelState: 'idle' as const }),
      })
      this.syncBusy()
    }
  }

  /** Run the queue, one cell at a time, until it is empty or a cell fails. */
  private async drain() {
    if (this.draining) return
    this.draining = true
    this.syncBusy()
    try {
      while (this.queue.length > 0 && !this.disposed) {
        const kernelId = await this.ensureKernel()
        if (!kernelId) break
        const cellId = this.queue.shift()
        if (cellId === undefined) break
        this.set({ queued: [...this.queue], running: cellId, kernelState: 'busy' })
        let ok: boolean
        try {
          ok = await this.runOne(cellId, kernelId)
        } catch (error) {
          // The kernel was gone (the app restarted): start another, run it again once.
          if (error instanceof KernelRequestError && error.status === 404) {
            this.kernel = null
            this.setNotice(
              'The kernel had stopped, so a new one started: variables from before are gone.',
            )
            const fresh = await this.ensureKernel()
            ok = fresh ? await this.runOne(cellId, fresh) : false
          } else {
            this.setNotice(messageOf(error))
            ok = false
          }
        }
        if (!ok) this.queue = []
      }
    } finally {
      this.draining = false
      this.queue = []
      this.set({
        running: null,
        queued: [],
        ...(this.kernel && { kernelState: 'idle' as const }),
      })
      this.syncBusy()
    }
  }

  /**
   * Put cells on the run queue and start it.
   *
   * @param cellIds The cells, in order; Markdown ones are skipped.
   */
  run = (cellIds: string[]) => {
    const code = cellIds.filter((cellId) =>
      this.cells.some((cell) => cell.id === cellId && cell.type === 'code'),
    )
    this.queue.push(...code)
    this.set({ queued: [...this.queue] })
    this.syncBusy()
    void this.drain()
  }

  /** Stop the running cell and empty the queue; the kernel keeps its variables. */
  interrupt = () => {
    this.queue = []
    this.set({ queued: [] })
    if (this.kernel) void interruptSkylabKernel(this.kernel).catch(() => {})
  }

  /**
   * Restart the kernel: every variable goes, the cells and outputs stay.
   *
   * @returns Once it's restarted (or a new one asked for).
   */
  restart = async () => {
    this.queue = []
    this.set({ queued: [] })
    if (!this.kernel) {
      void this.ensureKernel()
      return
    }
    this.set({ kernelState: 'starting' })
    try {
      await restartSkylabKernel(this.kernel)
      this.set({ notice: '', kernelState: 'idle', kernelAhead: false })
    } catch {
      this.kernel = null
      void this.ensureKernel()
    }
  }

  /**
   * In a conflict: throw this version away and load the one on disk.
   *
   * @returns Once loaded.
   */
  loadTheirs = async () => {
    const content = await this.saver.reload()
    if (content === null) return
    try {
      const parsed = parseNotebook(content)
      this.history = EMPTY_HISTORY
      this.set({
        notebook: parsed,
        epoch: this.state.epoch + 1,
        canTravel: { undo: false, redo: false },
      })
    } catch (error) {
      this.saver.failed(messageOf(error))
    }
  }

  /**
   * Change the cells as Nova's answers do (an accepted proposal, an edit
   * made in Autonomous): a step Undo can take back, with the cell it lands
   * on put in focus.
   *
   * @param change Turns the cells into the new cells.
   * @param select The cell to focus, or null to leave the focus.
   */
  private commit(change: (cells: NotebookCell[]) => NotebookCell[], select: string | null) {
    this.updateCells(change, {})
    if (select) this.select(select)
  }

  /**
   * Whether an id is free for a new cell (Nova's, made by the server): a
   * clash would make two cells answer to it.
   *
   * @param id The id.
   * @returns True when no cell has it.
   */
  private freeId(id: string): boolean {
    return !this.cells.some((cell) => cell.id === id)
  }

  /** The cells as Nova's answers change them (`onScreen`'s `SkylabCells`). */
  readonly novaCells: SkylabCells = {
    source: (cellId) => this.cells.find((cell) => cell.id === cellId)?.source,
    number: (cellId) => this.cells.findIndex((cell) => cell.id === cellId) + 1,
    idAt: (number) => this.cells[number - 1]?.id,
    replace: (cellId, source) =>
      this.commit(
        (all) => all.map((cell) => (cell.id === cellId ? { ...cell, source } : cell)),
        cellId,
      ),
    insertAfter: (cellId, source, type = 'code', id) => {
      const made = { ...newCell(type), source, ...(id && this.freeId(id) && { id }) }
      this.commit((all) => {
        const at = cellId === null ? -1 : all.findIndex((cell) => cell.id === cellId)
        return at < 0 ? [...all, made] : [...all.slice(0, at + 1), made, ...all.slice(at + 1)]
      }, made.id)
      return made.id
    },
    insertFirst: (source, type = 'code', id) => {
      const made = { ...newCell(type), source, ...(id && this.freeId(id) && { id }) }
      this.commit((all) => [made, ...all], made.id)
      return made.id
    },
    remove: (cellId) => this.commit((all) => all.filter((cell) => cell.id !== cellId), null),
    novaRun: (cellId, event) => this.novaRun(cellId, event),
  }

  /**
   * An Autonomous answer about this notebook starts (Skylab stage 5): the
   * notebook reads as running for all of it, and its changes join the review.
   *
   * @returns Its end: call once when the answer ends.
   */
  beginNovaAnswer = (): (() => void) => {
    this.answers++
    this.set({ novaAnswering: true, kernelAhead: false })
    this.syncBusy()
    let ended = false
    return () => {
      if (ended) return
      ended = true
      this.answers--
      if (this.answers === 0) this.set({ novaAnswering: false })
      this.syncBusy()
    }
  }

  /**
   * Remember a cell as it was before an Autonomous answer first touched it.
   *
   * @param cellId The cell.
   * @param added Nova added it (Revert all removes it).
   */
  private touched(cellId: string, added = false) {
    if (this.review.has(cellId)) return
    const cell = this.cells.find((each) => each.id === cellId)
    if (!added && !cell) return
    this.review.set(cellId, added ? null : (cell as NotebookCell))
    this.set({ novaChanged: [...this.review.keys()] })
  }

  /**
   * The cells as an Autonomous answer changes and runs them: Nova's own
   * cells ({@link novaCells}), each change remembered for the review.
   * Proposals accepted in Accept edits go through `novaCells` and aren't
   * reviewed again: accepting them was the review.
   */
  readonly autonomousCells: SkylabCells = {
    ...this.novaCells,
    replace: (cellId, source) => {
      this.touched(cellId)
      this.novaCells.replace(cellId, source)
    },
    insertAfter: (cellId, source, type, id) => {
      const made = this.novaCells.insertAfter(cellId, source, type, id)
      this.touched(made, true)
      return made
    },
    insertFirst: (source, type, id) => {
      const made = this.novaCells.insertFirst(source, type, id)
      this.touched(made, true)
      return made
    },
    novaRun: (cellId, event) => {
      if (event.type === 'start') {
        this.touched(cellId)
        this.reviewRan = true
      }
      this.novaRun(cellId, event)
    },
  }

  /** Keep all: Nova's changes stay as they are, and the review ends. */
  keepAll = () => {
    this.review.clear()
    this.reviewRan = false
    this.set({ novaChanged: [] })
  }

  /**
   * Revert all: every cell an Autonomous answer changed goes back to how it
   * was, code and outputs, and the cells it added go. One step Undo can take
   * back. The kernel can't be put back, so when Nova had run cells the
   * notebook says the kernel still holds what they ran.
   */
  revertAll = () => {
    const review = this.review
    if (review.size === 0) return
    this.updateCells(
      (all) =>
        all
          .filter((cell) => !(review.has(cell.id) && review.get(cell.id) === null))
          .map((cell) => review.get(cell.id) ?? cell),
      {},
    )
    const ran = this.reviewRan
    this.review = new Map()
    this.reviewRan = false
    this.set({ novaChanged: [], kernelAhead: ran })
  }

  /** Put away the "kernel still holds" line (Restart, or the reader's ✕). */
  dismissKernelAhead = () => {
    if (this.state.kernelAhead) this.set({ kernelAhead: false })
  }

  /**
   * End the session (the notebook went to the Trash, or the page closes): no
   * save goes out, the queue empties, and the kernel shuts down.
   */
  dispose() {
    this.disposed = true
    this.saver.discard()
    this.queue = []
    this.novaRuns.clear()
    this.syncBusy()
    if (this.kernel) shutdownSkylabKernel(this.kernel)
    this.kernel = null
  }
}

/** Every notebook opened since the page loaded, by path. */
const SESSIONS = new Map<string, NotebookSession>()
let hooked = false

/** Closing the page shuts every kernel down (`keepalive`, in `shutdownSkylabKernel`). */
function onPageHide() {
  for (const session of SESSIONS.values()) if (session.kernel) shutdownSkylabKernel(session.kernel)
}

/**
 * A notebook's session, made the first time it's asked for.
 *
 * @param path The notebook's workspace-relative path.
 * @returns Its session.
 */
export function notebookSession(path: string): NotebookSession {
  let session = SESSIONS.get(path)
  if (!session) {
    session = new NotebookSession(path)
    SESSIONS.set(path, session)
    if (!hooked) {
      hooked = true
      window.addEventListener('pagehide', onPageHide)
    }
  }
  return session
}

/**
 * A notebook's session if it has one (it was opened since the page loaded).
 *
 * @param path The notebook's workspace-relative path.
 * @returns Its session, or undefined.
 */
export function existingSession(path: string): NotebookSession | undefined {
  return SESSIONS.get(path)
}

/**
 * Send the saves still waiting in every notebook at or under a path (before
 * a rename or a move changes it).
 *
 * @param path A notebook's or a folder's path.
 * @returns Once they're sent.
 */
export async function flushNotebookSessions(path: string): Promise<void> {
  await Promise.all(
    [...SESSIONS.values()]
      .filter((session) => isWithin(session.path, path))
      .map((session) => session.saver.flush()),
  )
}

/**
 * Notebooks at or under a path moved: their sessions follow.
 *
 * @param from The renamed or moved entry's old path.
 * @param to Its new path.
 */
export function moveNotebookSessions(from: string, to: string): void {
  if (from === to) return
  const moving = [...SESSIONS.values()].filter((session) => isWithin(session.path, from))
  for (const session of moving) SESSIONS.delete(session.path)
  for (const session of moving) {
    session.moveTo(movedPath(session.path, from, to))
    SESSIONS.set(session.path, session)
  }
}

/**
 * End the sessions of every notebook at or under a path (it's going to the Trash).
 *
 * @param path A notebook's or a folder's path.
 */
export function closeNotebookSessions(path: string): void {
  for (const session of [...SESSIONS.values()]) {
    if (!isWithin(session.path, path)) continue
    session.dispose()
    SESSIONS.delete(session.path)
  }
}

/**
 * A notebook's session and what it shows, re-rendering as that changes.
 *
 * @param path The notebook's workspace-relative path.
 * @returns The session and its state.
 */
export function useNotebookSession(path: string): [NotebookSession, SessionState] {
  const session = notebookSession(path)
  const state = useSyncExternalStore(session.subscribe, session.snapshot)
  return [session, state]
}

/** For tests: end every session, as a fresh page would start. */
export function forgetNotebookSessions(): void {
  for (const session of SESSIONS.values()) session.dispose()
  SESSIONS.clear()
}
