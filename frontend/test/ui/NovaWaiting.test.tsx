// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Tests for Nova waiting in an empty dialog: what it leaves behind to fade.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import NovaWaiting from '../../src/ui/NovaWaiting'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  Reflect.deleteProperty(Element.prototype, 'getAnimations')
})

/**
 * A dialog, empty or not.
 *
 * @param empty Whether Nova waits in it.
 * @returns The dialog.
 */
const dialog = (empty: boolean) => (
  <div role="dialog">
    {empty && (
      <NovaWaiting picture="/nova-skills.webp" className="dialog-empty">
        No skills yet.
      </NovaWaiting>
    )}
  </div>
)

it('leaves its picture fading where it stood, the words gone at once', () => {
  Object.assign(Element.prototype, { getAnimations: () => [] })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 98, 110))
  const { container, rerender } = render(dialog(true))
  rerender(dialog(false))
  expect(screen.queryByText('No skills yet.')).toBeNull()
  const ghost = container.querySelector<HTMLImageElement>('.nova-leaving')
  expect(ghost?.getAttribute('src')).toContain('/nova-skills.webp')
  expect(ghost?.style.height).toBe('110px')
  fireEvent.animationEnd(ghost!)
  expect(container.querySelector('.nova-leaving')).toBeNull()
})

it('leaves nothing where no fade can play', () => {
  const { container, rerender } = render(dialog(true))
  rerender(dialog(false))
  expect(container.querySelector('img')).toBeNull()
})
