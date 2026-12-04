// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Nova's code in a notebook answer — Insert as a new cell; Replace shown as a change
 *   first and applied only on confirm; nothing without a notebook on screen; and AnswerMarkdown
 *   offering them under Python blocks only.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import AnswerMarkdown from '../../../src/teacher/transcript/AnswerMarkdown'
import { CodeActions, CodeActionsContext } from '../../../src/skylab/notebook/CodeActions'
import { showFile } from '../../../src/skylab/onScreen'

let hide: () => void = () => {}

afterEach(() => {
  cleanup()
  hide()
})

/**
 * Put a notebook of one cell on screen, with spies for Nova's edits.
 *
 * @returns The spies.
 */
function notebookOnScreen() {
  const replace = vi.fn()
  const insertAfter = vi.fn()
  hide = showFile({
    path: 'RL/n.ipynb',
    content: () => '{}',
    cells: {
      source: (cellId) => (cellId === 'c1' ? 'q = np.zeros(4)\nq[9]' : undefined),
      number: (cellId) => (cellId === 'c1' ? 3 : 0),
      replace,
      insertAfter,
    },
  })
  return { replace, insertAfter }
}

it('inserts the code as a new cell after the one it was asked from', () => {
  const { insertAfter } = notebookOnScreen()
  render(<CodeActions code="print(1)" cellId="c1" />)
  fireEvent.click(screen.getByRole('button', { name: 'Insert as new cell' }))
  expect(insertAfter).toHaveBeenCalledWith('c1', 'print(1)')
  expect(screen.getByRole('status').textContent).toBe('Inserted as a new cell.')
})

it('shows the change before replacing, and replaces only on confirm', () => {
  const { replace } = notebookOnScreen()
  render(<CodeActions code={'q = np.zeros(10)\nq[9]'} cellId="c1" />)
  fireEvent.click(screen.getByRole('button', { name: 'Replace cell 3…' }))
  const preview = screen.getByRole('dialog', { name: 'Replace cell 3' })
  expect(preview.querySelector('.nb-diff-removed')!.textContent).toContain('q = np.zeros(4)')
  expect(preview.querySelector('.nb-diff-added')!.textContent).toContain('q = np.zeros(10)')
  expect(replace).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(replace).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: 'Replace cell 3…' }))
  fireEvent.click(screen.getByRole('button', { name: 'Replace' }))
  expect(replace).toHaveBeenCalledWith('c1', 'q = np.zeros(10)\nq[9]')
})

it('offers no Replace without a cell, or for code the cell already holds', () => {
  notebookOnScreen()
  render(<CodeActions code="print(1)" />)
  expect(screen.queryByRole('button', { name: /Replace/ })).toBeNull()
  cleanup()
  render(<CodeActions code={'q = np.zeros(4)\nq[9]'} cellId="c1" />)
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
      value={(code) => {
        seen.push(code)
        return <span>actions</span>
      }}
    >
      <AnswerMarkdown
        text={
          'Try:\n\n```python\nq = np.zeros(10)\n```\n\nor in a shell:\n\n```bash\npip install numpy\n```\n'
        }
      />
    </CodeActionsContext.Provider>,
  )
  expect(seen).toEqual(['q = np.zeros(10)'])
  expect(screen.getAllByText('actions')).toHaveLength(1)
})
