// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Nova's code in a notebook answer — Insert and Replace each shown as a change first
 *   and applied only on confirm, then undoable; the cell the fence names; nothing without a
 *   notebook on screen; and AnswerMarkdown offering them under Python blocks, with the label.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import AnswerMarkdown from '../../../src/teacher/transcript/AnswerMarkdown'
import { CodeActions, CodeActionsContext } from '../../../src/skylab/notebook/CodeActions'
import { showFile } from '../../../src/skylab/onScreen'
import { fakeCells } from './fakeCells'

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

it('offers nothing when no notebook is on screen', () => {
  const { container } = render(<CodeActions code="print(1)" cellId="c1" />)
  expect(container.innerHTML).toBe('')
})

it('puts the buttons under Python blocks in an answer, and only there', () => {
  notebookOnScreen()
  const seen: string[] = []
  render(
    <CodeActionsContext.Provider
      value={(code, meta) => {
        seen.push(`${code}|${meta ?? ''}`)
        return <span>actions</span>
      }}
    >
      <AnswerMarkdown
        text={
          'Try:\n\n```python cell=2\nq = np.zeros(10)\n```\n\nor in a shell:\n\n```bash\npip install numpy\n```\n'
        }
      />
    </CodeActionsContext.Provider>,
  )
  expect(seen).toEqual(['q = np.zeros(10)|cell=2'])
  expect(screen.getAllByText('actions')).toHaveLength(1)
})
