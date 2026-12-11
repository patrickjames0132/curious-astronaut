// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A notebook's session, apart from its view (Skylab stage 5) — Nova's run landing in a
 *   notebook that isn't open, held busy for the card while it goes; reopening reads the disk only
 *   when nothing in memory is newer; a rename carries the session, the Trash ends it.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../../src/api'
import { showNovaRun } from '../../../src/skylab/useSkylabView'
import {
  closeNotebookSessions,
  existingSession,
  forgetNotebookSessions,
  moveNotebookSessions,
  notebookSession,
} from '../../../src/skylab/notebook/session'
import { forgetBusy, isBusy } from '../../../src/tools/busy'

/**
 * A notebook's `.ipynb` text with these code cells.
 *
 * @param sources Each cell's source.
 * @returns The text.
 */
function notebookJson(...sources: string[]): string {
  return JSON.stringify({
    cells: sources.map((source) => ({ cell_type: 'code', source, outputs: [], metadata: {} })),
    metadata: {},
    nbformat: 4,
    nbformat_minor: 5,
  })
}

let shutdown: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.spyOn(api, 'readSkylabNote').mockResolvedValue({
    path: 'RL/n.ipynb',
    content: notebookJson('train()'),
    version: '1',
  })
  vi.spyOn(api, 'saveSkylabNote').mockResolvedValue({
    path: 'RL/n.ipynb',
    content: '',
    version: '2',
  })
  shutdown = vi.spyOn(api, 'shutdownSkylabKernel').mockImplementation(() => {})
})

afterEach(() => {
  forgetNotebookSessions()
  forgetBusy()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('shows Nova’s run in a notebook that isn’t open, busy until it ends, and saves it', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const session = notebookSession('RL/n.ipynb')
  await session.open(() => {})
  const running = new Map<number, string>()
  showNovaRun('RL/n.ipynb', { cell: 1, event: { type: 'start' } }, running)
  expect(isBusy('skylab:RL/n.ipynb')).toBe(true)
  expect(session.snapshot().kernelState).toBe('busy')
  showNovaRun(
    'RL/n.ipynb',
    {
      cell: 1,
      event: {
        type: 'output',
        output: { output_type: 'stream', name: 'stdout', text: 'loss 0.1\n' },
      },
    },
    running,
  )
  showNovaRun('RL/n.ipynb', { cell: 1, event: { type: 'done' } }, running)
  expect(isBusy('skylab:RL/n.ipynb')).toBe(false)
  expect(session.cells[0].outputs).toEqual([
    { output_type: 'stream', name: 'stdout', text: 'loss 0.1\n' },
  ])
  // Saved without a view, outputs and all.
  await vi.advanceTimersByTimeAsync(1000)
  const saved = vi.mocked(api.saveSkylabNote).mock.calls.at(-1)!
  expect(saved[1]).toContain('loss 0.1')
})

it('ignores a run in a notebook never opened', () => {
  showNovaRun('RL/never.ipynb', { cell: 1, event: { type: 'start' } }, new Map())
  expect(existingSession('RL/never.ipynb')).toBeUndefined()
  expect(isBusy('skylab:')).toBe(false)
})

it('reads the disk again on reopening, unless a run or a change is newer', async () => {
  const session = notebookSession('RL/n.ipynb')
  await session.open(() => {})
  const read = vi.mocked(api.readSkylabNote)
  // Idle and saved: the disk is the truth (it may have been edited elsewhere).
  read.mockResolvedValue({ path: 'RL/n.ipynb', content: notebookJson('edited()'), version: '3' })
  await session.open(() => {})
  expect(session.cells[0].source).toBe('edited()')
  // A change still waiting to save: memory is newer.
  session.updateCell(session.cells[0].id, (cell) => ({ ...cell, source: 'mine()' }), {})
  read.mockResolvedValue({ path: 'RL/n.ipynb', content: notebookJson('theirs()'), version: '4' })
  await session.open(() => {})
  expect(session.cells[0].source).toBe('mine()')
})

it('follows a rename, its run’s key with it, and ends with the Trash', async () => {
  vi.spyOn(api, 'fetchSkylabPython').mockResolvedValue({
    lab: true,
    state: 'ready',
    detail: '',
    packages: [],
  })
  vi.spyOn(api, 'startSkylabKernel').mockResolvedValue('k1')
  const session = notebookSession('RL/n.ipynb')
  await session.open(() => {})
  await session.ensureKernel()
  session.novaRun(session.cells[0].id, { type: 'start' })
  moveNotebookSessions('RL', 'Q-learning')
  expect(existingSession('RL/n.ipynb')).toBeUndefined()
  expect(existingSession('Q-learning/n.ipynb')).toBe(session)
  expect(session.saver.path).toBe('Q-learning/n.ipynb')
  expect(isBusy('skylab:RL/')).toBe(false)
  expect(isBusy('skylab:Q-learning/n.ipynb')).toBe(true)
  closeNotebookSessions('Q-learning')
  expect(existingSession('Q-learning/n.ipynb')).toBeUndefined()
  expect(isBusy('skylab:')).toBe(false)
  expect(shutdown).toHaveBeenCalledWith('k1')
})

it('reviews an Autonomous answer’s changes once it ends: Revert all puts them all back', async () => {
  vi.mocked(api.readSkylabNote).mockResolvedValue({
    path: 'RL/n.ipynb',
    content: notebookJson('a = 1', 'b = 2'),
    version: '1',
  })
  const session = notebookSession('RL/n.ipynb')
  await session.open(() => {})
  const [first, second] = session.cells
  const end = session.beginNovaAnswer()
  const cells = session.autonomousCells
  cells.replace(first.id, 'a = 10')
  const added = cells.insertAfter(second.id, 'c = 3')
  cells.novaRun(second.id, { type: 'start' })
  cells.novaRun(second.id, {
    type: 'output',
    output: { output_type: 'stream', name: 'stdout', text: 'ran\n' },
  })
  cells.novaRun(second.id, { type: 'done' })
  // The review waits for the answer to end.
  expect(session.snapshot().novaAnswering).toBe(true)
  expect(isBusy('skylab:RL/n.ipynb')).toBe(true)
  end()
  expect(isBusy('skylab:RL/n.ipynb')).toBe(false)
  expect(session.snapshot().novaChanged).toEqual([first.id, added, second.id])
  session.revertAll()
  expect(session.cells.map((cell) => [cell.source, cell.outputs.length])).toEqual([
    ['a = 1', 0],
    ['b = 2', 0],
  ])
  expect(session.snapshot().novaChanged).toEqual([])
  // The kernel can't be put back: the notebook says so.
  expect(session.snapshot().kernelAhead).toBe(true)
  // Revert all is one step Undo takes back.
  session.travel('undo')
  expect(session.cells.map((cell) => cell.source)).toEqual(['a = 10', 'b = 2', 'c = 3'])
})

it('keeps an answer’s changes on Keep all, and doesn’t review accepted proposals', async () => {
  const session = notebookSession('RL/n.ipynb')
  await session.open(() => {})
  const [cell] = session.cells
  // Accepting a proposal (Accept edits) goes through novaCells: no review.
  session.novaCells.replace(cell.id, 'accepted()')
  expect(session.snapshot().novaChanged).toEqual([])
  session.beginNovaAnswer()()
  session.autonomousCells.replace(cell.id, 'nova()')
  expect(session.snapshot().novaChanged).toEqual([cell.id])
  session.keepAll()
  expect(session.snapshot().novaChanged).toEqual([])
  expect(session.cells[0].source).toBe('nova()')
  expect(session.snapshot().kernelAhead).toBe(false)
})
