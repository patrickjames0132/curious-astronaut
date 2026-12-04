// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Skylab's own Markdown (a notebook's cells, a note's preview) — the paper's places and
 *   links to it open its Reader when the file has a paper; every other link a new tab, never this
 *   one; places stay words with no paper.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import SkylabMarkdown from '../../src/skylab/SkylabMarkdown'
import { PaperRefContext } from '../../src/teacher/transcript/paperRefContext'

afterEach(cleanup)

const CELL =
  '## The update, Eq. (3)\n\nSection 2 sets it up, as in ' +
  '[Algorithm 1](https://ar5iv.labs.arxiv.org/html/1312.5602#alg1); see ' +
  "[Gymnasium's CartPole](https://gymnasium.farama.org/cart_pole/). Math: $x_t$."

it('links the paper’s places into its Reader, and the web into a new tab', () => {
  const open = vi.fn()
  render(
    <PaperRefContext.Provider value={open}>
      <SkylabMarkdown>{CELL}</SkylabMarkdown>
    </PaperRefContext.Provider>,
  )
  const links = screen.getAllByRole('link')
  expect(links.map((link) => link.textContent)).toEqual([
    'Eq. (3)',
    'Section 2',
    'Algorithm 1',
    "Gymnasium's CartPole",
  ])
  links.slice(0, 3).forEach((link) => fireEvent.click(link))
  expect(open.mock.calls.map(([target]) => target)).toEqual([
    'equation:3',
    'section:2',
    'id:alg1|algorithm:1',
  ])
  expect(links[3].getAttribute('target')).toBe('_blank')
  expect(document.querySelector('.katex')).toBeTruthy()
})

it('keeps places as words, and every link in a new tab, with no paper', () => {
  render(<SkylabMarkdown>{CELL}</SkylabMarkdown>)
  const links = screen.getAllByRole('link')
  expect(links.map((link) => link.textContent)).toEqual(['Algorithm 1', "Gymnasium's CartPole"])
  for (const link of links) expect(link.getAttribute('target')).toBe('_blank')
})
