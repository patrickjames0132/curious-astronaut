// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Compact author metadata with an accessible disclosure for the complete list.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import AuthorList from '../../src/ui/AuthorList'

afterEach(cleanup)

it('shows short author lists without a disclosure', () => {
  render(<AuthorList authors="Alice, Bob" />)
  expect(screen.getByText('Alice, Bob')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
})

it('expands the full original list and collapses back to an ellipsis', () => {
  const authors = Array.from({ length: 40 }, (_, index) => `Author ${index}`).join(', ')
  render(<AuthorList authors={authors} />)
  const toggle = screen.getByRole('button', { name: 'Show all authors' })
  const text = document.getElementById(toggle.getAttribute('aria-controls')!)!
  expect(text.textContent!.length).toBeLessThanOrEqual(161)
  expect(text.textContent).toMatch(/…$/)
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(toggle)
  expect(text.textContent).toBe(authors)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }))
  expect(text.textContent).toMatch(/…$/)
})

it('collapses when different authors arrive and handles text without separators', () => {
  const { rerender } = render(<AuthorList authors={'LongName'.repeat(40)} />)
  fireEvent.click(screen.getByRole('button'))
  rerender(<AuthorList authors={'OtherName'.repeat(40)} />)
  expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('false')
  expect(screen.getByText(`${'OtherName'.repeat(40).slice(0, 160)}…`)).toBeTruthy()
})

it('keeps the whole list up while the line eases shut, so it never snaps back', () => {
  const authors = Array.from({ length: 40 }, (_, index) => `Author ${index}`).join(', ')
  const { container } = render(
    <div>
      <AuthorList authors={authors} />
    </div>,
  )
  const line = container.firstElementChild as HTMLElement
  // The line is as tall as the text it holds: a long list wraps to more lines.
  vi.spyOn(line, 'getBoundingClientRect').mockImplementation(
    () => ({ height: (line.textContent ?? '').length > 200 ? 80 : 20 }) as DOMRect,
  )
  const easing = { onfinish: null as null | (() => void), cancel: vi.fn() }
  const animate = vi.fn(() => easing)
  line.animate = animate as unknown as HTMLElement['animate']
  const toggle = screen.getByRole('button', { name: 'Show all authors' })
  const text = document.getElementById(toggle.getAttribute('aria-controls')!)!

  fireEvent.click(toggle)
  fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }))
  // Eased from the whole list's height down to the preview's…
  expect(animate).toHaveBeenLastCalledWith(
    [
      { height: '80px', overflow: 'hidden' },
      { height: '20px', overflow: 'hidden' },
    ],
    expect.anything(),
  )
  // …with the whole list still there to be clipped, until it gets there.
  expect(text.textContent).toBe(authors)
  // It holds the end height until the preview is in, then lets go: no frame
  // of the whole list at full height in between.
  expect(animate).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.objectContaining({ fill: 'forwards' }),
  )
  act(() => easing.onfinish?.())
  expect(text.textContent).toMatch(/…$/)
  expect(easing.cancel).toHaveBeenCalled()
})
