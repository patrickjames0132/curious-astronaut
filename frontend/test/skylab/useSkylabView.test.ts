// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Asking Nova from Skylab — the file as it stands, the cell in focus, a tag naming the
 *   file and that cell; nothing asked with no file on screen; the tag's label and filter key; and
 *   the Automatic setting making a finished answer's edits (never a failed one's, never under Ask).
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
import { askSkylab } from '../../src/skylab/useSkylabView'
import { showFile } from '../../src/skylab/onScreen'
import { appliedFor } from '../../src/skylab/notebook/novaEdits'
import { fakeCells, fakeNote } from './notebook/fakeCells'

let hide: () => void = () => {}

afterEach(() => {
  hide()
  vi.restoreAllMocks()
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

/**
 * Settings that say how Nova's code reaches a notebook.
 *
 * @param mode The `skylab.nova_edits` setting.
 * @returns What `getSettings` resolves to.
 */
function settingsWith(mode: 'ask' | 'auto') {
  return { config: { skylab: { open_with: [], nova_edits: mode } } } as unknown as Awaited<
    ReturnType<typeof api.getSettings>
  >
}

const ANSWER =
  'Cell 1 becomes:\n\n```python cell=1\na = 2\n```\n\nThen a new cell:\n\n```python new\nprint(a)\n```\n'

it('makes a finished answer’s edits under the Automatic setting, each with an Undo', async () => {
  vi.spyOn(api, 'getSettings').mockResolvedValue(settingsWith('auto'))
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
  await vi.waitFor(() => expect(sources()).toEqual(['a = 2', 'print(a)']))
  expect(appliedFor('n.ipynb', 'a = 2')?.label).toBe('Cell 1 replaced.')
  expect(appliedFor('n.ipynb', 'print(a)')?.label).toBe('Inserted as cell 2.')
})

it('leaves the notebook alone under Ask first, or when the answer fails', async () => {
  const settings = vi.spyOn(api, 'getSettings').mockResolvedValue(settingsWith('ask'))
  const stream = vi.spyOn(api, 'streamAskSkylab').mockImplementation(async (_body, handlers) => {
    handlers.onToken?.(ANSWER)
  })
  const { cells, sources } = fakeCells('a = 1')
  hide = showFile({ path: 'n2.ipynb', content: () => '{}', cells })
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  await store.dispatch(askSkylab({ threadId: '', question: 'fix it', provider: 's2' }))
  await vi.waitFor(() => expect(settings).toHaveBeenCalled())
  expect(sources()).toEqual(['a = 1'])

  settings.mockResolvedValue(settingsWith('auto'))
  settings.mockClear()
  stream.mockImplementation(async (_body, handlers) => {
    handlers.onToken?.(ANSWER)
    handlers.onError?.('The model stopped.')
  })
  await store.dispatch(askSkylab({ threadId: '', question: 'again', provider: 's2' }))
  expect(settings).not.toHaveBeenCalled()
  expect(sources()).toEqual(['a = 1'])
})

it('adds a finished answer’s labelled Markdown to the note under Automatic', async () => {
  vi.spyOn(api, 'getSettings').mockResolvedValue(settingsWith('auto'))
  vi.spyOn(api, 'streamAskSkylab').mockImplementation(async (_body, handlers) => {
    handlers.onToken?.(
      'Added:\n\n```markdown append\n## Critics\n```\n\n```markdown\nunlabelled\n```\n',
    )
  })
  const { note, text } = fakeNote('# SAC')
  hide = showFile({ path: 'sac.md', content: note.text, note })
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  await store.dispatch(askSkylab({ threadId: '', question: 'document it', provider: 's2' }))
  await vi.waitFor(() => expect(text()).toBe('# SAC\n\n## Critics\n'))
  expect(appliedFor('sac.md', '## Critics')?.label).toBe('Added to the note.')
})
