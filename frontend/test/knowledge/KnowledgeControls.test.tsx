// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The course controls' tour staging: the 'controls' stop opens a folded panel
 * and folds it again after, but only when the tour was what opened it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import KnowledgeControls from '../../src/knowledge/KnowledgeControls'

afterEach(cleanup)

/** The controls with no-op handlers, staged or not. */
function controls(stagedOpen?: boolean) {
  return (
    <KnowledgeControls
      view="2d"
      onView={vi.fn()}
      pictures="fit"
      onPictures={vi.fn()}
      onFit={vi.fn()}
      pinnedCount={0}
      onRelease={vi.fn()}
      selectedCount={0}
      onClear={vi.fn()}
      stagedOpen={stagedOpen}
    />
  )
}

describe('KnowledgeControls tour staging', () => {
  it('opens for the tour and folds again after, only if the tour opened it', () => {
    const { container, rerender } = render(controls())
    const panel = () => container.querySelector('.knowledge-controls')!
    expect(panel().hasAttribute('hidden')).toBe(true)

    rerender(controls(true))
    expect(panel().hasAttribute('hidden')).toBe(false)
    rerender(controls(false))
    fireEvent.animationEnd(panel())
    expect(panel().hasAttribute('hidden')).toBe(true)

    // Opened by the reader first: the tour leaves it open.
    fireEvent.click(screen.getByRole('button', { name: 'Open the course controls' }))
    rerender(controls(true))
    rerender(controls(false))
    expect(panel().hasAttribute('hidden')).toBe(false)
  })
})
