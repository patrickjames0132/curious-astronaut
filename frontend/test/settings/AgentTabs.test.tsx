// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The agent tabs' sideways row: which ends fade, that the wheel moves it, and
 * that picking a tab past an end brings it into view.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AgentTabs from '../../src/settings/AgentTabs'

afterEach(cleanup)

/**
 * Render three tabs in a row 100px wide holding 300px of them.
 *
 * @returns The row, and the select callback's spy.
 */
function renderNarrow() {
  const onSelect = vi.fn()
  const props = { names: ['One', 'Two', 'Three'], idBase: 'tabs', onSelect }
  const view = render(<AgentTabs {...props} selected="One" />)
  const row = screen.getByRole('tablist')
  Object.defineProperty(row, 'clientWidth', { value: 100 })
  Object.defineProperty(row, 'scrollWidth', { value: 300 })
  // jsdom lays nothing out and, unlike a browser, lets a row scroll below 0.
  row.scrollLeft = 0
  fireEvent.scroll(row)
  return {
    row,
    onSelect,
    select: (name: string) => view.rerender(<AgentTabs {...props} selected={name} />),
  }
}

describe('AgentTabs', () => {
  it('fades only the ends with tabs past them', () => {
    const { row } = renderNarrow()
    expect(row.className).toBe('settings-agent-tabs more-right')
    row.scrollLeft = 100
    fireEvent.scroll(row)
    expect(row.className).toBe('settings-agent-tabs more-left more-right')
    row.scrollLeft = 200
    fireEvent.scroll(row)
    expect(row.className).toBe('settings-agent-tabs more-left')
  })

  it('has an arrow only at an end with tabs past it, moving the row that way', () => {
    const { row } = renderNarrow()
    const scrollBy = vi.fn()
    row.scrollBy = scrollBy
    const earlier = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Earlier agents' })
    const later = () => screen.getByRole<HTMLButtonElement>('button', { name: 'More agents' })
    expect([earlier().disabled, later().disabled]).toEqual([true, false])
    fireEvent.click(later())
    expect(scrollBy).toHaveBeenLastCalledWith({ left: 70 })
    row.scrollLeft = 200
    fireEvent.scroll(row)
    expect([earlier().disabled, later().disabled]).toEqual([false, true])
    fireEvent.click(earlier())
    expect(scrollBy).toHaveBeenLastCalledWith({ left: -70 })
  })

  it('moves sideways on an ordinary wheel, leaving a sideways one alone', () => {
    const { row } = renderNarrow()
    const scrollBy = vi.fn()
    row.scrollBy = scrollBy
    fireEvent.wheel(row, { deltaX: 30, deltaY: 0 })
    expect(scrollBy).not.toHaveBeenCalled()
    fireEvent.wheel(row, { deltaY: 30 })
    expect(scrollBy).toHaveBeenCalledWith({ left: 30, behavior: 'instant' })
  })

  it('brings a newly selected tab in from past the end', () => {
    const { row, select } = renderNarrow()
    row.getBoundingClientRect = () => new DOMRect(0, 0, 100, 30)
    screen.getByRole('tab', { name: 'Three' }).getBoundingClientRect = () =>
      new DOMRect(200, 0, 80, 30)
    select('Three')
    expect(row.scrollLeft).toBe(230)
  })

  it('walks the tabs with the arrow keys, wrapping round', () => {
    const { onSelect } = renderNarrow()
    fireEvent.keyDown(screen.getByRole('tab', { name: 'One' }), { key: 'ArrowLeft' })
    expect(onSelect).toHaveBeenCalledWith('Three')
    expect(document.activeElement?.textContent).toBe('Three')
  })
})
