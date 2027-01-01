// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Skylab view — opening at a paper's folder, the tree's actions, Delete
 *   (to the Trash, at once), and closing. The note editor is stubbed; it has its own tests.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import type { ReactElement } from 'react'
import { Provider } from 'react-redux'
import explorations, { explorationOpened, newExploration } from '../../src/store/explorations'
import { clearProposals, pendingIn, propose } from '../../src/skylab/proposals'
import transcript from '../../src/store/transcript'
import workspace from '../../src/store/workspace'
import { setOpening } from '../../src/skylab/readerTrip'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import { forgetBusy, markBusy } from '../../src/tools/busy'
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

/**
 * Wrap in a store: Skylab moves the chats asked beside a file it moves (v9.21.0).
 *
 * @param ui Skylab.
 * @returns It, inside a store.
 */
function inStore(ui: ReactElement) {
  testStore = configureStore({ reducer: { workspace, transcript, explorations } })
  return <Provider store={testStore}>{ui}</Provider>
}

let testStore: ReturnType<typeof makeTestStore>
/** The store shape, for its type. */
const makeTestStore = () => configureStore({ reducer: { workspace, transcript, explorations } })

/**
 * Queries inside the file tree, apart from the header's breadcrumb, whose
 * folders share their names (v9.21.0).
 *
 * @returns The tree's queries.
 */
function inTree() {
  return within(document.querySelector('.skylab-side') as HTMLElement)
}

beforeEach(() => {
  vi.spyOn(api, 'fetchSkylabTree').mockResolvedValue(TREE)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  forgetBusy()
})

it('opens at a paper’s folder, unfolded down to it, and shows where the files are', async () => {
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  expect(await screen.findByText('~/Documents/Skylab')).toBeTruthy()
  // The note inside the paper's folder is visible because its folders unfolded.
  expect(screen.getByRole('button', { name: /^notes$/ })).toBeTruthy()
  expect(screen.getByText('Nothing open in Playing Atari yet.')).toBeTruthy()
})

it('has one Nova: the large one with nothing open, the astronaut over a note', async () => {
  const onAssistant = vi.fn()
  render(
    inStore(
      <Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} onAssistant={onAssistant}>
        <span>astronaut</span>
      </Skylab>,
    ),
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Open Nova' }))
  expect(onAssistant).toHaveBeenCalledWith()
  expect(screen.queryByText('astronaut')).toBeNull()
  fireEvent.click(await screen.findByRole('button', { name: /^notes$/ }))
  expect(await screen.findByText('astronaut')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Open Nova' })).toBeNull()
})

it('opens a note, and lists other files without opening them', async () => {
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  fireEvent.click(await screen.findByRole('button', { name: /^notes$/ }))
  expect(screen.getByTestId('editor').textContent).toBe('Deep RL/Playing Atari/notes.md')
  // Greyed, and a plain click leaves the note open (v9.54.0: not
  // `disabled`, so ⌘ and ⇧ can still pick it).
  const other = screen.getByRole('button', { name: 'scratch.png' })
  expect(other.getAttribute('aria-disabled')).toBe('true')
  fireEvent.click(other)
  expect(screen.getByTestId('editor').textContent).toBe('Deep RL/Playing Atari/notes.md')
})

it('closes the open note when it is clicked again, back to its folder’s page', async () => {
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  const note = await screen.findByRole('button', { name: /^notes$/ })
  fireEvent.click(note)
  expect(screen.getByTestId('editor')).toBeTruthy()
  expect(note.title).toBe('Close notes.md')
  fireEvent.click(note)
  expect(screen.queryByTestId('editor')).toBeNull()
  expect(screen.getByText('Nothing open in Playing Atari yet.')).toBeTruthy()
})

it('offers Preview only while a note is open', async () => {
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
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
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  await screen.findByText('~/Documents/Skylab')
  act(() => setOpening('Playing Atari'))
  expect(screen.getByRole('status', { name: '' }).textContent).toContain(
    'Opening Playing Atari in the Reader…',
  )
  act(() => setOpening(null))
  expect(screen.queryByText(/Opening Playing Atari/)).toBeNull()
})

it('closes the open note when a folder is clicked', async () => {
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  fireEvent.click(await screen.findByRole('button', { name: /^notes$/ }))
  fireEvent.click(inTree().getByRole('button', { name: /^Deep RL$/ }))
  expect(screen.queryByTestId('editor')).toBeNull()
  expect(screen.getByText('Nothing open in Deep RL yet.')).toBeTruthy()
})

it('says just “+ New Note”, with the folder in its tooltip', async () => {
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  const start = await screen.findByRole('button', { name: '+ New Note' })
  expect(start.title).toBe('New note in Playing Atari')
})

it('starts a note in the selected folder and names it first', async () => {
  const create = vi.spyOn(api, 'createSkylabNote').mockResolvedValue({
    path: 'Deep RL/Playing Atari/Untitled.md',
    content: '',
    version: '1796266771493388715',
  })
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  await screen.findByText('~/Documents/Skylab')
  fireEvent.click(screen.getByRole('button', { name: '+ New Note' }))
  await waitFor(() => expect(create).toHaveBeenCalledWith('Deep RL/Playing Atari'))
  expect(screen.getByTestId('editor').textContent).toBe('Deep RL/Playing Atari/Untitled.md')
})

it('deletes from the row’s menu at once, on the Jupyter server, as the rail does', async () => {
  const trash = vi.spyOn(api, 'trashSkylabEntry').mockResolvedValue({ trashed: true })
  render(inStore(<Skylab at="" atSeq={1} onClose={() => {}} />))
  fireEvent.click(await screen.findByRole('button', { name: 'Options for scratch.png' }))
  const remove = screen.getByRole('menuitem', { name: /Delete/ })
  expect(remove.title).toMatch(/on the Jupyter server/)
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
  return inTree().getByRole('button', { name }).closest('.skylab-row') as HTMLElement
}

it('drags a note into another folder, the open note following it', async () => {
  const move = vi.spyOn(api, 'moveSkylabEntry').mockResolvedValue({ path: 'Deep RL/notes.md' })
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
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

it('takes the chats asked beside a moved note, and its waiting changes, with it', async () => {
  vi.spyOn(api, 'moveSkylabEntry').mockResolvedValue({ path: 'Deep RL/notes.md' })
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  const record = newExploration('saved')
  record.threads[0].data.chat = [
    {
      role: 'user',
      text: '?',
      tag: { threadId: '', title: 'notes', tool: 'skylab', path: 'Deep RL/Playing Atari/notes.md' },
    },
  ]
  act(() => {
    testStore.dispatch(explorationOpened(record))
  })
  propose('Deep RL/Playing Atari/notes.md', '## More', { kind: 'note', mode: 'append' })
  fireEvent.click(await screen.findByRole('button', { name: /^notes$/ }))
  fireEvent.dragStart(rowOf(/^notes$/))
  fireEvent.dragOver(rowOf(/^Deep RL$/))
  fireEvent.drop(rowOf(/^Deep RL$/))

  await waitFor(() => expect(pendingIn('Deep RL/notes.md')).toHaveLength(1))
  const state = testStore.getState()
  const thread = state.explorations.byId[record.id].threads[0]
  expect(thread.data.chat[0].tag?.path).toBe('Deep RL/notes.md')
  expect(state.transcript.byKey[thread.id].chat[0].tag?.path).toBe('Deep RL/notes.md')
  clearProposals()
})

it('never offers a folder to itself, or a row to the folder it is already in', async () => {
  const move = vi.spyOn(api, 'moveSkylabEntry')
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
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
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  await screen.findByRole('button', { name: /^notes$/ })
  const tree = document.querySelector('.skylab-tree') as HTMLElement
  fireEvent.dragStart(rowOf(/^Playing Atari$/))
  fireEvent.dragOver(tree)
  expect(tree.className).toContain('drop-target')
  fireEvent.drop(tree)
  await waitFor(() => expect(move).toHaveBeenCalledWith('Deep RL/Playing Atari', ''))
})

it('springs a closed folder open when a drag holds over it', async () => {
  render(inStore(<Skylab at="" atSeq={1} onClose={() => {}} />))
  await screen.findByText('~/Documents/Skylab')
  const folder = inTree().getByRole('button', { name: /^Deep RL$/ })
  expect(folder.getAttribute('aria-expanded')).toBe('false')
  vi.useFakeTimers()
  try {
    fireEvent.dragStart(rowOf(/^scratch\.png$/))
    fireEvent.dragOver(rowOf(/^Deep RL$/))
    act(() => {
      vi.advanceTimersByTime(SPRING_OPEN_MS + 10)
    })
    expect(
      inTree()
        .getByRole('button', { name: /^Deep RL$/ })
        .getAttribute('aria-expanded'),
    ).toBe('true')
  } finally {
    vi.useRealTimers()
  }
})

it('renames a folder and keeps the open note inside it', async () => {
  vi.spyOn(api, 'renameSkylabEntry').mockResolvedValue({ path: 'Reinforcement' })
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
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
  render(inStore(<Skylab at="" atSeq={1} onClose={() => {}} />))
  await screen.findByText('~/Documents/Skylab')
  fireEvent.click(inTree().getByRole('button', { name: 'New in Deep RL' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'New folder' }))
  expect((await screen.findByRole('alert')).textContent).toMatch(/isn’t there/)
})

it('closes', async () => {
  const onClose = vi.fn()
  render(inStore(<Skylab at="" atSeq={1} onClose={onClose} />))
  fireEvent.click(await screen.findByRole('button', { name: 'Close Skylab' }))
  expect(onClose).toHaveBeenCalled()
})

it('folds the file tree with «, leaving » and a File Explorer folder to open it again, remembered', async () => {
  localStorage.removeItem('ca.skylabTreeOpen')
  const view = render(inStore(<Skylab at="" atSeq={1} onClose={() => {}} />))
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
  render(inStore(<Skylab at="" atSeq={1} onClose={() => {}} />))
  await screen.findByText('~/Documents/Skylab')
  expect(panel().className).toContain('folded')
  // Folded, the strip has the folder at its top as well as » at its foot.
  expect(screen.getByRole('button', { name: 'Show the files' })).toBeTruthy()
  const folder = screen.getByRole('button', { name: 'File Explorer' })
  expect(folder.title).toBe('File Explorer')
  fireEvent.click(screen.getByRole('button', { name: 'Show the files' }))
  expect(panel().className).not.toContain('folded')
  expect(localStorage.getItem('ca.skylabTreeOpen')).toBe('1')
  expect(screen.queryByRole('button', { name: 'File Explorer' })).toBeNull()
})

it('opens the folded tree in a modal from the strip’s folder, closing it on a note', async () => {
  localStorage.setItem('ca.skylabTreeOpen', '0')
  // jsdom has <dialog> but not its modal methods: open and close by hand.
  const showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  })
  const close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  })
  Object.assign(HTMLDialogElement.prototype, { showModal, close })
  try {
    render(inStore(<Skylab at="" atSeq={1} onClose={() => {}} />))
    await screen.findByText('~/Documents/Skylab')
    const panel = screen.getByRole('navigation', { name: 'Skylab files' })
    const folder = screen.getByRole('button', { name: 'File Explorer' })
    expect(folder.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(folder)
    expect(showModal).toHaveBeenCalled()
    const dialog = document.querySelector<HTMLDialogElement>('dialog.skylab-files-dialog')!
    // The tree moved into the modal; the panel stays folded.
    expect(dialog.querySelector('.skylab-tree')).toBeTruthy()
    expect(panel.querySelector('.skylab-side-inner .skylab-tree')).toBeNull()
    expect(panel.className).toContain('folded')
    expect(folder.getAttribute('aria-expanded')).toBe('true')

    // A folder only unfolds; the modal stays.
    fireEvent.click(within(dialog).getByRole('button', { name: /^Deep RL$/ }))
    expect(dialog.hasAttribute('open')).toBe(true)
    // A note opens and the modal gets out of the way, the tree back in the panel.
    fireEvent.click(within(dialog).getByRole('button', { name: /^Playing Atari$/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: /^notes$/ }))
    expect(dialog.hasAttribute('open')).toBe(false)
    expect(panel.querySelector('.skylab-side-inner .skylab-tree')).toBeTruthy()
    expect(folder.getAttribute('aria-expanded')).toBe('false')
  } finally {
    // Back to jsdom's own dialog, which has neither.
    for (const method of ['showModal', 'close'] as const)
      delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>)[method]
    localStorage.removeItem('ca.skylabTreeOpen')
  }
})

it('offers what to make from a folder’s +, and rename and delete from ⋮', async () => {
  const notebook = vi.spyOn(api, 'createSkylabNotebook').mockResolvedValue({
    path: 'Deep RL/Untitled.ipynb',
  } as Awaited<ReturnType<typeof api.createSkylabNotebook>>)
  render(inStore(<Skylab at="" atSeq={1} onClose={() => {}} />))
  await screen.findByText('~/Documents/Skylab')

  fireEvent.click(inTree().getByRole('button', { name: 'Options for Deep RL' }))
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())).toEqual([
    '✎ Rename',
    '🗑 Delete',
  ])
  // One menu at a time: + swaps ⋮'s for its own.
  const add = inTree().getByRole('button', { name: 'New in Deep RL' })
  fireEvent.click(add)
  expect(add.getAttribute('aria-expanded')).toBe('true')
  // Placed by measuring (fixed, so nothing scrolling clips it), not hidden.
  expect(screen.getByRole('menu').style.visibility).not.toBe('hidden')
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())).toEqual([
    'New note',
    'New notebook',
    'New folder',
  ])
  fireEvent.click(screen.getByRole('menuitem', { name: 'New notebook' }))
  await waitFor(() => expect(notebook).toHaveBeenCalledWith('Deep RL'))
  expect(screen.queryByRole('menu')).toBeNull()
  notebook.mockRestore()
})

it('picks rows with ⌘-click and a run with ⇧-click, without opening them', async () => {
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  await screen.findByText('~/Documents/Skylab')
  const row = (name: RegExp) => inTree().getByRole('button', { name })
  const isPicked = (name: RegExp) => row(name).closest('.skylab-row')!.classList.contains('picked')

  // Playing Atari is selected (opened at it); ⌘-click on scratch.png picks both.
  fireEvent.click(row(/^scratch\.png$/), { metaKey: true })
  expect(isPicked(/^Playing Atari$/)).toBe(true)
  expect(isPicked(/^scratch\.png$/)).toBe(true)
  expect(isPicked(/^notes$/)).toBe(false)
  // ⌘⇧ (Patrick's way) toggles too: scratch.png drops out.
  fireEvent.click(row(/^scratch\.png$/), { metaKey: true, shiftKey: true })
  expect(isPicked(/^scratch\.png$/)).toBe(false)
  expect(screen.queryByTestId('editor')).toBeNull()

  // A plain click starts over; ⇧-click then picks the run on screen between.
  fireEvent.click(row(/^Deep RL$/))
  fireEvent.click(row(/^Deep RL$/))
  fireEvent.click(row(/^scratch\.png$/), { shiftKey: true })
  for (const name of [/^Deep RL$/, /^Playing Atari$/, /^notes$/, /^scratch\.png$/])
    expect(isPicked(name)).toBe(true)
  expect(screen.queryByTestId('editor')).toBeNull()

  // Escape drops the pick.
  fireEvent.keyDown(row(/^notes$/), { key: 'Escape' })
  expect(isPicked(/^notes$/)).toBe(false)
})

it('copies, pastes and deletes a pick from a right-click, offering only those three', async () => {
  const copy = vi.spyOn(api, 'copySkylabEntry').mockResolvedValue({ path: 'x' })
  const trash = vi.spyOn(api, 'trashSkylabEntry').mockResolvedValue({ trashed: true })
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  await screen.findByText('~/Documents/Skylab')
  const row = (name: RegExp) => inTree().getByRole('button', { name })
  const items = () => screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())

  // Nothing copied yet: Paste shows, unavailable.
  fireEvent.contextMenu(row(/^Deep RL$/))
  expect(items()).toEqual(['⧉ Copy', '📋 Paste', '🗑 Delete'])
  expect((screen.getByRole('menuitem', { name: /Paste/ }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(document.querySelector('.skylab-menu-scrim')!)

  fireEvent.click(row(/^notes$/), { metaKey: true })
  fireEvent.click(row(/^scratch\.png$/), { metaKey: true })
  fireEvent.contextMenu(row(/^scratch\.png$/))
  expect(items()).toEqual(['⧉ Copy 3 items', '📋 Paste', '🗑 Delete 3 items'])
  fireEvent.click(screen.getByRole('menuitem', { name: /Copy/ }))

  // Paste into Deep RL: the folder copies whole, so the note inside it isn't
  // copied a second time.
  fireEvent.contextMenu(row(/^Deep RL$/))
  fireEvent.click(screen.getByRole('menuitem', { name: /Paste/ }))
  await waitFor(() => expect(copy).toHaveBeenCalledTimes(2))
  expect(copy.mock.calls).toEqual([
    ['Deep RL/Playing Atari', 'Deep RL'],
    ['scratch.png', 'Deep RL'],
  ])

  // ⋮ stays the row's own: Rename, and Delete for it alone.
  fireEvent.click(inTree().getByRole('button', { name: 'Options for notes.md' }))
  expect(items()).toEqual(['✎ Rename', '🗑 Delete'])
  fireEvent.click(document.querySelector('.skylab-menu-scrim')!)

  fireEvent.contextMenu(row(/^notes$/))
  fireEvent.click(screen.getByRole('menuitem', { name: /Delete/ }))
  await waitFor(() => expect(trash).toHaveBeenCalledTimes(2))
  expect(trash.mock.calls.map(([path]) => path)).toEqual(['Deep RL/Playing Atari', 'scratch.png'])
  copy.mockRestore()
  trash.mockRestore()
})

it('copies with ⌘C and pastes with ⌘V into the folder of the row last clicked', async () => {
  const copy = vi.spyOn(api, 'copySkylabEntry').mockResolvedValue({ path: 'x' })
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  await screen.findByText('~/Documents/Skylab')
  const row = (name: RegExp) => inTree().getByRole('button', { name })
  fireEvent.click(row(/^notes$/))
  fireEvent.keyDown(row(/^notes$/), { key: 'c', metaKey: true })
  fireEvent.click(row(/^Deep RL$/))
  fireEvent.keyDown(row(/^Deep RL$/), { key: 'v', metaKey: true })
  await waitFor(() =>
    expect(copy).toHaveBeenCalledWith('Deep RL/Playing Atari/notes.md', 'Deep RL'),
  )
  copy.mockRestore()
})

it('drags a pick together, moving each that isn’t already there', async () => {
  const move = vi.spyOn(api, 'moveSkylabEntry').mockResolvedValue({ path: 'moved' })
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  await screen.findByText('~/Documents/Skylab')
  const rowOf = (name: RegExp) => inTree().getByRole('button', { name }).closest('.skylab-row')!
  fireEvent.click(inTree().getByRole('button', { name: /^notes$/ }))
  fireEvent.click(inTree().getByRole('button', { name: /^scratch\.png$/ }), { metaKey: true })

  fireEvent.dragStart(rowOf(/^scratch\.png$/))
  // Both dim while they're carried.
  expect(rowOf(/^notes$/).classList.contains('dragging')).toBe(true)
  fireEvent.dragOver(rowOf(/^Deep RL$/))
  fireEvent.drop(rowOf(/^Deep RL$/))
  await waitFor(() => expect(move).toHaveBeenCalledTimes(2))
  expect(move.mock.calls).toEqual([
    ['Deep RL/Playing Atari/notes.md', 'Deep RL'],
    ['scratch.png', 'Deep RL'],
  ])
  move.mockRestore()
})

it('has no row of new-item buttons above the tree', async () => {
  render(inStore(<Skylab at="" atSeq={1} onClose={() => {}} />))
  await screen.findByText('~/Documents/Skylab')
  for (const name of ['+ Note', '+ Notebook', '+ Folder'])
    expect(screen.queryByRole('button', { name })).toBeNull()
})

it('spins on a running notebook, and on a folded folder holding one', async () => {
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  const notes = await screen.findByRole('button', { name: /^notes$/ })
  const spinning = (row: HTMLElement) => !!row.querySelector('.skylab-row-running')
  expect(spinning(notes)).toBe(false)
  // A note stands in for a notebook here: the tree goes by the run's path.
  let release = () => {}
  act(() => {
    release = markBusy('skylab:Deep RL/Playing Atari/notes.md')
  })
  expect(spinning(notes)).toBe(true)
  expect(notes.title).toBe('Open notes.md (running)')
  // Unfolded, the folder leaves it to the row; folded, it spins itself.
  const folder = inTree().getByRole('button', { name: /^Playing Atari$/ })
  expect(spinning(folder)).toBe(false)
  fireEvent.click(folder)
  expect(spinning(inTree().getByRole('button', { name: /^Playing Atari$/ }))).toBe(true)
  act(() => release())
  expect(spinning(inTree().getByRole('button', { name: /^Playing Atari$/ }))).toBe(false)
})

it('shows a folded tree for the tour’s stops inside it, and folds it again after', async () => {
  localStorage.setItem('ca.skylabTreeOpen', '0')
  const view = (tourStage?: string) =>
    inStore(<Skylab at="" atSeq={1} onClose={() => {}} tourStage={tourStage} />)
  const { rerender } = render(view())
  await screen.findByText('~/Documents/Skylab')
  const tree = () => document.querySelector('[data-tour="skylab-tree"]')
  expect(tree()).toBeNull()
  rerender(view('skylab-tree'))
  expect(tree()).not.toBeNull()
  // The walk moves on: the reader's own choice comes back, never overwritten.
  rerender(view('assistant'))
  expect(tree()).toBeNull()
  expect(localStorage.getItem('ca.skylabTreeOpen')).toBe('0')
  localStorage.removeItem('ca.skylabTreeOpen')
})

/**
 * Highlight a phrase in the (stubbed) note editor and release, until the
 * highlight menu shows (v9.55.0).
 *
 * @param phrase The words to highlight.
 */
async function highlightInNote(phrase: string) {
  // jsdom lays nothing out; the pill only needs a box to sit by.
  Range.prototype.getBoundingClientRect ??= () => new DOMRect(100, 200, 80, 16)
  const element = screen.getByTestId('editor')
  const textNode = element.firstChild!
  const start = textNode.textContent!.indexOf(phrase)
  const range = document.createRange()
  range.setStart(textNode, start)
  range.setEnd(textNode, start + phrase.length)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  await waitFor(() => {
    fireEvent.mouseUp(element)
    expect(screen.getByRole('toolbar', { name: 'Highlighted text' })).toBeTruthy()
  })
}

it('offers Explain, Simplify and Chat over a highlight in the open note', async () => {
  const opened = vi.fn()
  const { showFile } = await import('../../src/skylab/onScreen')
  const hide = showFile({ path: 'Deep RL/Playing Atari/notes.md', content: () => '# Notes' })
  const ask = vi.spyOn(api, 'streamAskSkylab').mockResolvedValue()
  render(
    inStore(
      <Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} onAssistant={opened} />,
    ),
  )
  fireEvent.click(await screen.findByRole('button', { name: /^notes$/ }))
  await highlightInNote('Playing Atari')
  const menu = screen.getByRole('toolbar', { name: 'Highlighted text' })
  expect(
    within(menu)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['Explain', 'Simplify', 'Chat'])
  fireEvent.mouseDown(within(menu).getByRole('button', { name: 'Explain' }))
  await waitFor(() => expect(ask).toHaveBeenCalled())
  expect(ask.mock.calls[0][0].question).toBe(
    'Explain this passage from “notes.md”:\n\n“Playing Atari”',
  )
  expect(opened).toHaveBeenCalledWith()
  expect(screen.queryByRole('toolbar', { name: 'Highlighted text' })).toBeNull()

  await highlightInNote('Deep RL')
  fireEvent.mouseDown(screen.getByRole('button', { name: 'Chat' }))
  expect(opened).toHaveBeenLastCalledWith({ text: 'Deep RL', from: '“notes.md”' })
  expect(ask).toHaveBeenCalledTimes(1)
  hide()
})

it('offers no highlight menu while Nova isn’t set up', async () => {
  Range.prototype.getBoundingClientRect ??= () => new DOMRect(100, 200, 80, 16)
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  fireEvent.click(await screen.findByRole('button', { name: /^notes$/ }))
  const element = screen.getByTestId('editor')
  const range = document.createRange()
  range.selectNodeContents(element)
  window.getSelection()!.removeAllRanges()
  window.getSelection()!.addRange(range)
  fireEvent.mouseUp(element)
  await new Promise((resolve) => setTimeout(resolve, 10))
  expect(screen.queryByRole('toolbar', { name: 'Highlighted text' })).toBeNull()
})

it('says it needs a Jupyter server when none is set, and looks again when Settings closes', async () => {
  const tree = vi.mocked(api.fetchSkylabTree)
  tree.mockRejectedValue(new api.SkylabRequestError('No server', 409, true))
  const openSettings = vi.fn()
  const view = render(
    inStore(<Skylab at="" atSeq={0} onClose={() => {}} onOpenSettings={openSettings} />),
  )
  expect(await screen.findByText('Skylab works on a Jupyter server')).toBeTruthy()
  expect(screen.getByText(/--ContentsManager\.allow_hidden=True/)).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open Settings' }))
  expect(openSettings).toHaveBeenCalled()

  tree.mockResolvedValue(TREE)
  view.rerender(
    inStore(
      <Skylab at="" atSeq={0} onClose={() => {}} onOpenSettings={openSettings} settingsOpen />,
    ),
  )
  view.rerender(
    inStore(<Skylab at="" atSeq={0} onClose={() => {}} onOpenSettings={openSettings} />),
  )
  await waitFor(() => expect(screen.queryByText('Skylab works on a Jupyter server')).toBeNull())
})

it('says a server that is down on its usual page, and recovers on Try again', async () => {
  const message = 'Couldn’t reach the Jupyter server at 127.0.0.1:8888.'
  vi.mocked(api.fetchSkylabTree).mockRejectedValueOnce(new api.SkylabRequestError(message, 502))
  const onOpenSettings = vi.fn()
  render(inStore(<Skylab at="" atSeq={1} onClose={() => {}} onOpenSettings={onOpenSettings} />))
  // The main text, once: not in the header too.
  expect((await screen.findByRole('alert')).textContent).toBe(message)
  expect(document.querySelector('.skylab-empty [role="alert"]')).toBeTruthy()
  expect(screen.queryByText('+ New Note')).toBeNull()
  fireEvent.click(screen.getByText('Open Settings'))
  expect(onOpenSettings).toHaveBeenCalled()
  fireEvent.click(screen.getByText('Try again'))
  expect(await screen.findByText('+ New Note')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('keeps an open note on screen when the server goes, saying so in the header', async () => {
  render(inStore(<Skylab at="Deep RL/Playing Atari" atSeq={1} onClose={() => {}} />))
  fireEvent.click(await screen.findByRole('button', { name: /^notes$/ }))
  vi.mocked(api.fetchSkylabTree).mockRejectedValue(new api.SkylabRequestError('Gone.', 502))
  act(() => {
    window.dispatchEvent(new Event('focus'))
  })
  expect((await screen.findByRole('alert')).className).toBe('skylab-failure')
  expect(screen.getByTestId('editor')).toBeTruthy()
})
