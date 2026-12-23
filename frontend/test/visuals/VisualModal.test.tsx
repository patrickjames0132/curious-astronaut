// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A visual full screen (v9.109.0): Escape closes it without reaching the page's own
 * Escape, and so does a click on the backdrop, but not a click on the visual (its ✕ is the
 * visual's own, on Nova's bar).
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import VisualModal from '../../src/visuals/VisualModal'

afterEach(cleanup)

it('closes by Escape or the backdrop, and keeps its Escape from the page', () => {
  const close = vi.fn()
  const pageEscape = vi.fn()
  window.addEventListener('keydown', pageEscape)
  render(
    <VisualModal concept="MDP" onClose={close}>
      <p>the visual</p>
    </VisualModal>,
  )
  expect(screen.getByRole('dialog', { name: 'Interactive visual: MDP' })).toBeTruthy()
  fireEvent.click(screen.getByText('the visual'))
  expect(close).not.toHaveBeenCalled()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(close).toHaveBeenCalledTimes(1)
  expect(pageEscape).not.toHaveBeenCalled()
  fireEvent.click(document.querySelector('.vis-modal')!)
  expect(close).toHaveBeenCalledTimes(2)
  window.removeEventListener('keydown', pageEscape)
})
