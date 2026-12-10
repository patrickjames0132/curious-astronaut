// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A figure card's way back to its source (v9.35.0): the label and the
 * credit both lead there, a library PDF in the library's own viewer at the
 * figure's page, anything else in a new tab.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import FigCard, { libraryPlace } from '../../src/figures/FigCard'
import { SOURCE_OPEN_EVENT, type SourceOpen } from '../../src/library/viewerRequest'
import type { AnswerFigure } from '../../src/api'

const FIGURE: AnswerFigure = {
  image: '/api/sources/src1/figure/1',
  caption: 'Backprop.',
  title: 'My Textbook',
  label: 'Figure 1.1',
  figure: 1,
  slot: 1,
}

afterEach(() => cleanup())

describe('libraryPlace', () => {
  it('reads a library PDF link as its source and page', () => {
    expect(libraryPlace('/api/sources/src1/pdf#page=12')).toEqual({ sourceId: 'src1', page: 12 })
    expect(libraryPlace('/api/sources/src1/pdf')).toEqual({ sourceId: 'src1', page: undefined })
  })

  it('is null for any other link', () => {
    expect(libraryPlace('https://arxiv.org/abs/1312.5602')).toBeNull()
  })
})

describe('FigCard', () => {
  it('opens a library figure in the library viewer, from its label or its credit', () => {
    const opened = vi.fn()
    const listener = (event: Event) => opened((event as CustomEvent<SourceOpen>).detail)
    window.addEventListener(SOURCE_OPEN_EVENT, listener)
    render(
      <FigCard figure={{ ...FIGURE, link: '/api/sources/src1/pdf#page=12' }} onEnlarge={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('link', { name: 'Figure 1.1' }))
    fireEvent.click(screen.getByRole('link', { name: 'My Textbook' }))
    window.removeEventListener(SOURCE_OPEN_EVENT, listener)
    expect(opened.mock.calls).toEqual([
      [{ sourceId: 'src1', page: 12 }],
      [{ sourceId: 'src1', page: 12 }],
    ])
  })

  it('leads a paper figure to the paper, in a new tab', () => {
    render(
      <FigCard
        figure={{ ...FIGURE, link: 'https://arxiv.org/abs/1312.5602' }}
        onEnlarge={vi.fn()}
      />,
    )
    const credit = screen.getByRole('link', { name: 'My Textbook' })
    expect(credit.getAttribute('href')).toBe('https://arxiv.org/abs/1312.5602')
    expect(credit.getAttribute('target')).toBe('_blank')
  })

  it('stays plain text without a link (a turn saved before them)', () => {
    render(<FigCard figure={FIGURE} onEnlarge={vi.fn()} />)
    expect(screen.queryByRole('link')).toBeNull()
  })
})
