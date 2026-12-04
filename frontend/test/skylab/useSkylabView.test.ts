// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Asking Nova from Skylab — the file as it stands, the cell in focus, a tag naming the
 *   file and that cell; nothing asked with no file on screen; and the tag's label and filter key.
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
