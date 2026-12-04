// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Skylab view — opening at a paper's folder, the tree's actions, Delete
 *   (to the Trash, at once), and closing. The note editor is stubbed; it has its own tests.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { setOpening } from '../../src/skylab/readerTrip'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { SkylabTree } from '../../src/api'

vi.mock('../../src/skylab/NoteEditor', () => ({
  default: ({ path }: { path: string }) => <div data-testid="editor">{path}</div>,
}))

const { default: Skylab } = await import('../../src/skylab/Skylab')
const { SPRING_OPEN_MS } = await import('../../src/skylab/FileTree')

const TREE: SkylabTree = {
  root: '~/Documents/Skylab',
  truncated: false,
  entries: [
    {
      name: 'Deep RL',
      path: 'Deep RL',
      kind: 'folder',
      children: [
        {
          name: 'Playing Atari',
          path: 'Deep RL/Playing Atari',
          kind: 'folder',
          children: [{ name: 'notes.md', path: 'Deep RL/Playing Atari/notes.md', kind: 'note' }],
        },
      ],
    },
    { name: 'scratch.png', path: 'scratch.png', kind: 'file' },
  ],
}

beforeEach(() => {
  vi.spyOn(api, 'fetchSkylabTree').mockResolvedValue(TREE)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('opens at a paper’s folder, unfolded down to it, and shows where the files are', async () => {
  render(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />)
  expect(await screen.findByText('~/Documents/Skylab')).toBeTruthy()
  // The note inside the paper's folder is visible because its folders unfolded.
  expect(screen.getByRole('button', { name: /^notes$/ })).toBeTruthy()
  expect(screen.getByText('Nothing open in Playing Atari yet.')).toBeTruthy()
})

it('opens a note, and lists other files without opening them', async () => {
  render(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />)
  fireEvent.click(await screen.findByRole('button', { name: /^notes$/ }))
  expect(screen.getByTestId('editor').textContent).toBe('Deep RL/Playing Atari/notes.md')
  expect((screen.getByRole('button', { name: 'scratch.png' }) as HTMLButtonElement).disabled).toBe(
    true,
  )
})

it('closes the open note when it is clicked again, back to its folder’s page', async () => {
  render(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />)
  const note = await screen.findByRole('button', { name: /^notes$/ })
  fireEvent.click(note)
  expect(screen.getByTestId('editor')).toBeTruthy()
  expect(note.title).toBe('Close notes.md')
  fireEvent.click(note)
  expect(screen.queryByTestId('editor')).toBeNull()
  expect(screen.getByText('Nothing open in Playing Atari yet.')).toBeTruthy()
})

it('offers Preview only while a note is open', async () => {
  render(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />)
  const note = await screen.findByRole('button', { name: /^notes$/ })
  const preview = () =>
    [...document.querySelectorAll<HTMLButtonElement>('.skylab-head-actions button')].find(
      (button) => button.textContent === 'Preview',
    )!
  expect(preview().hidden).toBe(true)
  fireEvent.click(note)
  expect(preview().hidden).toBe(false)
})

it('says in its header when a place link is opening its paper', async () => {
  render(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />)
  await screen.findByText('~/Documents/Skylab')
  act(() => setOpening('Playing Atari'))
  expect(screen.getByRole('status', { name: '' }).textContent).toContain(
    'Opening Playing Atari in the Reader…',
  )
  act(() => setOpening(null))
  expect(screen.queryByText(/Opening Playing Atari/)).toBeNull()
})

it('closes the open note when a folder is clicked', async () => {
  render(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />)
  fireEvent.click(await screen.findByRole('button', { name: /^notes$/ }))
  fireEvent.click(screen.getByRole('button', { name: /^Deep RL$/ }))
  expect(screen.queryByTestId('editor')).toBeNull()
  expect(screen.getByText('Nothing open in Deep RL yet.')).toBeTruthy()
})

it('says just “+ New Note”, with the folder in its tooltip', async () => {
  render(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />)
  const start = await screen.findByRole('button', { name: '+ New Note' })
  expect(start.title).toBe('New note in Playing Atari')
})

it('starts a note in the selected folder and names it first', async () => {
  const create = vi.spyOn(api, 'createSkylabNote').mockResolvedValue({
    path: 'Deep RL/Playing Atari/Untitled.md',
    content: '',
    version: '1796266771493388715',
  })
  render(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />)
  await screen.findByText('~/Documents/Skylab')
  fireEvent.click(screen.getByRole('button', { name: '+ Note' }))
  await waitFor(() => expect(create).toHaveBeenCalledWith('Deep RL/Playing Atari'))
  expect(screen.getByTestId('editor').textContent).toBe('Deep RL/Playing Atari/Untitled.md')
})

it('deletes from the row’s menu at once, to the Trash, as the rail does', async () => {
  const trash = vi.spyOn(api, 'trashSkylabEntry').mockResolvedValue({ trashed: true })
  render(<Skylab at="" atSeq={1} onClose={() => {}} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Options for scratch.png' }))
  const remove = screen.getByRole('menuitem', { name: /Delete/ })
  expect(remove.title).toMatch(/system Trash/)
  fireEvent.click(remove)
  await waitFor(() => expect(trash).toHaveBeenCalledWith('scratch.png'))
  expect(screen.queryByRole('menu')).toBeNull()
})

/**
 * The row element (the draggable div) holding a row's button.
 *
 * @param name The row's accessible name.
 * @returns The row.
 */
function rowOf(name: RegExp) {
  return screen.getByRole('button', { name }).closest('.skylab-row') as HTMLElement
}

it('drags a note into another folder, the open note following it', async () => {
  const move = vi.spyOn(api, 'moveSkylabEntry').mockResolvedValue({ path: 'Deep RL/notes.md' })
  render(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />)
  fireEvent.click(await screen.findByRole('button', { name: /^notes$/ }))
  const note = rowOf(/^notes$/)
  const folder = rowOf(/^Deep RL$/)

  fireEvent.dragStart(note)
  expect(note.className).toContain('dragging')
  fireEvent.dragOver(folder)
  expect(folder.className).toContain('drop-target')
  fireEvent.drop(folder)

  await waitFor(() =>
    expect(move).toHaveBeenCalledWith('Deep RL/Playing Atari/notes.md', 'Deep RL'),
  )
  await waitFor(() => expect(screen.getByTestId('editor').textContent).toBe('Deep RL/notes.md'))
})

it('never offers a folder to itself, or a row to the folder it is already in', async () => {
  const move = vi.spyOn(api, 'moveSkylabEntry')
  render(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />)
  await screen.findByRole('button', { name: /^notes$/ })
  const outer = rowOf(/^Deep RL$/)
  const inner = rowOf(/^Playing Atari$/)

  fireEvent.dragStart(outer)
  fireEvent.dragOver(inner)
  expect(inner.className).not.toContain('drop-target')
  fireEvent.drop(inner)
  fireEvent.dragEnd(outer)

  fireEvent.dragStart(inner)
  fireEvent.dragOver(outer)
  expect(outer.className).not.toContain('drop-target')
  fireEvent.drop(outer)
  expect(move).not.toHaveBeenCalled()
})

it('drops on empty space to move something to the top', async () => {
  const move = vi.spyOn(api, 'moveSkylabEntry').mockResolvedValue({ path: 'Playing Atari' })
  render(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />)
  await screen.findByRole('button', { name: /^notes$/ })
  const tree = document.querySelector('.skylab-tree') as HTMLElement
  fireEvent.dragStart(rowOf(/^Playing Atari$/))
  fireEvent.dragOver(tree)
  expect(tree.className).toContain('drop-target')
  fireEvent.drop(tree)
  await waitFor(() => expect(move).toHaveBeenCalledWith('Deep RL/Playing Atari', ''))
})

it('springs a closed folder open when a drag holds over it', async () => {
  render(<Skylab at="" atSeq={1} onClose={() => {}} />)
  const folder = await screen.findByRole('button', { name: /^Deep RL$/ })
  expect(folder.getAttribute('aria-expanded')).toBe('false')
  vi.useFakeTimers()
  try {
    fireEvent.dragStart(rowOf(/^scratch\.png$/))
    fireEvent.dragOver(rowOf(/^Deep RL$/))
    act(() => {
      vi.advanceTimersByTime(SPRING_OPEN_MS + 10)
    })
    expect(screen.getByRole('button', { name: /^Deep RL$/ }).getAttribute('aria-expanded')).toBe(
      'true',
    )
  } finally {
    vi.useRealTimers()
  }
})

it('renames a folder and keeps the open note inside it', async () => {
  vi.spyOn(api, 'renameSkylabEntry').mockResolvedValue({ path: 'Reinforcement' })
  render(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />)
  fireEvent.click(await screen.findByRole('button', { name: /^notes$/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Options for Deep RL' }))
  fireEvent.click(screen.getByRole('menuitem', { name: /Rename/ }))
  const input = screen.getByRole('textbox', { name: 'Rename Deep RL' })
  fireEvent.change(input, { target: { value: 'Reinforcement' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  await waitFor(() =>
    expect(screen.getByTestId('editor').textContent).toBe('Reinforcement/Playing Atari/notes.md'),
  )
})

it('shows a refusal in the header', async () => {
  vi.spyOn(api, 'createSkylabFolder').mockRejectedValue(
    new Error('That folder isn’t there any more.'),
  )
  render(<Skylab at="" atSeq={1} onClose={() => {}} />)
  await screen.findByText('~/Documents/Skylab')
  fireEvent.click(screen.getByRole('button', { name: '+ Folder' }))
  expect((await screen.findByRole('alert')).textContent).toMatch(/isn’t there/)
})

it('closes', async () => {
  const onClose = vi.fn()
  render(<Skylab at="" atSeq={1} onClose={onClose} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Close Skylab' }))
  expect(onClose).toHaveBeenCalled()
})

it('folds the file tree with « and opens it again with », remembering it', async () => {
  localStorage.removeItem('ca.skylabTreeOpen')
  const view = render(<Skylab at="" atSeq={1} onClose={() => {}} />)
  await screen.findByText('~/Documents/Skylab')
  const panel = () => screen.getByRole('navigation', { name: 'Skylab files' })
  expect(panel().className).not.toContain('folded')

  fireEvent.click(screen.getByRole('button', { name: 'Hide the files' }))
  // One panel, narrowed to its strip; its contents out of reach while folded.
  expect(panel().className).toContain('folded')
  expect(panel().style.width).toBe('34px')
  expect(panel().querySelector('.skylab-side-inner')!.hasAttribute('inert')).toBe(true)
  expect(localStorage.getItem('ca.skylabTreeOpen')).toBe('0')

  // Remembered across a reopen of Skylab.
  view.unmount()
  render(<Skylab at="" atSeq={1} onClose={() => {}} />)
  await screen.findByText('~/Documents/Skylab')
  expect(panel().className).toContain('folded')
  fireEvent.click(screen.getByRole('button', { name: 'Show the files' }))
  expect(panel().className).not.toContain('folded')
  expect(localStorage.getItem('ca.skylabTreeOpen')).toBe('1')
})

it('keeps the new-item buttons named whether or not their words show', async () => {
  render(<Skylab at="" atSeq={1} onClose={() => {}} />)
  await screen.findByText('~/Documents/Skylab')
  for (const name of ['+ Note', '+ Notebook', '+ Folder'])
    expect(screen.getByRole('button', { name }).title).toMatch(/^New /)
})
