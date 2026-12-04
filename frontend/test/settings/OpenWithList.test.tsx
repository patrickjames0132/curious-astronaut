// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: "Open notebooks with", edited as a list as Windows edits the PATH — New adds a row
 *   edited in place, Enter keeps it and Escape drops it; double-click edits; a row left empty goes;
 *   Delete and Move up / down act on the chosen row.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import OpenWithList, { type OpenWithApp } from '../../src/settings/OpenWithList'

afterEach(cleanup)

/**
 * The list, holding its own value as Settings' draft does.
 *
 * @param initial The apps to start with.
 * @returns The change spy.
 */
function mount(initial: OpenWithApp[]) {
  const changed = vi.fn()
  function Harness() {
    const [apps, setApps] = useState(initial)
    return (
      <OpenWithList
        value={apps}
        onChange={(next) => {
          changed(next)
          setApps(next)
        }}
      />
    )
  }
  render(<Harness />)
  return changed
}

const button = (name: string) => screen.getByRole('button', { name })
const rows = () => screen.getAllByRole('option').map((row) => row.textContent)

it('adds a row with New, kept with Enter, dropped with Escape or left empty', () => {
  const changed = mount([])
  fireEvent.click(button('New'))
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Spyder' } })
  fireEvent.change(screen.getByLabelText('Command'), { target: { value: 'spyder {file}' } })
  fireEvent.keyDown(screen.getByLabelText('Command'), { key: 'Enter' })
  expect(changed).toHaveBeenLastCalledWith([{ name: 'Spyder', command: 'spyder {file}' }])
  expect(rows()).toEqual(['Spyderspyder {file}'])

  fireEvent.click(button('New'))
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Half' } })
  fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Escape' })
  fireEvent.click(button('New'))
  fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter' })
  expect(rows()).toEqual(['Spyderspyder {file}'])
  expect(changed).toHaveBeenCalledTimes(1)
})

it('edits a row in place on double-click, and deletes one left empty', () => {
  const changed = mount([
    { name: 'Spyder', command: 'spyder' },
    { name: 'Sublime', command: 'subl' },
  ])
  fireEvent.doubleClick(screen.getAllByRole('option')[0])
  fireEvent.change(screen.getByLabelText('Command'), { target: { value: 'spyder {file}' } })
  fireEvent.keyDown(screen.getByLabelText('Command'), { key: 'Enter' })
  expect(changed).toHaveBeenLastCalledWith([
    { name: 'Spyder', command: 'spyder {file}' },
    { name: 'Sublime', command: 'subl' },
  ])
  fireEvent.doubleClick(screen.getAllByRole('option')[1])
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: '' } })
  fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter' })
  expect(rows()).toEqual(['Spyderspyder {file}'])
})

it('moves and deletes the chosen row, and offers neither with none chosen', () => {
  const changed = mount([
    { name: 'A', command: 'a' },
    { name: 'B', command: 'b' },
  ])
  expect((button('Delete') as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getAllByRole('option')[1])
  expect((button('Move down') as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(button('Move up'))
  expect(rows()).toEqual(['Bb', 'Aa'])
  // The chosen row moved with its choice: Delete takes B.
  fireEvent.click(button('Delete'))
  expect(changed).toHaveBeenLastCalledWith([{ name: 'A', command: 'a' }])
})
