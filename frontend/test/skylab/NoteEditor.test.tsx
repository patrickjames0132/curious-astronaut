// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: One Skylab note — loads into CodeMirror, previews with KaTeX, saves after the
 *   typing stops, and never clobbers a change made on disk: the conflict banner and its two
 *   answers, and the save that goes on the way out.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import type { ReactElement } from 'react'
import { Provider } from 'react-redux'
import explorations from '../../src/store/explorations'
import transcript from '../../src/store/transcript'
import workspace from '../../src/store/workspace'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { EditorView } from '@codemirror/view'
import { afterEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import { SkylabConflict, SkylabRequestError } from '../../src/api'
import NoteEditor, { SAVE_DELAY_MS } from '../../src/skylab/NoteEditor'
import { fileOnScreen } from '../../src/skylab/onScreen'
import { clearProposals, propose } from '../../src/skylab/proposals'

/** Versions as the server sends them: nanosecond times, 19 digits, as strings.
 *  As numbers they were rounded past 2^53 and every save was a false conflict. */
const READ = '1796266771493388715'
const SAVED = '1796266771493388999'
const ON_DISK = '1796266771493389123'

it('sends back the exact version it read, digit for digit, and the one it saved next', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const save = vi
    .spyOn(api, 'saveSkylabNote')
    .mockResolvedValue({ path: 'n.md', content: 'x', version: SAVED })
  await open('')
  type('a')
  await act(async () => {
    vi.advanceTimersByTime(SAVE_DELAY_MS + 10)
  })
  expect(save).toHaveBeenLastCalledWith('n.md', 'a', READ)
  type('b')
  await act(async () => {
    vi.advanceTimersByTime(SAVE_DELAY_MS + 10)
  })
  expect(save).toHaveBeenLastCalledWith('n.md', 'ab', SAVED)
})

/**
 * Wrap in a store: a note's Markdown can open its paper's Reader (v9.21.0).
 *
 * @param ui The editor.
 * @returns It, inside a store.
 */
function inStore(ui: ReactElement) {
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  return <Provider store={store}>{ui}</Provider>
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

/**
 * Type into the mounted editor as the reader would, through CodeMirror itself.
 *
 * @param text What to insert at the end.
 */
function type(text: string) {
  const dom = document.querySelector('.cm-editor') as HTMLElement
  const view = EditorView.findFromDOM(dom)!
  act(() => {
    view.dispatch({ changes: { from: view.state.doc.length, insert: text } })
  })
}

/**
 * Mount a note whose read returns the given text.
 *
 * @param content The note's text on disk.
 * @param preview Whether the preview shows.
 * @returns The read spy.
 */
async function open(content: string, preview = true) {
  const read = vi
    .spyOn(api, 'readSkylabNote')
    .mockResolvedValue({ path: 'n.md', content, version: READ })
  const view = render(inStore(<NoteEditor path="n.md" preview={preview} onMissing={() => {}} />))
  await waitFor(() => expect(document.querySelector('.cm-editor')).toBeTruthy())
  return { read, view }
}

it('loads the note and previews its math', async () => {
  await open('# Title\n\nEnergy is $E=mc^2$.')
  expect(screen.getByRole('status').textContent).toBe('Saved')
  const preview = screen.getByLabelText('Preview')
  expect(preview.querySelector('h1')?.textContent).toBe('Title')
  expect(preview.querySelector('.katex')).toBeTruthy()
})

it('saves a moment after the typing stops, naming the time it read', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const save = vi
    .spyOn(api, 'saveSkylabNote')
    .mockResolvedValue({ path: 'n.md', content: 'hi there', version: SAVED })
  await open('hi')
  type(' there')
  expect(screen.getByRole('status').textContent).toBe('Editing…')
  expect(save).not.toHaveBeenCalled()
  await act(async () => {
    vi.advanceTimersByTime(SAVE_DELAY_MS + 10)
  })
  expect(save).toHaveBeenCalledWith('n.md', 'hi there', READ)
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Saved'))
})

it('asks before overwriting a change made on disk, and keeps mine on request', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const save = vi
    .spyOn(api, 'saveSkylabNote')
    .mockRejectedValueOnce(new SkylabConflict('changed', ON_DISK))
    .mockResolvedValue({ path: 'n.md', content: 'mine!', version: SAVED })
  await open('mine')
  type('!')
  await act(async () => {
    vi.advanceTimersByTime(SAVE_DELAY_MS + 10)
  })
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toBe('Changed on disk')

  fireEvent.click(screen.getByRole('button', { name: 'Keep this version' }))
  await waitFor(() => expect(save).toHaveBeenLastCalledWith('n.md', 'mine!', ON_DISK))
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
})

it('loads the version on disk when asked, instead of saving', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const save = vi
    .spyOn(api, 'saveSkylabNote')
    .mockRejectedValueOnce(new SkylabConflict('changed', ON_DISK))
  const { read } = await open('mine')
  type('!')
  await act(async () => {
    vi.advanceTimersByTime(SAVE_DELAY_MS + 10)
  })
  await screen.findByRole('alert')
  read.mockResolvedValue({ path: 'n.md', content: 'theirs', version: ON_DISK })
  fireEvent.click(screen.getByRole('button', { name: 'Load the one on disk' }))
  await waitFor(() => expect(document.querySelector('.cm-content')?.textContent).toBe('theirs'))
  await act(async () => {
    vi.advanceTimersByTime(SAVE_DELAY_MS * 3)
  })
  expect(save).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('status').textContent).toBe('Saved')
})

it('sends a waiting save when the note is closed', async () => {
  const save = vi
    .spyOn(api, 'saveSkylabNote')
    .mockResolvedValue({ path: 'n.md', content: 'x', version: SAVED })
  const { view } = await open('')
  type('unsaved words')
  view.unmount()
  expect(save).toHaveBeenCalledWith('n.md', 'unsaved words', READ)
})

it('tells Skylab when the note is gone', async () => {
  vi.spyOn(api, 'readSkylabNote').mockRejectedValue(new SkylabRequestError('gone', 404))
  const onMissing = vi.fn()
  render(inStore(<NoteEditor path="gone.md" preview={false} onMissing={onMissing} />))
  await waitFor(() => expect(onMissing).toHaveBeenCalled())
})

it('takes Nova’s change to the note as an edit, and saves it', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const save = vi
    .spyOn(api, 'saveSkylabNote')
    .mockResolvedValue({ path: 'n.md', content: '# SAC\n\n## Critics\n', version: SAVED })
  await open('# SAC')
  const note = fileOnScreen()!.note!
  expect(note.text()).toBe('# SAC')
  act(() => note.write('# SAC\n\n## Critics\n'))
  expect(fileOnScreen()!.content()).toBe('# SAC\n\n## Critics\n')
  await act(async () => {
    vi.advanceTimersByTime(SAVE_DELAY_MS + 10)
  })
  expect(save).toHaveBeenLastCalledWith('n.md', '# SAC\n\n## Critics\n', READ)
})

it('shows Nova’s proposal in place of the note, and writes it only on Accept', async () => {
  await open('# SAC')
  act(() => {
    propose('n.md', '## Critics', { kind: 'note', mode: 'append' })
  })
  const proposal = screen.getByRole('group', { name: 'Nova suggests adding to this note' })
  const added = [...proposal.querySelectorAll('.proposal-added')].map((line) => [
    line.querySelector('.proposal-mark')!.textContent,
    line.querySelector('.proposal-text')!.textContent,
  ])
  // The mark in its margin, the text in its own column.
  expect(added).toContainEqual(['+', '## Critics\n'])
  expect(
    document.querySelector<HTMLElement>('.skylab-note-edit:not(.skylab-note-proposal)')!.hidden,
  ).toBe(true)
  expect(fileOnScreen()!.note!.text()).toBe('# SAC')
  fireEvent.click(within(proposal).getByRole('button', { name: 'Accept' }))
  expect(fileOnScreen()!.note!.text()).toBe('# SAC\n\n## Critics\n')
  expect(screen.queryByRole('group', { name: /Nova suggests/ })).toBeNull()
  clearProposals()
})

it('undoes and redoes from the bar, the buttons on only when there is a step', async () => {
  await open('# SAC')
  const undoButton = screen.getByRole('button', { name: 'Undo' })
  const redoButton = screen.getByRole('button', { name: 'Redo' })
  expect(undoButton.hasAttribute('disabled')).toBe(true)
  expect(redoButton.hasAttribute('disabled')).toBe(true)
  type('\n\nCritics')
  expect(fileOnScreen()!.content()).toBe('# SAC\n\nCritics')
  fireEvent.click(undoButton)
  expect(fileOnScreen()!.content()).toBe('# SAC')
  expect(undoButton.hasAttribute('disabled')).toBe(true)
  fireEvent.click(redoButton)
  expect(fileOnScreen()!.content()).toBe('# SAC\n\nCritics')
  expect(redoButton.hasAttribute('disabled')).toBe(true)
})
