// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * SessionRow's ⋮ menu floats free of its list: it's placed from the row's
 * on-screen box, under the row when the window has room and above it when it
 * doesn't, and a scroll that moves the row closes it while one elsewhere
 * doesn't. jsdom lays nothing out, so the row's box and the menu's height are
 * stubbed.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import SessionRow from '../../src/shell/SessionRow'

/** The menu's stubbed height, in px. */
const MENU_HEIGHT = 100

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/**
 * Render a row whose box spans the given vertical range and open its menu.
 *
 * @param rowTop The row's top edge, in viewport px.
 * @returns The open menu.
 */
function openMenuAt(rowTop: number): HTMLElement {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(MENU_HEIGHT)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    top: rowTop,
    bottom: rowTop + 30,
    left: 10,
    right: 300,
    width: 290,
    height: 30,
    x: 10,
    y: rowTop,
    toJSON: () => ({}),
  })
  render(
    <SessionRow
      session={{ name: 'DQN Papers' }}
      active={false}
      onOpen={() => {}}
      onRename={() => {}}
      onDelete={() => {}}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Options for DQN Papers' }))
  return screen.getByRole('menu')
}

describe('SessionRow menu placement', () => {
  it('opens under the row when the window has room', () => {
    const menu = openMenuAt(100)
    expect(menu.style.top).toBe('130px')
    expect(menu.style.bottom).toBe('')
    expect(menu.style.right).toBe(`${window.innerWidth - 300 + 4}px`)
    expect(menu.style.visibility).toBe('')
  })

  it('opens above the row near the window bottom, rather than past it', () => {
    const rowTop = window.innerHeight - 40
    const menu = openMenuAt(rowTop)
    expect(menu.style.top).toBe('')
    expect(menu.style.bottom).toBe(`${window.innerHeight - rowTop}px`)
  })

  it('closes when its list scrolls, but not when something else does', () => {
    openMenuAt(100)
    const row = screen.getByRole('menu').closest('.rail-session')
    const elsewhere = document.createElement('div')
    document.body.appendChild(elsewhere)
    act(() => {
      elsewhere.dispatchEvent(new Event('scroll'))
    })
    expect(screen.getByRole('button', { name: 'Options for DQN Papers' })).toHaveProperty(
      'ariaExpanded',
      'true',
    )
    act(() => {
      row?.parentElement?.dispatchEvent(new Event('scroll'))
    })
    expect(screen.getByRole('button', { name: 'Options for DQN Papers' })).toHaveProperty(
      'ariaExpanded',
      'false',
    )
    elsewhere.remove()
  })
})
