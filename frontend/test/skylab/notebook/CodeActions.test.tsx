// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Nova's code in a notebook answer — Insert and Replace each shown as a change first
 *   and applied only on confirm, then undoable; the cell the fence names; nothing without a
 *   notebook on screen; Add to note and Replace note beside a note; and AnswerMarkdown offering
 *   them under Python and Markdown blocks, with the label and language.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import AnswerMarkdown from '../../../src/teacher/transcript/AnswerMarkdown'
import { CodeActions, CodeActionsContext } from '../../../src/skylab/notebook/CodeActions'
import { showFile } from '../../../src/skylab/onScreen'
import { fakeCells, fakeNote } from './fakeCells'

let hide: () => void = () => {}

afterEach(() => {
  cleanup()
  hide()
})

/**
 * Put a notebook on screen: cell 1 `a = 1`, cell 2 `q = np.zeros(4)\nq[9]`.
 *
 * @returns Its cells' sources, read back after an edit.
 */
function notebookOnScreen() {
  const { cells, sources } = fakeCells('a = 1', 'q = np.zeros(4)\nq[9]')
  hide = showFile({ path: 'RL/n.ipynb', content: () => '{}', cells })
  return sources
}

it('shows a new cell before inserting it after the one it was asked from', () => {
  const sources = notebookOnScreen()
  render(<CodeActions code="print(1)" cellId="c1" />)
  fireEvent.click(screen.getByRole('button', { name: 'Insert as new cell…' }))
  const preview = screen.getByRole('dialog', { name: 'Insert as new cell' })
  expect(preview.textContent).toContain('Add this after cell 1?')
  expect(preview.querySelector('.nb-diff-added')!.textContent).toContain('print(1)')
  expect(preview.querySelector('.nb-diff-removed')).toBeNull()
  expect(sources()).toHaveLength(2)

  fireEvent.click(screen.getByRole('button', { name: 'Insert' }))
  expect(sources()).toEqual(['a = 1', 'print(1)', 'q = np.zeros(4)\nq[9]'])
  expect(screen.getByRole('status').textContent).toBe('Inserted as cell 2.')
  // Applied, it offers its Undo instead.
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(sources()).toEqual(['a = 1', 'q = np.zeros(4)\nq[9]'])
  expect(screen.getByRole('button', { name: 'Insert as new cell…' })).toBeTruthy()
})

it('shows the change before replacing, and replaces only on confirm', () => {
  const sources = notebookOnScreen()
  render(<CodeActions code={'q = np.zeros(10)\nq[9]'} cellId="c2" />)
  fireEvent.click(screen.getByRole('button', { name: 'Replace cell 2…' }))
  const preview = screen.getByRole('dialog', { name: 'Replace cell 2' })
  expect(preview.querySelector('.nb-diff-removed')!.textContent).toContain('q = np.zeros(4)')
  expect(preview.querySelector('.nb-diff-added')!.textContent).toContain('q = np.zeros(10)')

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(sources()[1]).toBe('q = np.zeros(4)\nq[9]')

  fireEvent.click(screen.getByRole('button', { name: 'Replace cell 2…' }))
  fireEvent.click(screen.getByRole('button', { name: 'Replace' }))
  expect(sources()[1]).toBe('q = np.zeros(10)\nq[9]')
  expect(screen.getByRole('status').textContent).toBe('Cell 2 replaced.')
})

it('replaces the cell the fence names, whatever cell it was asked from', () => {
  notebookOnScreen()
  render(<CodeActions code="a = 100" meta="cell=1" cellId="c2" />)
  expect(screen.getByRole('button', { name: 'Replace cell 1…' })).toBeTruthy()
  cleanup()
  // A fence saying "new" offers only the insert.
  render(<CodeActions code="a = 100" meta="new" cellId="c2" />)
  expect(screen.queryByRole('button', { name: /Replace/ })).toBeNull()
})

it('offers no Replace without a cell, or for code the cell already holds', () => {
  notebookOnScreen()
  render(<CodeActions code="print(1)" />)
  expect(screen.queryByRole('button', { name: /Replace/ })).toBeNull()
  cleanup()
  render(<CodeActions code={'q = np.zeros(4)\nq[9]'} cellId="c2" />)
  expect(screen.queryByRole('button', { name: /Replace/ })).toBeNull()
})

it('offers Add to note and Replace note under Markdown beside a note', () => {
  const { note, text } = fakeNote('# SAC\n')
  hide = showFile({ path: 'RL/sac.md', content: note.text, note })
  render(<CodeActions code="## Critics" language="markdown" meta="append" />)
  expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
    'Add to note…',
    'Replace note…',
  ])
  fireEvent.click(screen.getByRole('button', { name: 'Add to note…' }))
  const preview = screen.getByRole('dialog', { name: 'Add to note' })
  expect(preview.querySelector('.nb-diff-same')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(text()).toBe('# SAC\n\n## Critics\n')
  expect(screen.getByRole('status').textContent).toBe('Added to the note.')
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(text()).toBe('# SAC\n')
  cleanup()
  // Python beside a note, Markdown beside a notebook: nothing.
  const { container } = render(<CodeActions code="x = 1" language="python" />)
  expect(container.innerHTML).toBe('')
})

it('offers nothing when no notebook is on screen', () => {
  const { container } = render(<CodeActions code="print(1)" cellId="c1" />)
  expect(container.innerHTML).toBe('')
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
          'Try:\n\n```python cell=2\nq = np.zeros(10)\n```\n\nor in a shell:\n\n```bash\npip install numpy\n```\n\n```markdown append\n## Notes\n```\n'
        }
      />
    </CodeActionsContext.Provider>,
  )
  expect(seen).toEqual(['q = np.zeros(10)|cell=2|python', '## Notes|append|markdown'])
  expect(screen.getAllByText('actions')).toHaveLength(2)
})
