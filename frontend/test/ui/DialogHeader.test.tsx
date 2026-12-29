// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Tests for the house dialog's header: the mark's tile, and Nova by the ✕.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import DialogHeader from '../../src/ui/DialogHeader'

afterEach(cleanup)

describe('DialogHeader', () => {
  it('shows the mark in its tile, and no picture unasked', () => {
    const { container } = render(<DialogHeader icon="✎" title="Rename" onClose={() => {}} />)
    expect(container.querySelector('.dialog-icon')?.textContent).toBe('✎')
    expect(container.querySelector('img')).toBeNull()
  })

  it('shows Nova left of the ✕, the tile kept, as decoration', () => {
    const { container } = render(
      <DialogHeader icon="✎" art="/nova-skills.webp" title="Skills" onClose={() => {}} />,
    )
    const art = container.querySelector('img')
    expect(art?.getAttribute('src')).toBe('/nova-skills.webp')
    expect(art?.getAttribute('alt')).toBe('')
    expect(art?.nextElementSibling?.className).toBe('dialog-close')
    expect(container.querySelector('.dialog-icon')?.textContent).toBe('✎')
  })

  it('keeps Nova to fade out when the picture is taken away, and brings it back', () => {
    const header = (art?: string) => (
      <DialogHeader icon="✎" art={art} title="Skills" onClose={() => {}} />
    )
    const { container, rerender } = render(header('/nova-skills.webp'))
    rerender(header())
    const art = container.querySelector('img')
    expect(art?.getAttribute('src')).toBe('/nova-skills.webp')
    expect(art?.classList.contains('away')).toBe(true)
    rerender(header('/nova-skills.webp'))
    expect(container.querySelector('img')).toBe(art)
    expect(art?.classList.contains('away')).toBe(false)
  })
})
