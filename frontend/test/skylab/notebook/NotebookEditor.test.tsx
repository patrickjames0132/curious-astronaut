// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The notebook — its kernel's life (setting up Python first, a missing lab extra, shut
 *   down on close), running cells with streamed outputs, Run all stopping at an error, Interrupt,
 *   a vanished kernel replaced once, autosaving the .ipynb, and the notebook-wide Undo and Redo. Real CodeMirror; the API stubbed.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { fileOnScreen } from '../../../src/skylab/onScreen'
import { clearProposals, propose } from '../../../src/skylab/proposals'
import type { ReactElement } from 'react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import workspace from '../../../src/store/workspace'
import transcript from '../../../src/store/transcript'
import explorations from '../../../src/store/explorations'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { EditorView } from '@codemirror/view'
import { startCompletion } from '@codemirror/autocomplete'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../../src/api'
import { KernelRequestError, type CellEvent, type SkylabPython } from '../../../src/api'
import { KEEP_CHAT_EVENT } from '../../../src/assistant/keepChatInView'
import NotebookEditor from '../../../src/skylab/notebook/NotebookEditor'
import { SAVE_DELAY_MS } from '../../../src/skylab/useAutosave'
import { existingSession, forgetNotebookSessions } from '../../../src/skylab/notebook/session'
import { isBusy } from '../../../src/tools/busy'

/**
 * Render inside a store, as the app does: the notebook asks Nova through it.
 *
 * @param ui What to render.
 * @returns The render result.
 */
function renderInStore(ui: ReactElement) {
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  return render(<Provider store={store}>{ui}</Provider>)
}

const READY: SkylabPython = { state: 'ready', detail: '', packages: ['ipykernel'], lab: true }

/**
 * A notebook file with these code cells.
 *
 * @param sources Each cell's source.
 * @returns Its `.ipynb` text.
 */
function notebookOf(...sources: string[]) {
  return JSON.stringify({
    cells: sources.map((source, index) => ({
      cell_type: 'code',
      id: `c${index}`,
      metadata: {},
      source,
      outputs: [],
      execution_count: null,
    })),
    metadata: {},
    nbformat: 4,
    nbformat_minor: 5,
  })
}

let shutdown: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.spyOn(api, 'fetchSkylabPython').mockResolvedValue(READY)
  vi.spyOn(api, 'startSkylabKernel').mockResolvedValue('k1')
  shutdown = vi.spyOn(api, 'shutdownSkylabKernel').mockImplementation(() => {})
  vi.spyOn(api, 'saveSkylabNote').mockResolvedValue({ path: 'n.ipynb', content: '', version: '2' })
  vi.spyOn(api, 'lintSkylabNotebook').mockResolvedValue([])
})

afterEach(() => {
  cleanup()
  // Sessions outlive the view (stage 5): each test starts as a fresh page.
  forgetNotebookSessions()
  vi.restoreAllMocks()
  vi.useRealTimers()
  clearProposals()
})

/**
 * Open a notebook holding these cells and wait for its kernel.
 *
 * @param sources The code cells' sources.
 * @returns The render result.
 */
async function open(...sources: string[]) {
  vi.spyOn(api, 'readSkylabNote').mockResolvedValue({
    path: 'n.ipynb',
    content: notebookOf(...sources),
    version: '1796266771493388715',
  })
  const view = renderInStore(<NotebookEditor path="n.ipynb" onMissing={() => {}} />)
  await waitFor(() => expect(screen.getByText('Ready')).toBeTruthy())
  // The kernel's "Ready" and the cells' editors arrive separately; on a slow
  // runner (CI's Ubuntu) Ready came first and a test found no editor yet.
  await waitFor(() => expect(document.querySelectorAll('.cm-editor')).toHaveLength(sources.length))
  return view
}

/**
 * Stub cell runs: each cell's events, by its source.
 *
 * @param bySource What each source's run sends.
 * @returns The spy.
 */
function runsAs(bySource: Record<string, CellEvent[]>) {
  return vi.spyOn(api, 'runSkylabCell').mockImplementation(async (_kernel, code, onEvent) => {
    for (const event of bySource[code] ?? [{ type: 'done' } as CellEvent]) onEvent(event)
  })
}

it('starts a kernel for the notebook and keeps it when the notebook closes', async () => {
  // Kept until the page closes (stage 5, Patrick: as in Jupyter), so a run
  // outlives the view and its variables are there on return.
  const view = await open('1')
  expect(api.startSkylabKernel).toHaveBeenCalledWith('n.ipynb')
  view.unmount()
  expect(shutdown).not.toHaveBeenCalled()
  window.dispatchEvent(new Event('pagehide'))
  expect(shutdown).toHaveBeenCalledWith('k1')
})

it('keeps running after it closes, and shows what streamed meanwhile when reopened', async () => {
  let finish: () => void = () => {}
  let emit: (event: CellEvent) => void = () => {}
  vi.spyOn(api, 'runSkylabCell').mockImplementation(
    (_kernel, _code, onEvent) =>
      new Promise<void>((resolve) => {
        emit = onEvent
        finish = resolve
      }),
  )
  const view = await open('train()')
  fireEvent.click(screen.getByRole('button', { name: 'Run cell 1' }))
  await waitFor(() => expect(isBusy('skylab:n.ipynb')).toBe(true))
  view.unmount()
  // The reader is elsewhere; the cell goes on printing.
  emit({ type: 'output', output: { output_type: 'stream', name: 'stdout', text: 'epoch 9\n' } })
  // Reopened while it runs: memory is newer than the disk, so it isn't re-read.
  const read = vi.mocked(api.readSkylabNote).mock.calls.length
  renderInStore(<NotebookEditor path="n.ipynb" onMissing={() => {}} />)
  await waitFor(() => expect(screen.getByText('epoch 9')).toBeTruthy())
  expect(vi.mocked(api.readSkylabNote).mock.calls.length).toBe(read)
  emit({ type: 'done' })
  finish()
  await waitFor(() => expect(isBusy('skylab:n.ipynb')).toBe(false))
  expect(api.startSkylabKernel).toHaveBeenCalledTimes(1)
})

it('runs a cell and shows its count and streamed output', async () => {
  runsAs({
    "print('hi')": [
      { type: 'count', execution_count: 1 },
      { type: 'output', output: { output_type: 'stream', name: 'stdout', text: 'hi\n' } },
      { type: 'done' },
    ],
  })
  await open("print('hi')")
  fireEvent.click(screen.getByRole('button', { name: 'Run cell 1' }))
  await waitFor(() => expect(screen.getByText('[1]')).toBeTruthy())
  expect(screen.getByText('hi')).toBeTruthy()
})

it('runs every cell in order, and stops at the first error', async () => {
  const run = runsAs({
    a: [{ type: 'done' }],
    b: [
      {
        type: 'output',
        output: {
          output_type: 'error',
          ename: 'NameError',
          evalue: 'x',
          traceback: ['NameError: x'],
        },
      },
      { type: 'done' },
    ],
    c: [{ type: 'done' }],
  })
  await open('a', 'b', 'c')
  fireEvent.click(screen.getByRole('button', { name: /Run all/ }))
  await waitFor(() => expect(screen.getByText('NameError: x')).toBeTruthy())
  await waitFor(() => expect(screen.getByText('Ready')).toBeTruthy())
  expect(run.mock.calls.map((call) => call[1])).toEqual(['a', 'b'])
})

it('interrupts the running cell', async () => {
  let finish: () => void = () => {}
  vi.spyOn(api, 'runSkylabCell').mockImplementation(
    (_kernel, _code, onEvent) =>
      new Promise<void>((resolve) => {
        finish = () => {
          onEvent({ type: 'done' })
          resolve()
        }
      }),
  )
  const interrupt = vi.spyOn(api, 'interruptSkylabKernel').mockResolvedValue({})
  await open('import time; time.sleep(9)')
  fireEvent.click(screen.getByRole('button', { name: 'Run cell 1' }))
  await waitFor(() => expect(screen.getByText('Running…')).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: /Interrupt/ }))
  expect(interrupt).toHaveBeenCalledWith('k1')
  await act(async () => finish())
})

it('replaces a kernel found gone, once, and says the variables went with it', async () => {
  const start = vi.mocked(api.startSkylabKernel)
  start.mockResolvedValueOnce('old').mockResolvedValueOnce('new')
  vi.spyOn(api, 'runSkylabCell').mockImplementation(async (kernel, _code, onEvent) => {
    if (kernel === 'old') throw new KernelRequestError('gone', 404, false, false)
    onEvent({ type: 'done' })
  })
  await open('x = 1')
  fireEvent.click(screen.getByRole('button', { name: 'Run cell 1' }))
  await waitFor(() => expect(screen.getByText(/variables from before are gone/)).toBeTruthy())
  expect(start).toHaveBeenCalledTimes(2)
})

it('sets up Python first when it isn’t there, saying so', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const python = vi.mocked(api.fetchSkylabPython)
  python.mockResolvedValueOnce({ ...READY, state: 'missing' }).mockResolvedValue(READY)
  const build = vi
    .spyOn(api, 'buildSkylabPython')
    .mockResolvedValue({ ...READY, state: 'building' })
  vi.spyOn(api, 'readSkylabNote').mockResolvedValue({
    path: 'n.ipynb',
    content: notebookOf('1'),
    version: '1',
  })
  renderInStore(<NotebookEditor path="n.ipynb" onMissing={() => {}} />)
  await waitFor(() => expect(screen.getByText(/Setting up Python for notebooks/)).toBeTruthy())
  expect(build).toHaveBeenCalled()
  await act(async () => {
    vi.advanceTimersByTime(2000)
  })
  await waitFor(() => expect(screen.getByText('Ready')).toBeTruthy())
})

it('says where the kernel runs: this device, or the Jupyter server', async () => {
  vi.spyOn(api, 'readSkylabNote').mockResolvedValue({
    path: 'n.ipynb',
    content: notebookOf('1'),
    version: '1',
  })
  renderInStore(<NotebookEditor path="n.ipynb" onMissing={() => {}} />)
  await waitFor(() => expect(screen.getByText('On this device')).toBeTruthy())
  cleanup()

  // Another notebook, since a session (and its kernel) outlives its view.
  vi.mocked(api.fetchSkylabPython).mockResolvedValue({ ...READY, server: '127.0.0.1:8888' })
  renderInStore(<NotebookEditor path="m.ipynb" onMissing={() => {}} />)
  const where = await screen.findByText('On 127.0.0.1:8888')
  expect(where.className).toContain('is-remote')
})

it('says what to install when the lab extra is missing, and starts no kernel', async () => {
  vi.mocked(api.fetchSkylabPython).mockResolvedValue({ ...READY, lab: false })
  vi.spyOn(api, 'readSkylabNote').mockResolvedValue({
    path: 'n.ipynb',
    content: notebookOf('1'),
    version: '1',
  })
  renderInStore(<NotebookEditor path="n.ipynb" onMissing={() => {}} />)
  await waitFor(() => expect(screen.getByText(/curious-astronaut\[lab\]/)).toBeTruthy())
  expect(api.startSkylabKernel).not.toHaveBeenCalled()
})

it('saves the .ipynb a moment after an edit, naming the version it read', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  await open('1')
  const view = EditorView.findFromDOM(document.querySelector('.cm-editor') as HTMLElement)!
  act(() => {
    view.dispatch({ changes: { from: view.state.doc.length, insert: ' + 1' } })
  })
  await act(async () => {
    vi.advanceTimersByTime(SAVE_DELAY_MS + 10)
  })
  const save = vi.mocked(api.saveSkylabNote)
  await waitFor(() => expect(save).toHaveBeenCalled())
  const [path, content, version] = save.mock.calls[0]
  expect([path, version]).toEqual(['n.ipynb', '1796266771493388715'])
  expect(JSON.parse(content).cells[0].source).toEqual(['1 + 1'])
})

it('adds code and Markdown cells', async () => {
  await open('1')
  fireEvent.click(screen.getByRole('button', { name: 'Add a Markdown cell' }))
  expect(screen.getByRole('region', { name: 'Cell 2, markdown' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '+ Code' }))
  expect(screen.getByRole('region', { name: 'Cell 3, code' })).toBeTruthy()
})

it('clears one cell’s output, or every cell’s, and saves the cleared notebook', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  runsAs({
    a: [
      { type: 'count', execution_count: 1 },
      { type: 'output', output: { output_type: 'stream', name: 'stdout', text: 'first\n' } },
      { type: 'done' },
    ],
    b: [
      { type: 'count', execution_count: 2 },
      { type: 'output', output: { output_type: 'stream', name: 'stdout', text: 'second\n' } },
      { type: 'done' },
    ],
  })
  await open('a', 'b')
  expect(screen.getByRole('button', { name: /Clear outputs/ }).hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: /Run all/ }))
  await waitFor(() => expect(screen.getByText('second')).toBeTruthy())

  // One cell: its output and count go, the other cell's stay.
  fireEvent.click(screen.getAllByRole('button', { name: 'Clear output' })[0])
  expect(screen.queryByText('first')).toBeNull()
  expect(screen.getByText('second')).toBeTruthy()
  expect(screen.queryByText('[1]')).toBeNull()
  expect(screen.getAllByRole('button', { name: 'Clear output' })).toHaveLength(1)

  // Every cell.
  fireEvent.click(screen.getByRole('button', { name: /Clear outputs/ }))
  expect(screen.queryByText('second')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Clear output' })).toBeNull()

  await act(async () => {
    vi.advanceTimersByTime(SAVE_DELAY_MS + 10)
  })
  const saved = vi.mocked(api.saveSkylabNote).mock.calls.at(-1)!
  const cells = JSON.parse(saved[1]).cells
  expect(cells.map((cell: { outputs: unknown[] }) => cell.outputs)).toEqual([[], []])
  expect(cells.map((cell: { execution_count: unknown }) => cell.execution_count)).toEqual([
    null,
    null,
  ])
})

it('underlines the problems ruff finds, in the right cell', async () => {
  vi.mocked(api.lintSkylabNotebook).mockResolvedValue([
    {
      cell: 1,
      start: { row: 1, column: 7 },
      end: { row: 1, column: 8 },
      code: 'F821',
      message: 'Undefined name `y`',
      severity: 'error',
    },
  ])
  await open('x = 1', 'print(y)')
  await waitFor(() => expect(document.querySelectorAll('.cm-lintRange-error')).toHaveLength(1))
  const cells = document.querySelectorAll('.nb-cell')
  expect(cells[1].querySelector('.cm-lintRange-error')!.textContent).toBe('y')
  expect(cells[0].querySelector('.cm-lintRange-error')).toBeNull()
})

it('stops linting on an install without the lab extra', async () => {
  vi.mocked(api.lintSkylabNotebook).mockRejectedValue(
    new KernelRequestError('no', 503, false, true),
  )
  vi.useFakeTimers({ shouldAdvanceTime: true })
  await open('1')
  await act(async () => {
    vi.advanceTimersByTime(1000)
  })
  const calls = vi.mocked(api.lintSkylabNotebook).mock.calls.length
  const view = EditorView.findFromDOM(document.querySelector('.cm-editor') as HTMLElement)!
  act(() => {
    view.dispatch({ changes: { from: view.state.doc.length, insert: '2' } })
  })
  await act(async () => {
    vi.advanceTimersByTime(1000)
  })
  expect(vi.mocked(api.lintSkylabNotebook).mock.calls.length).toBe(calls)
})

it('asks the live kernel for completions with the cell’s code and cursor', async () => {
  const complete = vi
    .spyOn(api, 'completeSkylabCode')
    .mockResolvedValue({ matches: ['learning_rate'], start: 0, end: 5, types: {} })
  await open('learn')
  const view = EditorView.findFromDOM(document.querySelector('.cm-editor') as HTMLElement)!
  act(() => {
    view.dispatch({ selection: { anchor: 5 } })
    startCompletion(view)
  })
  await waitFor(() => expect(complete).toHaveBeenCalledWith('k1', 'learn', 5))
})

it('offers only the IDEs found here, opens by id after saving, and names the file manager', async () => {
  vi.spyOn(api, 'fetchSkylabApps').mockResolvedValue({
    apps: [{ id: 'pycharm', name: 'PyCharm' }],
    fileManager: 'Explorer',
  })
  const openIn = vi.spyOn(api, 'openSkylabFileIn').mockResolvedValue({})
  const reveal = vi.spyOn(api, 'revealSkylabFile').mockResolvedValue({})
  await open('1')

  fireEvent.click(screen.getByRole('button', { name: /Open in/ }))
  const pycharm = await screen.findByRole('menuitem', { name: 'PyCharm' })
  expect(screen.queryByRole('menuitem', { name: 'VS Code' })).toBeNull()
  fireEvent.click(pycharm)
  await waitFor(() => expect(openIn).toHaveBeenCalledWith('n.ipynb', 'pycharm'))

  fireEvent.click(screen.getByRole('button', { name: /Open in/ }))
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Show in Explorer' }))
  await waitFor(() => expect(reveal).toHaveBeenCalledWith('n.ipynb'))
})

it('says where to add an IDE when none is found', async () => {
  vi.spyOn(api, 'fetchSkylabApps').mockResolvedValue({ apps: [], fileManager: 'Finder' })
  await open('1')
  fireEvent.click(screen.getByRole('button', { name: /Open in/ }))
  expect(await screen.findByText(/No IDE found here\. Add one in Settings/)).toBeTruthy()
})

it('copies the notebooks’ Python path for an IDE’s interpreter', async () => {
  vi.spyOn(api, 'fetchSkylabApps').mockResolvedValue({ apps: [], fileManager: 'Finder' })
  vi.spyOn(api, 'whereSkylabFile').mockResolvedValue({
    file: '/Users/me/Documents/Skylab/n.ipynb',
    python: '/data/skylab-python/bin/python',
  })
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  await open('1')
  fireEvent.click(screen.getByRole('button', { name: /Open in/ }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Copy Python path' }))
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('/data/skylab-python/bin/python'))
  expect(screen.getByText(/choose it as the interpreter/)).toBeTruthy()
  // A notice goes away with its ✕.
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(screen.queryByText(/choose it as the interpreter/)).toBeNull()
})

it('names every header action for tooltips and screen readers, labels or not', async () => {
  await open('1')
  for (const name of [
    'Open in…',
    'Run all',
    'Interrupt',
    'Restart',
    'Clear outputs',
    'Undo',
    'Redo',
    'Add a code cell',
    'Add a Markdown cell',
  ]) {
    const button = screen.getByRole('button', { name })
    expect(button.title).not.toBe('')
  }
})

it('Fix with Nova opens the dock and asks why the failing cell failed, from that cell', async () => {
  runsAs({
    '1/0': [
      {
        type: 'output',
        output: {
          output_type: 'error',
          ename: 'ZeroDivisionError',
          evalue: 'division by zero',
          traceback: ['ZeroDivisionError: division by zero'],
        },
      },
      { type: 'done' },
    ],
  })
  const stream = vi.spyOn(api, 'streamAskSkylab').mockResolvedValue()
  const opened = vi.fn()
  window.addEventListener(KEEP_CHAT_EVENT, opened)
  await open('x = 1', '1/0')
  fireEvent.click(screen.getByRole('button', { name: 'Run cell 2' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Fix with Nova' }))
  await waitFor(() => expect(stream).toHaveBeenCalled())
  window.removeEventListener(KEEP_CHAT_EVENT, opened)
  expect(opened).toHaveBeenCalled()
  const body = stream.mock.calls[0][0]
  expect(body.question).toBe(
    'Cell 2 fails with ZeroDivisionError: division by zero. Why, and how do I fix it?',
  )
  expect(body.file).toBe('n.ipynb')
  expect(body.focus).toBe(1)
})

it('shows Nova’s proposals inline, and changes the notebook only on Accept', async () => {
  await open('x = 1', 'y = 2')
  const cells = fileOnScreen()!.cells!
  act(() => {
    propose('n.ipynb', 'y = 20', { kind: 'cell', cellId: cells.idAt(2)! })
    propose('n.ipynb', '## Why x', {
      kind: 'new-cell',
      afterId: cells.idAt(1)!,
      cellType: 'markdown',
    })
  })
  // The changed cell shows its diff in place of its editor, red out and green in.
  const change = screen.getByRole('group', { name: 'Nova suggests a change to cell 2' })
  expect(change.querySelector('.proposal-removed')!.textContent).toContain('y = 2')
  expect(change.querySelector('.proposal-added')!.textContent).toContain('y = 20')
  // The new cell waits after the cell it would follow, before the next one,
  // built like a cell: its box, with the change inside.
  const added = screen.getByRole('group', { name: 'Nova suggests a new Markdown cell' })
  const order = [...document.querySelectorAll('.nb-cell, .nb-cell-proposed')].map((element) =>
    element.getAttribute('aria-label'),
  )
  expect(order).toEqual(['Cell 1, code', 'Proposed Markdown cell', 'Cell 2, code'])
  // Layered like a cell: the header across the box, the lines in an inner box.
  expect(added.querySelector(':scope > .proposal-head')).toBeTruthy()
  expect(added.querySelector(':scope > .proposal-cell > .proposal-lines')).toBeTruthy()
  expect(screen.getByText('2 changes from Nova, waiting for you')).toBeTruthy()
  expect(cells.source(cells.idAt(2)!)).toBe('y = 2')

  fireEvent.click(within(change).getByRole('button', { name: 'Accept' }))
  expect(cells.source(cells.idAt(2)!)).toBe('y = 20')
  // Accepting redraws the cells, so the new cell's proposal is found afresh.
  const waiting = screen.getByRole('group', { name: 'Nova suggests a new Markdown cell' })
  fireEvent.click(within(waiting).getByRole('button', { name: 'Reject' }))
  expect(
    screen
      .queryAllByRole('group', { name: /Nova suggests/ })
      .map((group) => group.getAttribute('aria-label')),
  ).toEqual([])
  expect(document.querySelectorAll('.nb-cell')).toHaveLength(2)
  clearProposals()
})

it('keeps the other cells in place when a change is accepted, so the page stays put', async () => {
  await open('x = 1', 'y = 2')
  const cells = fileOnScreen()!.cells!
  const editors = () => [...document.querySelectorAll('.cm-editor')]
  const [first, second] = editors()
  act(() => {
    propose('n.ipynb', 'z = 3', { kind: 'new-cell', afterId: cells.idAt(2)!, cellType: 'code' })
  })
  fireEvent.click(
    within(screen.getByRole('group', { name: 'Nova suggests a new code cell' })).getByRole(
      'button',
      { name: 'Accept' },
    ),
  )
  // The cells already there kept their editors: nothing was rebuilt.
  await waitFor(() => expect(editors()).toHaveLength(3))
  expect(first.isConnected && second.isConnected).toBe(true)
  // A replacement rebuilds its own cell's editor, and only that one.
  act(() => {
    propose('n.ipynb', 'y = 20', { kind: 'cell', cellId: cells.idAt(2)! })
  })
  fireEvent.click(
    within(screen.getByRole('group', { name: 'Nova suggests a change to cell 2' })).getByRole(
      'button',
      { name: 'Accept' },
    ),
  )
  await waitFor(() => expect(editors()[1].textContent).toContain('y = 20'))
  expect(first.isConnected).toBe(true)
  expect(second.isConnected).toBe(false)
  clearProposals()
})

/**
 * The cells' editors' text, in order.
 *
 * @returns Each editor's text.
 */
function editorTexts() {
  return [...document.querySelectorAll('.cm-editor')].map((dom) =>
    EditorView.findFromDOM(dom as HTMLElement)!.state.doc.toString(),
  )
}

it('undoes and redoes typing from the toolbar, back into the cell’s editor', async () => {
  await open('x = 1')
  const undoButton = screen.getByRole('button', { name: 'Undo' })
  const redoButton = screen.getByRole('button', { name: 'Redo' })
  expect(undoButton.hasAttribute('disabled')).toBe(true)
  const view = EditorView.findFromDOM(document.querySelector('.cm-editor') as HTMLElement)!
  act(() => {
    view.dispatch({ changes: { from: view.state.doc.length, insert: '0' } })
    view.dispatch({ changes: { from: view.state.doc.length, insert: '0' } })
  })
  expect(editorTexts()).toEqual(['x = 100'])
  // One burst of typing is one step.
  fireEvent.click(undoButton)
  expect(editorTexts()).toEqual(['x = 1'])
  expect(undoButton.hasAttribute('disabled')).toBe(true)
  fireEvent.click(redoButton)
  expect(editorTexts()).toEqual(['x = 100'])
  expect(redoButton.hasAttribute('disabled')).toBe(true)
})

it('brings back a deleted cell with Cmd/Ctrl+Z outside the editors, and takes it again with Redo', async () => {
  await open('a', 'b')
  fireEvent.click(screen.getAllByRole('button', { name: 'Delete cell' })[1])
  expect(editorTexts()).toEqual(['a'])
  ;(document.activeElement as HTMLElement | null)?.blur()
  fireEvent.keyDown(document.body, { key: 'z', metaKey: true })
  await waitFor(() => expect(editorTexts()).toEqual(['a', 'b']))
  fireEvent.keyDown(document.body, { key: 'z', metaKey: true, shiftKey: true })
  await waitFor(() => expect(editorTexts()).toEqual(['a']))
})

it('undoes in a cell with the notebook’s history: a move made elsewhere goes back too', async () => {
  await open('a', 'b')
  fireEvent.click(screen.getAllByRole('button', { name: 'Move down' })[0])
  expect(editorTexts()).toEqual(['b', 'a'])
  const view = EditorView.findFromDOM(document.querySelector('.cm-editor') as HTMLElement)!
  act(() => {
    view.contentDOM.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', metaKey: true, ctrlKey: true, bubbles: true }),
    )
  })
  await waitFor(() => expect(editorTexts()).toEqual(['a', 'b']))
})

it('keeps a run’s outputs when the typing before it is undone', async () => {
  runsAs({
    'x = 10': [
      { type: 'count', execution_count: 1 },
      { type: 'output', output: { output_type: 'stream', name: 'stdout', text: 'ran\n' } },
      { type: 'done' },
    ],
  })
  await open('x = 1')
  const view = EditorView.findFromDOM(document.querySelector('.cm-editor') as HTMLElement)!
  act(() => {
    view.dispatch({ changes: { from: view.state.doc.length, insert: '0' } })
  })
  fireEvent.click(screen.getByRole('button', { name: 'Run cell 1' }))
  await waitFor(() => expect(screen.getByText('ran')).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(editorTexts()).toEqual(['x = 1'])
  expect(screen.getByText('ran')).toBeTruthy()
})

it('takes back Clear outputs', async () => {
  runsAs({
    a: [
      { type: 'count', execution_count: 1 },
      { type: 'output', output: { output_type: 'stream', name: 'stdout', text: 'kept\n' } },
      { type: 'done' },
    ],
  })
  await open('a')
  fireEvent.click(screen.getByRole('button', { name: 'Run cell 1' }))
  await waitFor(() => expect(screen.getByText('kept')).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: /Clear outputs/ }))
  expect(screen.queryByText('kept')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(screen.getByText('kept')).toBeTruthy()
  expect(screen.getByText('[1]')).toBeTruthy()
})

it('undoes an accepted change of Nova’s like any other', async () => {
  await open('x = 1')
  const cells = fileOnScreen()!.cells!
  act(() => {
    propose('n.ipynb', 'x = 2', { kind: 'cell', cellId: cells.idAt(1)! })
  })
  fireEvent.click(
    within(screen.getByRole('group', { name: 'Nova suggests a change to cell 1' })).getByRole(
      'button',
      { name: 'Accept' },
    ),
  )
  await waitFor(() => expect(editorTexts()).toEqual(['x = 2']))
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(editorTexts()).toEqual(['x = 1'])
  clearProposals()
})

it('ends an Autonomous answer with Keep all / Revert all, marking what Nova changed', async () => {
  vi.spyOn(api, 'restartSkylabKernel').mockResolvedValue()
  await open('a = 1')
  const session = existingSession('n.ipynb')!
  const cellId = session.cells[0].id
  let end = () => {}
  act(() => {
    end = session.beginNovaAnswer()
    session.autonomousCells.novaRun(cellId, { type: 'start' })
    session.autonomousCells.novaRun(cellId, { type: 'done' })
  })
  // Nothing to review while the answer goes on.
  expect(screen.queryByRole('group', { name: 'Nova’s changes to review' })).toBeNull()
  act(() => end())
  const bar = screen.getByRole('group', { name: 'Nova’s changes to review' })
  expect(bar.textContent).toContain('Nova changed 1 cell')
  expect(document.querySelector('.nb-cell.nova-changed')).toBeTruthy()
  fireEvent.click(within(bar).getByRole('button', { name: 'Revert all' }))
  expect(screen.queryByRole('group', { name: 'Nova’s changes to review' })).toBeNull()
  expect(document.querySelector('.nova-changed')).toBeNull()
  // Nova ran a cell: the kernel still holds it, and Restart clears it.
  const note = screen.getByText(/The kernel still holds what Nova ran/).closest('.nb-banner')!
  await act(async () =>
    fireEvent.click(within(note as HTMLElement).getByRole('button', { name: 'Restart' })),
  )
  expect(screen.queryByText(/The kernel still holds what Nova ran/)).toBeNull()
})
