// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Asking Nova from Skylab — the file as it stands, the cell in focus, a tag naming the
 *   file and that cell; nothing asked with no file on screen; the tag's label and filter key; and
 *   an answer's labelled changes proposed in the file, each as soon as it is written.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { afterEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import workspace from '../../src/store/workspace'
import transcript from '../../src/store/transcript'
import explorations from '../../src/store/explorations'
import { placePhrase, skylabTag, tagLabel } from '../../src/store/chats'
import { tagKey } from '../../src/assistant/TagFilter'
import { applyNovaEdit, askSkylab, showNovaRun } from '../../src/skylab/useSkylabView'
import { showFile } from '../../src/skylab/onScreen'
import { isBusy } from '../../src/tools/busy'
import { forgetNotebookSessions, notebookSession } from '../../src/skylab/notebook/session'
import { clearProposals, pendingIn, reject } from '../../src/skylab/proposals'
import { reloadRunSettingsForTest, setRunSettings } from '../../src/skylab/runSettings'
import { fakeCells, fakeNote } from './notebook/fakeCells'

let hide: () => void = () => {}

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

afterEach(() => {
  hide()
  forgetNotebookSessions()
  clearProposals()
  vi.restoreAllMocks()
  localStorage.clear()
  reloadRunSettingsForTest()
})

it('sends the file as it stands, with the cell in focus, tagged with both', async () => {
  const stream = vi.spyOn(api, 'streamAskSkylab').mockResolvedValue()
  hide = showFile({
    path: 'RL/Atari/try it.ipynb',
    content: () => '{"cells": []}',
    focus: () => ({ id: 'c7', index: 2 }),
  })
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  await store.dispatch(askSkylab({ threadId: '', question: 'why?', provider: 's2' }))
  expect(stream).toHaveBeenCalledTimes(1)
  expect(stream.mock.calls[0][0]).toMatchObject({
    question: 'why?',
    file: 'RL/Atari/try it.ipynb',
    content: '{"cells": []}',
    focus: 2,
  })
  const turns = Object.values(store.getState().transcript.byKey).flatMap(
    (conversation) => conversation.chat,
  )
  expect(turns[0].tag).toEqual({
    threadId: '',
    title: 'try it',
    tool: 'skylab',
    path: 'RL/Atari/try it.ipynb',
    cellId: 'c7',
  })
})

it('asks nothing with no file on screen', async () => {
  const stream = vi.spyOn(api, 'streamAskSkylab').mockResolvedValue()
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  await store.dispatch(askSkylab({ threadId: '', question: 'why?', provider: 's2' }))
  expect(stream).not.toHaveBeenCalled()
})

it('labels a Skylab question with its file, and filters by file', () => {
  const tag = skylabTag('RL/Atari/notes.md')
  expect(tagLabel(undefined, tag)).toBe('notes › Skylab')
  expect(placePhrase(undefined, tag)).toBe('notes in Skylab')
  expect(tagKey(tag)).toBe('skylab:RL/Atari/notes.md')
  expect(tagKey(skylabTag('Other/notes.md'))).not.toBe(tagKey(tag))
})

const ANSWER = [
  'Cell 1 becomes:',
  '```python cell=1',
  'a = 2',
  '```',
  'Why, after cell 1:',
  '```markdown new after=1',
  '## Doubling a',
  '```',
  '```python new',
  'print(a)',
  '```',
  'Unlabelled, left to its buttons:',
  '```python',
  'b = 3',
  '```',
].join('\n')

it('proposes a finished answer’s labelled changes, changing nothing yet', async () => {
  vi.spyOn(api, 'streamAskSkylab').mockImplementation(async (_body, handlers) => {
    handlers.onToken?.(ANSWER)
  })
  const { cells, sources } = fakeCells('a = 1')
  hide = showFile({
    path: 'n.ipynb',
    content: () => '{}',
    focus: () => ({ id: 'c1', index: 0 }),
    cells,
  })
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  await store.dispatch(askSkylab({ threadId: '', question: 'fix it', provider: 's2' }))
  expect(sources()).toEqual(['a = 1'])
  expect(pendingIn('n.ipynb').map((proposal) => [proposal.code, proposal.change])).toEqual([
    ['a = 2', { kind: 'cell', cellId: 'c1' }],
    ['## Doubling a', { kind: 'new-cell', afterId: 'c1', cellType: 'markdown' }],
    // A bare `new` goes at the end, not under the cell in focus.
    ['print(a)', { kind: 'new-cell', afterId: null, cellType: 'code' }],
  ])
})

it('proposes each block the moment its fence closes, while Nova is still writing', async () => {
  const { cells } = fakeCells('a = 1')
  hide = showFile({ path: 'n2.ipynb', content: () => '{}', cells })
  const seen: string[][] = []
  vi.spyOn(api, 'streamAskSkylab').mockImplementation(async (_body, handlers) => {
    const tokens = [
      'Here:\n```python new\nprint(',
      '1)\n',
      '```\nAnd:\n',
      '```python new\nprint(2)\n```\n',
    ]
    for (const token of tokens) {
      handlers.onToken?.(token)
      seen.push(pendingIn('n2.ipynb').map((proposal) => proposal.code))
      // The reader turns the first down as soon as it shows.
      if (seen.length === 3) reject(pendingIn('n2.ipynb')[0].id)
    }
    handlers.onError?.('The model stopped.')
  })
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  await store.dispatch(askSkylab({ threadId: '', question: 'again', provider: 's2' }))
  // Nothing mid-block; the first once closed; then (rejected, never again) the second.
  expect(seen).toEqual([[], [], ['print(1)'], ['print(2)']])
  // A block written before the answer failed stays proposed: Accept is still the reader's.
  expect(pendingIn('n2.ipynb').map((proposal) => proposal.code)).toEqual(['print(2)'])
})

it('proposes a note’s labelled Markdown', async () => {
  vi.spyOn(api, 'streamAskSkylab').mockImplementation(async (_body, handlers) => {
    handlers.onToken?.(
      'Added:\n\n```markdown append\n## Critics\n```\n\n```markdown\nunlabelled\n```\n',
    )
  })
  const { note, text } = fakeNote('# SAC')
  hide = showFile({ path: 'sac.md', content: note.text, note })
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  await store.dispatch(askSkylab({ threadId: '', question: 'document it', provider: 's2' }))
  expect(text()).toBe('# SAC')
  expect(pendingIn('sac.md').map((proposal) => proposal.code)).toEqual(['## Critics'])
})

it('makes an Autonomous edit in the notebook at once, in order, by number, on screen or not', async () => {
  // The notebook's session, not the view, takes Nova's edits (stage 5): this
  // one isn't on screen at all.
  vi.spyOn(api, 'readSkylabNote').mockResolvedValue({
    path: 'RL/n.ipynb',
    content: notebookJson('a = 1', 'print(a)'),
    version: '1',
  })
  vi.spyOn(api, 'saveSkylabNote').mockResolvedValue({
    path: 'RL/n.ipynb',
    content: '',
    version: '2',
  })
  const session = notebookSession('RL/n.ipynb')
  await session.open(() => {})
  const sources = () => session.cells.map((cell) => cell.source)
  // Cell 2 rewritten, then an explanation added after cell 1 and code after
  // it: each number is the cell's after the edit before it.
  applyNovaEdit('RL/n.ipynb', {
    operation: 'write',
    cell: 2,
    cell_type: 'code',
    source: 'print(a * 2)',
  })
  applyNovaEdit('RL/n.ipynb', {
    operation: 'insert',
    cell: 2,
    cell_type: 'markdown',
    source: '## Why',
  })
  applyNovaEdit('RL/n.ipynb', { operation: 'insert', cell: 3, cell_type: 'code', source: 'b = a' })
  expect(sources()).toEqual(['a = 1', '## Why', 'b = a', 'print(a * 2)'])
  expect(session.cells.map((cell) => cell.type)).toEqual(['code', 'markdown', 'code', 'code'])
  // Never a proposal.
  expect(pendingIn('RL/n.ipynb')).toEqual([])
  // Another notebook's edit isn't made in this one.
  applyNovaEdit('RL/other.ipynb', { operation: 'write', cell: 1, cell_type: 'code', source: 'x' })
  expect(sources()[0]).toBe('a = 1')
})

it('lands Nova’s edits and runs by id, though the reader added cells meanwhile', async () => {
  vi.spyOn(api, 'readSkylabNote').mockResolvedValue({
    path: 'RL/n.ipynb',
    content: notebookJson('a = 1', 'b = 2'),
    version: '1',
  })
  vi.spyOn(api, 'saveSkylabNote').mockResolvedValue({
    path: 'RL/n.ipynb',
    content: '',
    version: '2',
  })
  const session = notebookSession('RL/n.ipynb')
  await session.open(() => {})
  const [first, second] = session.cells.map((cell) => cell.id)
  // The reader adds a cell at the top: Nova's numbers are now one off.
  session.novaCells.insertFirst('# mine')
  applyNovaEdit('RL/n.ipynb', {
    operation: 'write',
    cell: 2,
    cell_id: second,
    cell_type: 'code',
    source: 'b = 3',
  })
  applyNovaEdit('RL/n.ipynb', {
    operation: 'insert',
    cell: 2,
    cell_id: 'nova1',
    after_id: first,
    cell_type: 'code',
    source: 'c = 4',
  })
  expect(session.cells.map((cell) => [cell.id === 'nova1', cell.source])).toEqual([
    [false, '# mine'],
    [false, 'a = 1'],
    [true, 'c = 4'],
    [false, 'b = 3'],
  ])
  // A run of the new cell finds it by the id the server gave it.
  showNovaRun('RL/n.ipynb', { cell: 2, cell_id: 'nova1', event: { type: 'start' } }, new Map())
  expect(session.snapshot().running).toBe('nova1')
})

it('puts Nova’s first cell into an empty notebook (after=0)', async () => {
  vi.spyOn(api, 'readSkylabNote').mockResolvedValue({
    path: 'RL/new.ipynb',
    content: notebookJson(),
    version: '1',
  })
  vi.spyOn(api, 'saveSkylabNote').mockResolvedValue({
    path: 'RL/new.ipynb',
    content: '',
    version: '2',
  })
  const session = notebookSession('RL/new.ipynb')
  await session.open(() => {})
  applyNovaEdit('RL/new.ipynb', {
    operation: 'insert',
    cell: 1,
    cell_type: 'code',
    source: 'import gym',
  })
  applyNovaEdit('RL/new.ipynb', {
    operation: 'insert',
    cell: 1,
    cell_type: 'markdown',
    source: '# Title',
  })
  expect(session.cells.map((cell) => cell.source)).toEqual(['# Title', 'import gym'])
})

it('holds the notebook running for a whole Autonomous answer, not an Accept edits one', async () => {
  // Nothing spun while Nova searched and wrote, only while a cell ran
  // (Patrick, at review).
  let busyDuring = false
  vi.spyOn(api, 'streamAskSkylab').mockImplementation(async () => {
    busyDuring = isBusy('skylab:n.ipynb')
  })
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  // The notebook's session holds the answer (its editor made it).
  notebookSession('n.ipynb')
  hide = showFile({ path: 'n.ipynb', content: () => '', cells: fakeCells('a = 1').cells })
  await store.dispatch(askSkylab({ threadId: '', question: 'q', provider: 's2' }))
  expect(busyDuring).toBe(false)
  setRunSettings({ mode: 'autonomous' })
  await store.dispatch(askSkylab({ threadId: '', question: 'q', provider: 's2' }))
  expect(busyDuring).toBe(true)
  expect(isBusy('skylab:')).toBe(false)
})

it('sends the kernel’s leave and the budget only for a notebook in Autonomous', async () => {
  const stream = vi.spyOn(api, 'streamAskSkylab').mockResolvedValue()
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  const fake = fakeCells('a = 1')
  hide = showFile({ path: 'n.ipynb', content: () => '', cells: fake.cells, kernel: () => 'k1' })
  await store.dispatch(askSkylab({ threadId: '', question: 'run it', provider: 's2' }))
  expect(stream.mock.calls[0][0]).toMatchObject({ runMode: 'ask', budget: undefined })
  setRunSettings({ mode: 'autonomous', budget: { runs: 7 } })
  await store.dispatch(askSkylab({ threadId: '', question: 'run it', provider: 's2' }))
  expect(stream.mock.calls[1][0]).toMatchObject({
    runMode: 'autonomous',
    kernel: 'k1',
    budget: { runs: 7, attempts: 3, minutes: 10 },
  })
  // A note has nothing to run, so it asks whatever the mode.
  hide()
  const { note } = fakeNote('# SAC')
  hide = showFile({ path: 'sac.md', content: note.text, note })
  await store.dispatch(askSkylab({ threadId: '', question: 'why?', provider: 's2' }))
  expect(stream.mock.calls[2][0]).toMatchObject({ runMode: 'ask', budget: undefined })
})
