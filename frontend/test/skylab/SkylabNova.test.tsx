// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Tests for the large Nova in an empty Skylab: the way to ask there, the
 * floating astronaut keeping to open files.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { sendLauncherTo, takeLauncherArrival } from '../../src/assistant/launcherBox'
import SkylabNova from '../../src/skylab/SkylabNova'

afterEach(cleanup)

it('opens Nova when clicked, and says when Nova is thinking', () => {
  const onAsk = vi.fn()
  const { rerender } = render(<SkylabNova onAsk={onAsk} />)
  fireEvent.click(screen.getByRole('button', { name: 'Open Nova' }))
  expect(onAsk).toHaveBeenCalledOnce()
  rerender(<SkylabNova onAsk={onAsk} thinking />)
  expect(screen.getByRole('button', { name: 'Open Nova (thinking)' })).toBeTruthy()
})

it('is only a picture while Nova is open, or not set up', () => {
  const { container } = render(<SkylabNova />)
  expect(screen.queryByRole('button')).toBeNull()
  expect(container.querySelector('img')).toBeTruthy()
})

it('keeps its place when a dragged chat closes, sending the astronaut nowhere', () => {
  sendLauncherTo({ left: 5, top: 5, width: 96, height: 96 })
  render(<SkylabNova onAsk={() => {}} />)
  expect(takeLauncherArrival()).toBeNull()
})
