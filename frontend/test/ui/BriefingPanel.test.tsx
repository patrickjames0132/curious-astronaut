// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The shared briefing panel (Frontier's and the Criticisms card's): leaving mid-write and coming back.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import BriefingPanel, {
  CiteButton,
  forgetBriefingPanels,
  type BriefingSource,
} from '../../src/ui/BriefingPanel'

afterEach(() => {
  cleanup()
  forgetBriefingPanels()
})

interface Brief {
  summary: string
}

/**
 * A source whose writes the test finishes by hand, streaming as told.
 *
 * @param kept The briefing the server kept, if any.
 * @returns The source, and how to stream and finish the write out.
 */
function scripted(kept: Brief | null) {
  let finish: (brief: Brief) => void = () => {}
  let stream: (text: string) => void = () => {}
  const source: BriefingSource<Brief> = {
    key: 'test|paper',
    busyKey: 'test:paper:briefing',
    write: (_fresh, onSummary) => {
      stream = onSummary
      return new Promise((resolve) => (finish = resolve))
    },
    peek: async () => kept,
  }
  return { source, stream: (text: string) => stream(text), finish: (brief: Brief) => finish(brief) }
}

/**
 * Mount the panel on a source.
 *
 * @param source The source.
 * @returns The render.
 */
function mount(source: BriefingSource<Brief>) {
  return render(
    <BriefingPanel<Brief>
      source={source}
      ready
      tour="test-briefing"
      className="test-briefing"
      defaultOpen
      meta={(brief) => (brief ? 'written' : 'none yet')}
      writeTitle="Write it"
      againTitle="Write it again"
      emptyText="Nothing."
      renderCite={(number) => <CiteButton number={number} title="cited" onClick={() => {}} />}
    />,
  )
}

it('shows a write still out, not the old text, after leaving and coming back', async () => {
  const { source, stream, finish } = scripted({ summary: 'The old briefing.' })
  const first = mount(source)
  expect(await screen.findByText('The old briefing.')).toBeTruthy()
  // Write again, then leave mid-write.
  fireEvent.click(screen.getByRole('button', { name: 'Write again' }))
  act(() => stream('The new one, so far'))
  first.unmount()
  // Back: still writing, the stream where it was, the old text gone
  // (Patrick, 2026-12-22: Frontier was fixed; the Criticisms copy wasn't).
  mount(source)
  expect(screen.getByText(/Writing/)).toBeTruthy()
  expect(screen.getByText('The new one, so far')).toBeTruthy()
  expect(screen.queryByText('The old briefing.')).toBeNull()
  // And the write lands on the remounted panel.
  await act(async () => finish({ summary: 'The new one [1].' }))
  expect(screen.getByText(/The new one/).textContent).toBe('The new one 1.')
  expect(screen.getByRole('button', { name: '1' })).toBeTruthy()
  expect(screen.queryByText(/Writing/)).toBeNull()
})

it('keeps the fold open as the stream gives way to the briefing', async () => {
  const { source, stream, finish } = scripted(null)
  mount(source)
  fireEvent.click(await screen.findByRole('button', { name: 'Write briefing' }))
  act(() => stream('So far [1]'))
  // The stream is in the fold the briefing will land in.
  const fold = screen.getByText(/So far/).closest('.fold')
  expect(fold).toBeTruthy()
  await act(async () => finish({ summary: 'Done [1].' }))
  // The same fold, never closed, now holding the briefing (Patrick,
  // 2026-12-22: it shut and eased open again).
  expect(screen.getByText(/Done/).closest('.fold')).toBe(fold)
  expect(fold!.classList.contains('closing')).toBe(false)
})
