/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A notebook (v9.19.0, Skylab stage 2): code and Markdown cells, run by a
 * kernel of its own, saved as `.ipynb` beside the reader's notes.
 *
 * **Its kernel.** Opening a notebook starts a kernel for it (one per open
 * notebook), in the notebook's folder; closing it stops the kernel, and so
 * does closing the page (`keepalive`). Before the first kernel ever, the
 * notebooks' own Python has to exist: if it doesn't, opening a notebook
 * builds it, saying so (a minute the first time, seconds after), since the
 * reader opening a notebook is the intent. An install without the `lab`
 * extra says what to install instead.
 *
 * **Running.** Cells run one at a time through a queue: Shift+Enter (run and
 * move on, adding a cell at the end), Cmd/Ctrl+Enter (run in place), ▶ on a
 * cell, or Run all. A cell's outputs clear when it starts and fill in as they
 * stream. **An error stops the queue**, and Interrupt empties it, as in
 * Jupyter. A kernel found gone (the app restarted) is replaced once, and the
 * notebook says its variables went with it.
 *
 * **Undo and Redo** (↶ ↷, Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z or Ctrl+Y) are the
 * whole notebook's, {@link ./history}: every change but a run's outputs goes
 * through `updateCells` with `remember`, and the history starts afresh when
 * the notebook is (re)loaded from disk.
 *
 * **Saving** is the note editor's: {@link useAutosave}, never over an edit
 * made elsewhere; outputs are saved too, so a notebook reopens as it was left.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { PaperRefContext } from '../../teacher/transcript/paperRefContext'
import { usePaperPlaces } from '../openPaperRef'
import {
  Fragment,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from 'react'
import {
  KernelRequestError,
  SkylabRequestError,
  buildSkylabPython,
  fetchSkylabPython,
  interruptSkylabKernel,
  readSkylabNote,
  restartSkylabKernel,
  runSkylabCell,
  shutdownSkylabKernel,
  startSkylabKernel,
  completeSkylabCode,
  fetchSkylabApps,
  inspectSkylabCode,
  openSkylabFileIn,
  lintSkylabNotebook,
  revealSkylabFile,
  whereSkylabFile,
  type CellEvent,
  type LintDiagnostic,
  type SkylabApps,
} from '../../api'
import type { NoteEditorHandle } from '../NoteEditor'
import { STATUS_TEXT, useAutosave } from '../useAutosave'
import { showFile } from '../onScreen'
import { CELL_REVEAL_EVENT, takeCellReveal } from '../revealCell'
import { SHOW_GLOW_MS } from './CodeActions'
import ProposalView from '../ProposalView'
import { anchorOf, pendingIn, settleAll, useProposals } from '../proposals'
import { askSkylab } from '../useSkylabView'
import { keepChatInView } from '../../assistant/keepChatInView'
import { useAppDispatch, useAppSelector } from '../../store'
import BroomGlyph from './BroomGlyph'
import { CodeGlyph, MarkdownGlyph, OpenGlyph, RedoGlyph, RestartGlyph, UndoGlyph } from './icons'
import Cell from './Cell'
import { useRunSettings } from '../runSettings'
import { useStatusUnderActions } from './statusUnderActions'
import { EMPTY_HISTORY, historyKey, record, redo, undo, type NotebookHistory } from './history'
import {
  appendOutput,
  newCell,
  parseNotebook,
  serializeNotebook,
  type CellType,
  type Notebook,
  type NotebookCell,
} from './model'
import './notebook.css'

/** How long after the last change the notebook is linted, in ms. */
export const LINT_DELAY_MS = 500

/** How often to ask whether the notebooks' Python has finished building, in ms. */
export const SETUP_POLL_MS = 1500

/** No problems: one shared empty list, so a clean cell's underlines don't redraw. */
const NO_PROBLEMS: LintDiagnostic[] = []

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

/** The chip's words for each kernel state. */
const KERNEL_TEXT: Record<KernelState, string> = {
  checking: 'Checking Python…',
  building: 'Setting up Python…',
  'setup-failed': 'Python setup failed',
  'no-lab': 'Code can’t run here',
  starting: 'Starting…',
  idle: 'Ready',
  busy: 'Running…',
  failed: 'Kernel stopped',
}

/** Props for {@link NotebookEditor}. */
interface NotebookEditorProps {
  /** The notebook's workspace-relative path. */
  path: string
  /** The notebook is gone from disk. */
  onMissing: () => void
  /** Filled with {@link NoteEditorHandle}, as the note editor's is. */
  controls?: Ref<NoteEditorHandle>
}

/**
 * Edit and run one notebook.
 *
 * @param props Component props (see {@link NotebookEditorProps}).
 * @returns The notebook.
 */
export default function NotebookEditor({ path, onMissing, controls }: NotebookEditorProps) {
  const autosave = useAutosave(path)
  const { state, message, loaded, failed, changed, flush, discard, keepMine, reload } = autosave
  const [notebook, setNotebook] = useState<Notebook | null>(null)
  // Bumped when the notebook is replaced wholesale, so every cell's editor is rebuilt.
  const [epoch, setEpoch] = useState(0)
  // A cell whose text changes from outside (Nova's accepted change, Undo)
  // takes the change into its editor in place (`Cell`); bumping `epoch` for
  // it rebuilt every cell, which emptied the page for a moment and threw the
  // scroll back to the top (Patrick, accepting an inserted cell).
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<Set<string>>(() => new Set())
  const [kernelState, setKernelState] = useState<KernelState>('checking')
  // Nova's run mode, shown in the header (stage 5): grey for accepting
  // edits, amber while Nova may run the notebook itself.
  const autonomous = useRunSettings().mode === 'autonomous'
  const [notice, setNotice] = useState('')
  const [running, setRunning] = useState<string | null>(null)
  const [queued, setQueued] = useState<string[]>([])
  // ruff's problems, by cell id (v9.20.0); and the "Open in…" menu.
  const [problems, setProblems] = useState<Map<string, LintDiagnostic[]>>(() => new Map())
  const [openMenu, setOpenMenu] = useState(false)
  // What "Open in…" can offer: asked of the server each time the menu opens,
  // so an IDE installed (or added in Settings) meanwhile shows up.
  const [apps, setApps] = useState<SkylabApps | null>(null)
  const lintable = useRef(true)

  const dispatch = useAppDispatch()
  const provider = useAppSelector((state) => state.workspace.provider)
  const kernel = useRef<string | null>(null)
  const latest = useRef<Notebook | null>(null)
  latest.current = notebook
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const queue = useRef<string[]>([])
  const draining = useRef(false)
  const closed = useRef(false)
  const skipSave = useRef(true)
  const missingRef = useRef(onMissing)
  missingRef.current = onMissing
  const root = useRef<HTMLDivElement>(null)
  // "Saved" under the bar's buttons' right end when the bar wraps (v9.41.0).
  const actionsRef = useRef<HTMLSpanElement>(null)
  const statusRef = useRef<HTMLSpanElement>(null)
  useStatusUnderActions(actionsRef, statusRef)
  // Undo and Redo, the whole notebook's; the toolbar's buttons follow `canTravel`.
  const history = useRef<NotebookHistory>(EMPTY_HISTORY)
  const [canTravel, setCanTravel] = useState({ undo: false, redo: false })
  const setHistory = useCallback((next: NotebookHistory) => {
    history.current = next
    setCanTravel({ undo: next.past.length > 0, redo: next.future.length > 0 })
  }, [])

  useImperativeHandle(controls, () => ({ flush, discard }), [flush, discard])

  // Every change to the notebook saves (the load and a reload aside).
  useEffect(() => {
    if (!notebook) return
    if (skipSave.current) {
      skipSave.current = false
      return
    }
    changed(serializeNotebook(notebook))
  }, [notebook, changed])

  /**
   * Change the notebook's cells. It commits at once, not through a state
   * updater, so the next change (the next streamed output, Undo straight
   * after) already sees it.
   *
   * @param change Turns the cells into the new cells.
   * @param remember Make it a step Undo can take back: `{}`, or the cell typed
   *   in, so the keystrokes that follow join it. A run's outputs aren't.
   * @param remember.typedIn The cell typed in.
   */
  const updateCells = useCallback(
    (change: (cells: NotebookCell[]) => NotebookCell[], remember?: { typedIn?: string }) => {
      const now = latest.current
      if (!now) return
      const cells = change(now.cells)
      if (cells === now.cells) return
      const next = { ...now, cells }
      latest.current = next
      setNotebook(next)
      if (remember)
        setHistory(
          record(history.current, {
            before: now.cells,
            after: cells,
            typedIn: remember.typedIn,
            at: Date.now(),
          }),
        )
    },
    [setHistory],
  )

  /**
   * Change one cell.
   *
   * @param cellId The cell.
   * @param change Turns it into the new cell.
   * @param remember Make it a step Undo can take back (see {@link updateCells}).
   * @param remember.typedIn The cell typed in.
   */
  const updateCell = useCallback(
    (
      cellId: string,
      change: (cell: NotebookCell) => NotebookCell,
      remember?: { typedIn?: string },
    ) =>
      updateCells(
        (cells) => cells.map((cell) => (cell.id === cellId ? change(cell) : cell)),
        remember,
      ),
    [updateCells],
  )

  /**
   * Undo the notebook's last change, or redo the last one undone.
   *
   * @param direction Which.
   */
  const travel = useCallback(
    (direction: 'undo' | 'redo') => {
      const now = latest.current
      if (!now) return
      const went = (direction === 'undo' ? undo : redo)(history.current, now.cells)
      if (!went) return
      const next = { ...now, cells: went.cells }
      latest.current = next
      setNotebook(next)
      setHistory(went.history)
      if (went.select) {
        setSelected(went.select)
        selectedRef.current = went.select
      }
    },
    [setHistory],
  )

  // Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z (Ctrl+Y) outside a cell's editor: on the
  // notebook, or on nothing (the focus lost with a deleted cell). A cell's
  // editor handles its own (`Cell`), and any other field keeps its own.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return
      const which = historyKey(event)
      // Only while the notebook is on screen (Skylab can stay mounted behind the graph).
      const notebookRoot = root.current
      if (!which || !notebookRoot) return
      if (typeof notebookRoot.checkVisibility === 'function' && !notebookRoot.checkVisibility())
        return
      const target = event.target instanceof HTMLElement ? event.target : null
      if (target && target !== document.body) {
        if (!root.current?.contains(target)) return
        if (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
          return
      }
      event.preventDefault()
      travel(which)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [travel])

  // On screen for Nova (v9.21.0): the notebook as it stands, the cell in
  // focus, and the edits its accepted proposals (and their Undo) make. They
  // commit at once, not through a state updater, so the next read (a cell's
  // number, another edit of the same answer) already sees them.
  const loaded_ = notebook !== null
  useEffect(() => {
    if (!loaded_) return
    const cellsNow = () => latest.current?.cells ?? []
    // Each is a step Undo can take back, as well as the proposal's own Undo.
    const commit = (change: (cells: NotebookCell[]) => NotebookCell[], select: string | null) => {
      updateCells(change, {})
      if (select) setSelected(select)
    }
    return showFile({
      path,
      content: () => (latest.current ? serializeNotebook(latest.current) : ''),
      focus: () => {
        const index = cellsNow().findIndex((cell) => cell.id === selectedRef.current)
        return index < 0 ? null : { id: cellsNow()[index].id, index }
      },
      cells: {
        source: (cellId) => cellsNow().find((cell) => cell.id === cellId)?.source,
        number: (cellId) => cellsNow().findIndex((cell) => cell.id === cellId) + 1,
        idAt: (number) => cellsNow()[number - 1]?.id,
        replace: (cellId, source) =>
          commit(
            (all) => all.map((cell) => (cell.id === cellId ? { ...cell, source } : cell)),
            cellId,
          ),
        insertAfter: (cellId, source, type = 'code') => {
          const made = { ...newCell(type), source }
          commit((all) => {
            const at = cellId === null ? -1 : all.findIndex((cell) => cell.id === cellId)
            return at < 0 ? [...all, made] : [...all.slice(0, at + 1), made, ...all.slice(at + 1)]
          }, made.id)
          return made.id
        },
        remove: (cellId) => commit((all) => all.filter((cell) => cell.id !== cellId), null),
        novaRun: (cellId, event) => novaRun.current(cellId, event),
      },
      kernel: () => kernel.current,
    })
  }, [loaded_, path, updateCells])

  // A cell asked for from the chat (a "Ran cell 7" step in Nova's answer):
  // selected, scrolled to and lit a moment, once the notebook has loaded,
  // or at once when it's already the one open.
  useEffect(() => {
    if (!loaded_) return
    const reveal = () => {
      const number = takeCellReveal(path)
      if (number === null) return
      const cellId = latest.current?.cells[number - 1]?.id
      if (!cellId) return
      setSelected(cellId)
      requestAnimationFrame(() => {
        const element = root.current?.querySelector<HTMLElement>(`[data-cell-id="${cellId}"]`)
        if (!element) return
        element.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
        element.classList.remove('nb-cell-shown')
        void element.offsetWidth // restart the glow if it's already running
        element.classList.add('nb-cell-shown')
        window.setTimeout(() => element.classList.remove('nb-cell-shown'), SHOW_GLOW_MS)
      })
    }
    reveal()
    window.addEventListener(CELL_REVEAL_EVENT, reveal)
    return () => window.removeEventListener(CELL_REVEAL_EVENT, reveal)
  }, [loaded_, path])

  // Load the notebook.
  useEffect(() => {
    let cancelled = false
    void readSkylabNote(path)
      .then((note) => {
        if (cancelled) return
        try {
          const parsed = parseNotebook(note.content)
          loaded(note.content, note.version)
          skipSave.current = true
          setNotebook(parsed)
          setHistory(EMPTY_HISTORY)
          setSelected(parsed.cells[0]?.id ?? null)
        } catch (error) {
          failed(error instanceof Error ? error.message : String(error))
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return
        if (error instanceof SkylabRequestError && error.status === 404) missingRef.current()
        failed(error instanceof Error ? error.message : String(error))
      })
    return () => {
      cancelled = true
    }
  }, [path, loaded, failed, setHistory])

  /**
   * Make sure the notebook has a running kernel, building the notebooks'
   * Python first if it doesn't exist yet.
   *
   * @returns The kernel's id, or null when one can't run.
   */
  const ensureKernel = useCallback(async (): Promise<string | null> => {
    if (kernel.current) return kernel.current
    setKernelState('checking')
    try {
      let python = await fetchSkylabPython()
      if (!python.lab) {
        setKernelState('no-lab')
        return null
      }
      if (python.state === 'missing') python = await buildSkylabPython()
      while (python.state === 'building') {
        setKernelState('building')
        await new Promise((resolve) => window.setTimeout(resolve, SETUP_POLL_MS))
        if (closed.current) return null
        python = await fetchSkylabPython()
      }
      if (python.state !== 'ready') {
        setNotice(python.detail)
        setKernelState('setup-failed')
        return null
      }
      setKernelState('starting')
      const started = await startSkylabKernel(path)
      if (closed.current) {
        shutdownSkylabKernel(started)
        return null
      }
      kernel.current = started
      setKernelState('idle')
      return started
    } catch (error) {
      if (error instanceof KernelRequestError && error.missingExtra) setKernelState('no-lab')
      else {
        setNotice(error instanceof Error ? error.message : String(error))
        setKernelState('failed')
      }
      return null
    }
  }, [path])

  // A kernel for as long as the notebook is open; closing the page stops it too.
  useEffect(() => {
    closed.current = false
    void ensureKernel()
    const onLeave = () => {
      if (kernel.current) shutdownSkylabKernel(kernel.current)
    }
    window.addEventListener('pagehide', onLeave)
    return () => {
      closed.current = true
      window.removeEventListener('pagehide', onLeave)
      onLeave()
      kernel.current = null
    }
  }, [ensureKernel])

  /**
   * Show a run in a cell: its old outputs cleared now, then each of the
   * kernel's events as it comes. The reader's own runs and Nova's (stage 5)
   * show the same way.
   *
   * @param cellId The cell.
   * @returns `apply`, for each event; `clean`, whether no error has shown yet.
   */
  const showRun = (cellId: string) => {
    let clearOnNext = false
    let clean = true
    updateCell(cellId, (prev) => ({ ...prev, outputs: [], executionCount: null }))
    const apply = (event: CellEvent) => {
      if (event.type === 'count') {
        updateCell(cellId, (prev) => ({ ...prev, executionCount: event.execution_count }))
      } else if (event.type === 'output') {
        if (event.output.output_type === 'error') clean = false
        const wipe = clearOnNext
        clearOnNext = false
        updateCell(cellId, (prev) => ({
          ...prev,
          outputs: appendOutput(wipe ? [] : prev.outputs, event.output),
        }))
      } else if (event.type === 'clear') {
        if (event.wait) clearOnNext = true
        else updateCell(cellId, (prev) => ({ ...prev, outputs: [] }))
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
  const runOne = async (cellId: string, kernelId: string): Promise<boolean> => {
    const cell = latest.current?.cells.find((each) => each.id === cellId)
    if (!cell || cell.type !== 'code') return true
    const run = showRun(cellId)
    await runSkylabCell(kernelId, cell.source, run.apply)
    return run.clean()
  }

  // Nova's runs (Skylab stage 5's spike): the kernel runs the cell for the
  // answer, and its events arrive through the answer's stream instead of
  // a stream of the editor's own. Through a ref, so the registration in
  // `showFile` (made once per notebook) always reaches this render's state.
  const novaRuns = useRef(new Map<string, (event: CellEvent) => void>())
  const novaRun = useRef<(cellId: string, event: CellEvent | { type: 'start' }) => void>(() => {})
  novaRun.current = (cellId, event) => {
    if (event.type === 'start') {
      novaRuns.current.set(cellId, showRun(cellId).apply)
      setRunning(cellId)
      setKernelState('busy')
      return
    }
    novaRuns.current.get(cellId)?.(event)
    if (event.type === 'done' || event.type === 'gone') {
      novaRuns.current.delete(cellId)
      setRunning((now) => (now === cellId ? null : now))
      if (!draining.current && kernel.current) setKernelState('idle')
    }
  }

  /** Run the queue, one cell at a time, until it is empty or a cell fails. */
  const drain = async () => {
    if (draining.current) return
    draining.current = true
    try {
      while (queue.current.length > 0 && !closed.current) {
        const kernelId = await ensureKernel()
        if (!kernelId) break
        const cellId = queue.current.shift()
        if (cellId === undefined) break
        setQueued([...queue.current])
        setRunning(cellId)
        setKernelState('busy')
        let ok: boolean
        try {
          ok = await runOne(cellId, kernelId)
        } catch (error) {
          // The kernel was gone (the app restarted): start another, run it again once.
          if (error instanceof KernelRequestError && error.status === 404) {
            kernel.current = null
            setNotice(
              'The kernel had stopped, so a new one started: variables from before are gone.',
            )
            const fresh = await ensureKernel()
            ok = fresh ? await runOne(cellId, fresh) : false
          } else {
            setNotice(error instanceof Error ? error.message : String(error))
            ok = false
          }
        }
        if (!ok) queue.current = []
      }
    } finally {
      draining.current = false
      setRunning(null)
      setQueued([])
      if (kernel.current) setKernelState('idle')
    }
  }

  /**
   * Put cells on the run queue and start it.
   *
   * @param cellIds The cells, in order.
   */
  const run = (cellIds: string[]) => {
    const code = cellIds.filter((cellId) =>
      latest.current?.cells.some((cell) => cell.id === cellId && cell.type === 'code'),
    )
    queue.current.push(...code)
    setQueued([...queue.current])
    void drain()
  }

  /**
   * A cell's Run: Markdown renders, code queues; Shift+Enter then moves on,
   * adding a fresh code cell after the last.
   *
   * @param cellId The cell.
   * @param advance Move the selection to the next cell.
   */
  const runCell = (cellId: string, advance: boolean) => {
    const cells = latest.current?.cells ?? []
    const index = cells.findIndex((cell) => cell.id === cellId)
    if (cells[index]?.type === 'markdown') {
      setEditing((prev) => {
        const next = new Set(prev)
        next.delete(cellId)
        return next
      })
    } else run([cellId])
    if (!advance) return
    const next = cells[index + 1]
    if (next) setSelected(next.id)
    else {
      const made = newCell('code')
      updateCells((prev) => [...prev, made], {})
      setSelected(made.id)
    }
  }

  /**
   * Add a cell after the selected one, or at the end.
   *
   * @param type Code or Markdown.
   * @param atEnd Add it after the last cell whatever is selected.
   */
  const addCell = (type: CellType, atEnd = false) => {
    const made = newCell(type)
    updateCells((cells) => {
      const at = atEnd ? -1 : cells.findIndex((cell) => cell.id === selected)
      return at < 0 ? [...cells, made] : [...cells.slice(0, at + 1), made, ...cells.slice(at + 1)]
    }, {})
    setSelected(made.id)
    if (type === 'markdown') setEditing((prev) => new Set(prev).add(made.id))
  }

  /** Stop the running cell and empty the queue; the kernel keeps its variables. */
  const interrupt = () => {
    queue.current = []
    setQueued([])
    if (kernel.current) void interruptSkylabKernel(kernel.current).catch(() => {})
  }

  /** Restart the kernel: every variable goes, the cells and outputs stay. */
  const restart = async () => {
    queue.current = []
    setQueued([])
    if (!kernel.current) {
      void ensureKernel()
      return
    }
    setKernelState('starting')
    try {
      await restartSkylabKernel(kernel.current)
      setNotice('')
      setKernelState('idle')
    } catch {
      kernel.current = null
      void ensureKernel()
    }
  }

  /** Throw this version away and load the one on disk. */
  const loadTheirs = async () => {
    const content = await reload()
    if (content === null) return
    try {
      skipSave.current = true
      setNotebook(parseNotebook(content))
      setHistory(EMPTY_HISTORY)
      setEpoch((prev) => prev + 1)
    } catch (error) {
      failed(error instanceof Error ? error.message : String(error))
    }
  }

  // Lint a moment after each change (ruff, over the notebook as it stands,
  // unsaved edits included), and give each cell its own problems. An install
  // without the lab extra has no ruff: it stops asking.
  useEffect(() => {
    if (!notebook || !lintable.current) return
    const snapshot = notebook.cells
    const timer = window.setTimeout(() => {
      lintSkylabNotebook(serializeNotebook(notebook))
        .then((found) => {
          const byCell = new Map<string, LintDiagnostic[]>()
          for (const item of found) {
            const cellId = snapshot[item.cell]?.id
            if (cellId) byCell.set(cellId, [...(byCell.get(cellId) ?? []), item])
          }
          setProblems(byCell)
        })
        .catch((error: unknown) => {
          if (error instanceof KernelRequestError && error.missingExtra) lintable.current = false
        })
    }, LINT_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [notebook])

  /**
   * Ask the kernel what could be typed at the cursor.
   *
   * @param code The cell's source.
   * @param cursor The cursor's offset.
   * @returns The suggestions, or null without a kernel (or on any failure).
   */
  const complete = useCallback(async (code: string, cursor: number) => {
    if (!kernel.current) return null
    return completeSkylabCode(kernel.current, code, cursor).catch(() => null)
  }, [])

  /**
   * Ask the kernel for the docs at the cursor.
   *
   * @param code The cell's source.
   * @param cursor The cursor's offset.
   * @returns The docs, or null.
   */
  const inspect = useCallback(async (code: string, cursor: number) => {
    if (!kernel.current) return null
    return inspectSkylabCode(kernel.current, code, cursor).catch(() => null)
  }, [])

  /** Open or close "Open in…", asking the server what it can offer as it opens. */
  const toggleOpenMenu = () => {
    setOpenMenu((prev) => !prev)
    if (!openMenu)
      void fetchSkylabApps()
        .then(setApps)
        .catch(() => setApps({ apps: [], fileManager: 'file manager' }))
  }

  /**
   * One of "Open in…"'s choices: an IDE by its id, the file manager, or the
   * Python path for an IDE's interpreter.
   *
   * @param choice Where to open it.
   */
  const openElsewhere = async (choice: { app: string } | 'reveal' | 'python') => {
    setOpenMenu(false)
    try {
      if (choice === 'reveal') {
        await revealSkylabFile(path)
        return
      }
      if (typeof choice === 'object') {
        // Save first, so the IDE opens what's on screen.
        await flush()
        await openSkylabFileIn(path, choice.app)
        return
      }
      const where = await whereSkylabFile(path)
      if (where.python) {
        await navigator.clipboard.writeText(where.python)
        setNotice(`Copied ${where.python}. In PyCharm or VS Code, choose it as the interpreter.`)
      } else {
        setNotice('Skylab’s Python isn’t set up yet: open a notebook’s kernel first.')
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  /**
   * Fix with Nova (v9.21.0): focus the failing cell, open Nova's dock, and
   * ask why the cell failed; the answer's Replace aims at this cell.
   *
   * @param cellId The failing cell.
   * @param number Its 1-based number, for the question's words.
   * @param error What it raised.
   * @param error.ename The exception's name.
   * @param error.evalue Its message.
   */
  const fixWithNova = (
    cellId: string,
    number: number,
    error: { ename: string; evalue: string },
  ) => {
    setSelected(cellId)
    selectedRef.current = cellId
    keepChatInView()
    void dispatch(
      askSkylab({
        threadId: '',
        question: `Cell ${number} fails with ${error.ename}: ${error.evalue}. Why, and how do I fix it?`,
        provider,
      }),
    )
  }

  const canRun = !['no-lab', 'setup-failed', 'building', 'checking'].includes(kernelState)
  const cells = notebook?.cells ?? []

  // Nova's proposals for this notebook (v9.21.0): a changed cell shows its
  // diff in place of its editor (`Cell`'s `proposal`), a new cell waits as a
  // green cell of its own after the cell it would follow.
  useProposals()
  const pending = notebook ? pendingIn(path) : []
  const numberOf = (cellId: string) => cells.findIndex((cell) => cell.id === cellId) + 1
  const proposedAfter = (anchor: string | null) =>
    pending
      .filter(
        (proposal) =>
          proposal.change.kind === 'new-cell' && anchorOf(proposal, numberOf) === anchor,
      )
      .map((proposal) => (
        // The proposal's own box at the cells' width, its header across the
        // top, and the lines in an inner box past the gutter, where a cell's
        // code sits (Patrick: layered like a cell, with Accept above).
        <section
          key={proposal.id}
          className="nb-cell-proposed"
          aria-label={`Proposed ${
            proposal.change.kind === 'new-cell' && proposal.change.cellType === 'markdown'
              ? 'Markdown'
              : 'code'
          } cell`}
        >
          <ProposalView
            proposal={proposal}
            before=""
            after={proposal.code}
            inCell
            title={
              proposal.change.kind === 'new-cell' && proposal.change.cellType === 'markdown'
                ? 'Nova suggests a new Markdown cell'
                : 'Nova suggests a new code cell'
            }
          />
        </section>
      ))

  // The places its Markdown names ("Section 4.2") link into its paper's
  // Reader, for a file in a paper's folder (v9.21.0, `SkylabMarkdown`).
  const openPlace = usePaperPlaces(path)

  return (
    <PaperRefContext.Provider value={openPlace}>
      <div className="nb" ref={root}>
        {/* The path is the header's breadcrumb now (`SkylabCrumbs`). */}
        <div className="skylab-note-bar nb-bar">
          <span
            className={`nb-kernel is-${kernelState}`}
            role="status"
            title="This notebook’s kernel"
          >
            {KERNEL_TEXT[kernelState]}
          </span>
          <span
            className={`nb-run-mode${autonomous ? ' is-autonomous' : ''}`}
            title={
              autonomous
                ? 'Nova edits and runs this notebook itself when you ask it something. Switch with Shift+Tab in Nova’s question box, or ▷ in its bar.'
                : 'Nova’s changes wait in the notebook for you to accept, and only you run cells. Switch with Shift+Tab in Nova’s question box, or ▷ in its bar.'
            }
          >
            {autonomous ? 'Nova: Autonomous' : 'Nova: Accept edits'}
          </span>
          <span className="nb-actions" ref={actionsRef}>
            <span className="nb-open">
              <button
                type="button"
                onClick={toggleOpenMenu}
                aria-expanded={openMenu}
                aria-label="Open in…"
                title="Open this notebook in an IDE, for heavy debugging"
              >
                <OpenGlyph />
                <span className="nb-label">Open in…</span>
                <span className="nb-caret" aria-hidden="true">
                  ▾
                </span>
              </button>
              {openMenu && (
                <>
                  <div className="skylab-menu-scrim" onClick={() => setOpenMenu(false)} />
                  <div className="skylab-menu nb-open-menu" role="menu">
                    {apps === null ? (
                      <span className="nb-open-note">Looking for IDEs…</span>
                    ) : apps.apps.length === 0 ? (
                      <span className="nb-open-note">
                        No IDE found here. Add one in Settings → General → Open notebooks with.
                      </span>
                    ) : (
                      apps.apps.map((app) => (
                        <button
                          key={app.id}
                          type="button"
                          role="menuitem"
                          onClick={() => void openElsewhere({ app: app.id })}
                        >
                          {app.name}
                        </button>
                      ))
                    )}
                    <div className="nb-open-divider" role="separator" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void openElsewhere('reveal')}
                    >
                      Show in {apps?.fileManager ?? 'Finder'}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void openElsewhere('python')}
                      title="For PyCharm (or any IDE): use this as the interpreter, and its packages match the notebook's"
                    >
                      Copy Python path
                    </button>
                  </div>
                </>
              )}
            </span>
            <button
              type="button"
              onClick={() => run(cells.map((cell) => cell.id))}
              disabled={!canRun || cells.length === 0}
              title="Run every code cell, top to bottom; an error stops the run"
              aria-label="Run all"
            >
              <span className="nb-symbol" aria-hidden="true">
                ▶
              </span>
              <span className="nb-label">Run all</span>
            </button>
            <button
              type="button"
              onClick={interrupt}
              disabled={!running}
              title="Stop the running cell; the kernel keeps its variables"
              aria-label="Interrupt"
            >
              <span className="nb-symbol" aria-hidden="true">
                ■
              </span>
              <span className="nb-label">Interrupt</span>
            </button>
            <button
              type="button"
              onClick={() => void restart()}
              disabled={!canRun}
              title="Restart the kernel: every variable goes, the cells and outputs stay"
              aria-label="Restart"
            >
              <RestartGlyph />
              <span className="nb-label">Restart</span>
            </button>
            <button
              type="button"
              onClick={() =>
                updateCells(
                  (all) =>
                    all.map((cell) =>
                      cell.type === 'code' ? { ...cell, outputs: [], executionCount: null } : cell,
                    ),
                  {},
                )
              }
              disabled={
                !cells.some((cell) => cell.outputs.length > 0 || cell.executionCount !== null)
              }
              title="Clear every cell’s output and run count; the kernel keeps its variables"
              aria-label="Clear outputs"
            >
              <BroomGlyph />
              <span className="nb-label">Clear outputs</span>
            </button>
            <button
              type="button"
              onClick={() => travel('undo')}
              disabled={!canTravel.undo}
              title="Undo the last change to the notebook, in any cell (Cmd/Ctrl+Z)"
              aria-label="Undo"
            >
              <UndoGlyph />
              <span className="nb-label">Undo</span>
            </button>
            <button
              type="button"
              onClick={() => travel('redo')}
              disabled={!canTravel.redo}
              title="Redo the last change undone (Cmd/Ctrl+Shift+Z)"
              aria-label="Redo"
            >
              <RedoGlyph />
              <span className="nb-label">Redo</span>
            </button>
            <button
              type="button"
              onClick={() => addCell('code')}
              title="Add a code cell below the selected one"
              aria-label="Add a code cell"
            >
              <CodeGlyph />
              <span className="nb-label">Code</span>
            </button>
            <button
              type="button"
              onClick={() => addCell('markdown')}
              title="Add a Markdown cell below the selected one"
              aria-label="Add a Markdown cell"
            >
              <MarkdownGlyph />
              <span className="nb-label">Markdown</span>
            </button>
          </span>
          <span
            ref={statusRef}
            className={`skylab-note-status is-${state}`}
            role="status"
            title={state === 'error' ? message : undefined}
          >
            {STATUS_TEXT[state]}
          </span>
        </div>
        {state === 'conflict' && (
          <div className="skylab-conflict" role="alert">
            <span>This notebook changed on disk since you opened it.</span>
            <button type="button" onClick={keepMine}>
              Keep this version
            </button>
            <button type="button" onClick={() => void loadTheirs()}>
              Load the one on disk
            </button>
          </div>
        )}
        {kernelState === 'building' && (
          <p className="nb-banner" role="status">
            Setting up Python for notebooks: numpy, matplotlib and pandas, in a folder of their own.
            The first time takes about a minute; it only happens once.
          </p>
        )}
        {kernelState === 'no-lab' && (
          <p className="nb-banner is-problem" role="alert">
            Running code needs the <code>lab</code> extra:{' '}
            <code>pip install 'curious-astronaut[lab]'</code>, then restart the app. You can still
            write and save cells.
          </p>
        )}
        {(kernelState === 'setup-failed' || kernelState === 'failed') && (
          <div className="nb-banner is-problem" role="alert">
            <span>
              {kernelState === 'setup-failed'
                ? 'Setting up Python for notebooks failed.'
                : 'The kernel didn’t start.'}{' '}
              {notice}
            </span>
            <button
              type="button"
              onClick={() => {
                setNotice('')
                void (kernelState === 'setup-failed'
                  ? buildSkylabPython().then(() => ensureKernel())
                  : ensureKernel())
              }}
            >
              Try again
            </button>
          </div>
        )}
        {notice && kernelState !== 'setup-failed' && kernelState !== 'failed' && (
          <div className="nb-banner" role="status">
            <span>{notice}</span>
            <button
              type="button"
              className="nb-banner-close"
              onClick={() => setNotice('')}
              title="Dismiss"
              aria-label="Dismiss"
            >
              ✕
            </button>
          </div>
        )}
        {pending.length > 1 && (
          <div className="proposal-bar" role="group" aria-label="Nova’s changes">
            <span>{pending.length} changes from Nova, waiting for you</span>
            <button type="button" className="proposal-accept" onClick={() => settleAll(path, true)}>
              Accept all
            </button>
            <button type="button" onClick={() => settleAll(path, false)}>
              Reject all
            </button>
          </div>
        )}
        <div className="nb-cells" key={epoch}>
          {notebook && cells.length === 0 && (
            <div className="nb-empty">
              <p>An empty notebook. Add a cell to start.</p>
            </div>
          )}
          {cells.map((cell, index) => (
            <Fragment key={cell.id}>
              <Cell
                cell={cell}
                index={index + 1}
                proposal={pending.find(
                  (proposal) =>
                    proposal.change.kind === 'cell' && proposal.change.cellId === cell.id,
                )}
                selected={selected === cell.id}
                running={running === cell.id}
                queued={queued.includes(cell.id)}
                editing={editing.has(cell.id)}
                onSelect={() => setSelected(cell.id)}
                onEdit={(on) =>
                  setEditing((prev) => {
                    const next = new Set(prev)
                    if (on) next.add(cell.id)
                    else next.delete(cell.id)
                    return next
                  })
                }
                onChange={(source) =>
                  updateCell(cell.id, (prev) => ({ ...prev, source }), { typedIn: cell.id })
                }
                onRun={(advance) => runCell(cell.id, advance)}
                onUndo={() => travel('undo')}
                onRedo={() => travel('redo')}
                onMove={(step) =>
                  updateCells((all) => {
                    const at = all.findIndex((each) => each.id === cell.id)
                    const to = at + step
                    if (to < 0 || to >= all.length) return all
                    const next = [...all]
                    ;[next[at], next[to]] = [next[to], next[at]]
                    return next
                  }, {})
                }
                onDelete={() => {
                  const neighbour = cells[index + 1] ?? cells[index - 1]
                  updateCells((all) => all.filter((each) => each.id !== cell.id), {})
                  setSelected(neighbour?.id ?? null)
                }}
                onFix={(error) => fixWithNova(cell.id, index + 1, error)}
                diagnostics={problems.get(cell.id) ?? NO_PROBLEMS}
                complete={complete}
                inspect={inspect}
                onClear={() =>
                  updateCell(
                    cell.id,
                    (prev) => ({ ...prev, outputs: [], executionCount: null }),
                    {},
                  )
                }
                onType={(type) =>
                  updateCell(
                    cell.id,
                    (prev) => ({
                      ...prev,
                      type,
                      ...(type !== 'code' && { outputs: [], executionCount: null }),
                    }),
                    {},
                  )
                }
              />
              {proposedAfter(cell.id)}
            </Fragment>
          ))}
          {proposedAfter(null)}
          {notebook && (
            <div className="nb-add">
              <button type="button" onClick={() => addCell('code', true)}>
                + Code
              </button>
              <button type="button" onClick={() => addCell('markdown', true)}>
                + Markdown
              </button>
            </div>
          )}
        </div>
      </div>
    </PaperRefContext.Provider>
  )
}
