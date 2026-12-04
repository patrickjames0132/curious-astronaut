// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The places in a paper an answer names — "Section 4.2", "§3", "Appendix B", "Eq. (5)",
 *   "Figure 3", "Table 1", "Algorithm 1" — read as where they point, made links into the Reader
 *   only when the answer has a paper to open, and left as words (and code alone) otherwise.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import AnswerMarkdown from '../../../src/teacher/transcript/AnswerMarkdown'
import { PaperRefContext } from '../../../src/teacher/transcript/paperRefContext'

afterEach(cleanup)

const ANSWER =
  'Section 4.2 gives the loss, §3 the setup and Appendix B the proofs. Eq. (5) and ' +
  'Equation 6 are the targets; Figure 3, Table 1 and Algorithm 1 show it. `Section 9` is code.'

it('links each place an answer names into the paper', () => {
  const open = vi.fn()
  render(
    <PaperRefContext.Provider value={open}>
      <AnswerMarkdown text={ANSWER} />
    </PaperRefContext.Provider>,
  )
  const links = screen.getAllByRole('link')
  expect(links.map((link) => link.textContent)).toEqual([
    'Section 4.2',
    '§3',
    'Appendix B',
    'Eq. (5)',
    'Equation 6',
    'Figure 3',
    'Table 1',
    'Algorithm 1',
  ])
  links.forEach((link) => fireEvent.click(link))
  expect(open.mock.calls.map(([target]) => target)).toEqual([
    'section:4.2',
    'section:3',
    'section:B',
    'equation:5',
    'equation:6',
    'figure:3',
    'table:1',
    'algorithm:1',
  ])
})

it('leaves them as words with no paper to open', () => {
  const { container } = render(<AnswerMarkdown text={ANSWER} />)
  expect(screen.queryAllByRole('link')).toHaveLength(0)
  expect(container.textContent).toContain('Section 4.2 gives the loss')
})
