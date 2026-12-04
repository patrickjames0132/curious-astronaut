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

const LINKED =
  'See [Section 2](https://ar5iv.labs.arxiv.org/html/1312.5602#S2), ' +
  '[Algorithm 1](https://ar5iv.labs.arxiv.org/html/1312.5602#:~:text=Deep%20Q) and ' +
  "[Gymnasium's CartPole](https://gymnasium.farama.org/cart_pole/)."

it('opens a link Nova wrote to a place in the paper in the Reader, one link deep', () => {
  const open = vi.fn()
  render(
    <PaperRefContext.Provider value={open}>
      <AnswerMarkdown text={LINKED} />
    </PaperRefContext.Provider>,
  )
  const links = screen.getAllByRole('link')
  // One link each, never a Reader link inside a web link.
  expect(links.map((link) => link.textContent)).toEqual([
    'Section 2',
    'Algorithm 1',
    "Gymnasium's CartPole",
  ])
  expect(document.querySelectorAll('a a')).toHaveLength(0)
  fireEvent.click(links[0])
  fireEvent.click(links[1])
  expect(open.mock.calls).toEqual([
    [
      'id:S2|section:2',
      { href: 'https://ar5iv.labs.arxiv.org/html/1312.5602#S2', paper: '1312.5602' },
    ],
    [
      'algorithm:1',
      { href: 'https://ar5iv.labs.arxiv.org/html/1312.5602#:~:text=Deep%20Q', paper: '1312.5602' },
    ],
  ])
  // The web stays the web, in a new tab.
  expect(links[2].getAttribute('target')).toBe('_blank')
})

it('sends every link to a new tab with no paper to open', () => {
  render(<AnswerMarkdown text={LINKED} />)
  for (const link of screen.getAllByRole('link')) expect(link.getAttribute('target')).toBe('_blank')
})
