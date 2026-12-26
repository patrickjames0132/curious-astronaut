/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The line under a lesson: what it was grounded in, the paper's full text
 * (v10.16.0), the reader's library (v9.76.0), or both.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import LessonGrounding from '../../src/knowledge/LessonGrounding'

afterEach(cleanup)

const source = { source: 1, title: 'Sutton & Barto', passages: 1, pages: [3], hits: [] }

describe('LessonGrounding', () => {
  it('says a lesson was read from the paper, on a plain line', () => {
    render(<LessonGrounding grounding={{ sources: [], refs: {}, paper: 'Playing Atari' }} />)
    const line = screen.getByText('grounded in the paper ✦')
    expect(line.getAttribute('title')).toBe('Taught from the full text of “Playing Atari”')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('names the paper and the library together, folding open to the library', () => {
    render(<LessonGrounding grounding={{ sources: [source], refs: {}, paper: 'Playing Atari' }} />)
    expect(
      screen.getByRole('button', { name: /grounded in the paper and 1 of your sources ✦/ }),
    ).toBeTruthy()
  })

  it('shows nothing for a lesson grounded in neither', () => {
    const { container } = render(<LessonGrounding grounding={{ sources: [], refs: {} }} />)
    expect(container.innerHTML).toBe('')
  })
})
