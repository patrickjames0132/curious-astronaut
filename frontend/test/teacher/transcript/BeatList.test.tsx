// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The lecture's beats: a guided read's beat (v8.50.0) lights a passage, so
 * it is a control without papers, and the lit one steps Back / Next, by
 * button or, while the lecture has focus, by ← / →. A beat's figure (v9.68.0)
 * leads to its paper from its label, as an answer's does.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import { store } from '../../../src/store'
import type { Beat } from '../../../src/api'
import BeatList from '../../../src/teacher/transcript/BeatList'

afterEach(cleanup)

const BEATS: Beat[] = [
  { heading: 'Queries', text: 'A query asks.', node_ids: [], quote: 'mapping a query' },
  { heading: 'The equation', text: 'Read it.', node_ids: [], labels: ['(1)'] },
  { heading: 'In closing', text: 'That is the idea.', node_ids: [] },
]

it('lets a guided read’s beats be clicked, and steps from the lit one', () => {
  Element.prototype.scrollIntoView = vi.fn()
  const clicked = vi.fn()
  const stepped = vi.fn()
  const { container, rerender } = render(
    <BeatList
      beats={BEATS}
      activeBeat={0}
      onBeatClick={clicked}
      onStep={stepped}
      onEnlarge={() => {}}
    />,
  )
  const items = Array.from(container.querySelectorAll('li.beat'))
  // A passage to light makes a beat a control; the closing one has none.
  expect(items.map((item) => item.classList.contains('paperless'))).toEqual([false, false, true])
  fireEvent.click(items[1])
  expect(clicked).toHaveBeenCalledWith(1, BEATS[1])
  // Back / Next on the lit beat only, Back off at the first.
  expect(screen.getByText('1 of 3')).toBeTruthy()
  expect((screen.getByRole('button', { name: '‹ Back' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Next ›' }))
  expect(stepped).toHaveBeenCalledWith(0, 1)
  expect(clicked).toHaveBeenCalledTimes(1)
  // At the last, Next is off; and it's kept in view in the chat.
  rerender(
    <BeatList
      beats={BEATS}
      activeBeat={2}
      onBeatClick={clicked}
      onStep={stepped}
      onEnlarge={() => {}}
    />,
  )
  expect((screen.getByRole('button', { name: 'Next ›' }) as HTMLButtonElement).disabled).toBe(true)
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
})

it('shows no steps without a way to step (a graph lecture)', () => {
  render(<BeatList beats={BEATS} activeBeat={0} onBeatClick={() => {}} onEnlarge={() => {}} />)
  expect(screen.queryByRole('button', { name: 'Next ›' })).toBeNull()
})

it('steps with ← / → only while the lecture has focus (v9.28.0)', () => {
  Element.prototype.scrollIntoView = vi.fn()
  const stepped = vi.fn()
  const { container } = render(
    <>
      <input aria-label="elsewhere" />
      <BeatList
        beats={BEATS}
        activeBeat={1}
        onBeatClick={() => {}}
        onStep={stepped}
        onEnlarge={() => {}}
      />
    </>,
  )
  const list = container.querySelector('ol.beats') as HTMLOListElement
  // Not focused: the arrows belong to whatever is.
  fireEvent.keyDown(window, { key: 'ArrowRight' })
  fireEvent.keyDown(screen.getByLabelText('elsewhere'), { key: 'ArrowRight' })
  expect(stepped).not.toHaveBeenCalled()
  // A click on a beat focuses the list; then the arrows step it.
  expect(list.tabIndex).toBe(-1)
  list.focus()
  fireEvent.keyDown(list, { key: 'ArrowRight' })
  expect(stepped).toHaveBeenLastCalledWith(1, 1)
  fireEvent.keyDown(list, { key: 'ArrowLeft' })
  expect(stepped).toHaveBeenLastCalledWith(1, -1)
  // From the Back / Next buttons too: they sit inside the list.
  fireEvent.keyDown(screen.getByRole('button', { name: 'Next ›' }), { key: 'ArrowRight' })
  expect(stepped).toHaveBeenCalledTimes(3)
  // A modified press is the browser's (⌘← is history-back).
  fireEvent.keyDown(list, { key: 'ArrowLeft', metaKey: true })
  fireEvent.keyDown(list, { key: 'ArrowLeft', altKey: true })
  expect(stepped).toHaveBeenCalledTimes(3)
})

it('does not step past either end with the arrows', () => {
  const stepped = vi.fn()
  const { container, rerender } = render(
    <BeatList
      beats={BEATS}
      activeBeat={0}
      onBeatClick={() => {}}
      onStep={stepped}
      onEnlarge={() => {}}
    />,
  )
  const list = container.querySelector('ol.beats') as HTMLOListElement
  fireEvent.keyDown(list, { key: 'ArrowLeft' })
  rerender(
    <BeatList
      beats={BEATS}
      activeBeat={2}
      onBeatClick={() => {}}
      onStep={stepped}
      onEnlarge={() => {}}
    />,
  )
  fireEvent.keyDown(list, { key: 'ArrowRight' })
  expect(stepped).not.toHaveBeenCalled()
})

it('is not focusable, and ignores arrows, without a way to step', () => {
  const clicked = vi.fn()
  const { container } = render(
    <BeatList beats={BEATS} activeBeat={0} onBeatClick={clicked} onEnlarge={() => {}} />,
  )
  const list = container.querySelector('ol.beats') as HTMLOListElement
  expect(list.hasAttribute('tabindex')).toBe(false)
  fireEvent.keyDown(list, { key: 'ArrowRight' })
  expect(clicked).not.toHaveBeenCalled()
})

it('gives a beat’s figure its label and a link to its paper (v9.68.0)', () => {
  const beats: Beat[] = [
    {
      heading: 'The network',
      text: 'One net.',
      node_ids: [],
      figure: {
        image: '/proxy',
        caption: 'The network.',
        number: 1,
        label: 'Figure 2',
        link: 'https://arxiv.org/abs/1312.5602',
        paper: 'p1',
      },
    },
  ]
  render(
    <Provider store={store}>
      <BeatList beats={beats} activeBeat={null} onEnlarge={() => {}} />
    </Provider>,
  )
  const label = screen.getByRole('link', { name: 'Figure 2' })
  expect(label.getAttribute('href')).toBe('https://arxiv.org/abs/1312.5602')
  expect(label.getAttribute('title')).toMatch(/in a thread here/)
})
