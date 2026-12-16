// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The items behind a count — a source search's passages, listed one by one under their source, each opening the viewer with it lit (v9.61.0).
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FoundSource, TraceEvent } from '../../../src/api'
import { SOURCE_OPEN_EVENT, type SourceOpen } from '../../../src/library/viewerRequest'
import { FoundList, passagesBySource } from '../../../src/teacher/transcript/FoundList'

afterEach(cleanup)

const BOOK: FoundSource = {
  source: 1,
  title: 'reinforcement_learning_an_introduction',
  passages: 2,
  pages: [36, 87],
  hits: [
    { page: 36, text: 'The Bellman\nequation   for v.' },
    { page: 87, text: 'Dynamic programming.' },
  ],
}
const REFS = { '1': { source_id: 'src-rl', title: BOOK.title, pdf: true } }

describe('a source search’s passages', () => {
  it('lists each passage under its source: its page and its words on one line', () => {
    render(<FoundList open sources={[BOOK]} actions={{ sourceRefs: REFS }} />)
    const rows = screen.getAllByRole('listitem').filter((row) => row.className === 'found-passage')
    expect(rows.map((row) => row.textContent)).toEqual([
      'p.36“The Bellman equation for v.”',
      'p.87“Dynamic programming.”',
    ])
  })

  it('opens the viewer at a passage’s page with it lit; ⌘-click keeps the tab', () => {
    render(<FoundList open sources={[BOOK]} actions={{ sourceRefs: REFS }} />)
    const opened = vi.fn()
    window.addEventListener(SOURCE_OPEN_EVENT, opened)
    const link = screen.getByRole('link', { name: /Dynamic programming/ })
    expect(link.getAttribute('href')).toBe('/api/sources/src-rl/pdf#page=87')
    expect(fireEvent.click(link)).toBe(false)
    expect((opened.mock.calls[0][0] as CustomEvent<SourceOpen>).detail).toEqual({
      sourceId: 'src-rl',
      page: 87,
      passages: ['Dynamic programming.'],
    })
    expect(fireEvent.click(link, { metaKey: true })).toBe(true)
    window.removeEventListener(SOURCE_OPEN_EVENT, opened)
    expect(opened).toHaveBeenCalledTimes(1)
  })

  it('lists a save from before the passages travelled by its title alone', () => {
    const { hits: _, ...old } = BOOK
    render(<FoundList open sources={[old]} actions={{ sourceRefs: REFS }} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  it('gathers a turn’s passages by source, across its searches, for its [Sn, p.N]', () => {
    const search = (sources: FoundSource[]): TraceEvent => ({
      action: 'search_sources',
      ok: true,
      sources,
    })
    const trace = [
      search([BOOK]),
      { action: 'read', ok: true } as TraceEvent,
      search([
        { ...BOOK, hits: [{ page: 88, text: 'More.' }] },
        { source: null, title: 'Off list' },
      ]),
    ]
    expect(passagesBySource(trace)).toEqual({
      '1': [...(BOOK.hits ?? []), { page: 88, text: 'More.' }],
    })
    expect(passagesBySource(undefined)).toEqual({})
  })
})
