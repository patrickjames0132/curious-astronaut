/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The line under a lesson: what it was grounded in, the paper's full text
 * (v10.27.0), the reader's library (v9.76.0), or both.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LessonGrounding from '../../src/knowledge/LessonGrounding'

afterEach(cleanup)

const source = { source: 1, title: 'Sutton & Barto', passages: 1, pages: [3], hits: [] }

describe('LessonGrounding', () => {
  it('names the paper it was read from, opening its Reader', () => {
    const onOpenPaper = vi.fn()
    const { container } = render(
      <LessonGrounding
        grounding={{ sources: [], refs: {}, paper: 'Playing Atari' }}
        onOpenPaper={onOpenPaper}
      />,
    )
    expect(container.textContent).toBe('grounded in Playing Atari ✦')
    fireEvent.click(screen.getByRole('button', { name: 'Playing Atari' }))
    expect(onOpenPaper).toHaveBeenCalledOnce()
  })

  it('names the document and the place a section was read from (2026-12-27)', () => {
    const onOpenPaper = vi.fn()
    const { container } = render(
      <LessonGrounding
        grounding={{ sources: [], refs: {}, paper: 'Attention Is All You Need', place: '§3.2.1' }}
        onOpenPaper={onOpenPaper}
      />,
    )
    expect(container.textContent).toBe('grounded in Attention Is All You Need, §3.2.1 ✦')
    const link = screen.getByRole('button', { name: 'Attention Is All You Need, §3.2.1' })
    expect(link.getAttribute('title')).toBe('Open it in the Reader, at this section')
    fireEvent.click(link)
    expect(onOpenPaper).toHaveBeenCalledOnce()
  })

  it('names the paper and the library together, the library folding open', () => {
    const { container } = render(
      <LessonGrounding
        grounding={{ sources: [source], refs: {}, paper: 'Playing Atari' }}
        onOpenPaper={() => {}}
      />,
    )
    expect(container.textContent).toContain('grounded in Playing Atari and ▸1 of your sources ✦')
    expect(screen.getByRole('button', { name: /1 of your sources ✦/ })).toBeTruthy()
  })

  it('says the library alone as before, and nothing for neither', () => {
    render(<LessonGrounding grounding={{ sources: [source], refs: {} }} />)
    expect(screen.getByRole('button', { name: /grounded in 1 of your sources ✦/ })).toBeTruthy()
    cleanup()
    const { container } = render(<LessonGrounding grounding={{ sources: [], refs: {} }} />)
    expect(container.innerHTML).toBe('')
  })
})
