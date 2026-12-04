// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The buttons under a block of Nova's answer in Skylab — Insert and Replace proposing
 *   a change (never making it); a waiting proposal's Accept and Reject; an accepted one's Undo; the
 *   cell the fence names; Add to note beside a note; Open from elsewhere; and AnswerMarkdown
 *   offering them under Python and Markdown blocks, with the label and language.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import AnswerMarkdown from '../../../src/teacher/transcript/AnswerMarkdown'
import { CodeActions, CodeActionsContext } from '../../../src/skylab/notebook/CodeActions'
import { showFile } from '../../../src/skylab/onScreen'
import { SKYLAB_OPEN_EVENT } from '../../../src/skylab/openRequest'
import { clearProposals, pendingIn, propose } from '../../../src/skylab/proposals'
import { fakeCells, fakeNote } from './fakeCells'

let hide: () => void = () => {}

afterEach(() => {
  cleanup()
  hide()
  clearProposals()
})

/**
 * Put a notebook on screen: cell 1 `a = 1`, cell 2 `q = np.zeros(4)\nq[9]`.
 *
 * @returns Its cells' sources, read back after a change.
 */
function notebookOnScreen() {
  const { cells, sources } = fakeCells('a = 1', 'q = np.zeros(4)\nq[9]')
  hide = showFile({ path: 'RL/n.ipynb', content: () => '{}', cells })
  return sources
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })

it('proposes a new cell, then accepts it from the answer and undoes it', () => {
  const sources = notebookOnScreen()
  render(<CodeActions path="RL/n.ipynb" code="print(1)" cellId="c1" />)
  fireEvent.click(button('Insert as new cell'))
  // Proposed, not made: it waits in the notebook.
  expect(sources()).toHaveLength(2)
  expect(pendingIn('RL/n.ipynb')).toHaveLength(1)
  // Just the buttons; what waits is the group's name and Accept's tooltip.
  const waiting = screen.getByRole('group', { name: 'A new code cell' })
  expect(waiting.textContent).toBe('AcceptRejectShow')
  expect(button('Accept').title).toBe('Make this change: a new code cell')

  fireEvent.click(button('Accept'))
  expect(sources()).toEqual(['a = 1', 'print(1)', 'q = np.zeros(4)\nq[9]'])
  expect(screen.getByRole('status').textContent).toBe('Added as cell 2.')
  fireEvent.click(button('Undo'))
  expect(sources()).toEqual(['a = 1', 'q = np.zeros(4)\nq[9]'])
  expect(button('Insert as new cell')).toBeTruthy()
})

it('proposes a replacement, and Reject leaves the cell alone', () => {
  const sources = notebookOnScreen()
  render(<CodeActions path="RL/n.ipynb" code={'q = np.zeros(10)\nq[9]'} cellId="c2" />)
  fireEvent.click(button('Replace cell 2'))
  expect(screen.getByRole('group', { name: 'A change to cell 2' })).toBeTruthy()
  fireEvent.click(button('Reject'))
  expect(sources()[1]).toBe('q = np.zeros(4)\nq[9]')
  expect(screen.getByRole('status').textContent).toBe('Rejected.')
  // It can be proposed again.
  fireEvent.click(button('Replace cell 2'))
  fireEvent.click(button('Accept'))
  expect(sources()[1]).toBe('q = np.zeros(10)\nq[9]')
})

it('replaces the cell the fence names, and a Markdown block makes a Markdown cell', () => {
  notebookOnScreen()
  render(<CodeActions path="RL/n.ipynb" code="a = 100" meta="cell=1" cellId="c2" />)
  expect(button('Replace cell 1')).toBeTruthy()
  cleanup()
  render(<CodeActions path="RL/n.ipynb" code="## Why" meta="new" language="markdown" />)
  expect(screen.queryByRole('button', { name: /Replace/ })).toBeNull()
  fireEvent.click(button('Insert as new cell'))
  expect(pendingIn('RL/n.ipynb')[0].change).toEqual({
    kind: 'new-cell',
    afterId: null,
    cellType: 'markdown',
  })
})

it('offers no Replace without a cell, or for code the cell already holds', () => {
  notebookOnScreen()
  render(<CodeActions path="RL/n.ipynb" code="print(1)" />)
  expect(screen.queryByRole('button', { name: /Replace/ })).toBeNull()
  cleanup()
  render(<CodeActions path="RL/n.ipynb" code={'q = np.zeros(4)\nq[9]'} cellId="c2" />)
  expect(screen.queryByRole('button', { name: /Replace/ })).toBeNull()
})

it('proposes Markdown to a note, and nothing for Python beside one', () => {
  const { note, text } = fakeNote('# SAC\n')
  hide = showFile({ path: 'RL/sac.md', content: note.text, note })
  render(<CodeActions path="RL/sac.md" code="## Critics" language="markdown" meta="append" />)
  expect(screen.getAllByRole('button').map((each) => each.textContent)).toEqual([
    'Add to note',
    'Replace note',
  ])
  fireEvent.click(button('Add to note'))
  expect(text()).toBe('# SAC\n')
  fireEvent.click(button('Accept'))
  expect(text()).toBe('# SAC\n\n## Critics\n')
  cleanup()
  const { container } = render(<CodeActions path="RL/sac.md" code="x = 1" language="python" />)
  expect(container.innerHTML).toBe('')
})

it('shows nothing under a block still being written, but a proposal’s buttons at once', () => {
  notebookOnScreen()
  const { container } = render(<CodeActions writing path="RL/n.ipynb" code="print(" cellId="c1" />)
  expect(container.innerHTML).toBe('')
  cleanup()
  propose('RL/n.ipynb', 'print(1)', { kind: 'new-cell', afterId: 'c1', cellType: 'code' })
  render(<CodeActions writing path="RL/n.ipynb" code="print(1)" cellId="c1" />)
  expect(button('Accept')).toBeTruthy()
})

it('offers to open the file when it isn’t the one on screen', () => {
  const opened = vi.fn()
  window.addEventListener(SKYLAB_OPEN_EVENT, (event) => opened((event as CustomEvent).detail))
  render(<CodeActions path="RL/n.ipynb" code="print(1)" cellId="c1" />)
  fireEvent.click(button('Open n'))
  expect(opened).toHaveBeenCalledWith('RL/n.ipynb')
})

it('puts the buttons under Python and Markdown blocks in an answer, and only there', () => {
  notebookOnScreen()
  const seen: string[] = []
  render(
    <CodeActionsContext.Provider
      value={(code, meta, language) => {
        seen.push(`${code}|${meta ?? ''}|${language}`)
        return <span>actions</span>
      }}
    >
      <AnswerMarkdown
        text={
          'Try:\n\n```python cell=2\nq = np.zeros(10)\n```\n\nor in a shell:\n\n```bash\npip install numpy\n```\n\n```markdown new\n## Notes\n```\n'
        }
      />
    </CodeActionsContext.Provider>,
  )
  expect(seen).toEqual(['q = np.zeros(10)|cell=2|python', '## Notes|new|markdown'])
  expect(screen.getAllByText('actions')).toHaveLength(2)
})

it('Show scrolls the file to the change and makes it glow', async () => {
  notebookOnScreen()
  render(<CodeActions path="RL/n.ipynb" code="print(1)" cellId="c1" />)
  fireEvent.click(button('Insert as new cell'))
  const proposal = pendingIn('RL/n.ipynb')[0]
  const inFile = document.createElement('div')
  inFile.dataset.proposal = proposal.id
  inFile.scrollIntoView = vi.fn()
  document.body.append(inFile)
  fireEvent.click(button('Show'))
  await vi.waitFor(() => expect(inFile.classList.contains('proposal-shown')).toBe(true))
  expect(inFile.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' })
  inFile.remove()
})
