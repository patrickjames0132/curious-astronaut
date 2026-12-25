// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The run mode switch in Nova's bar (Skylab stage 5) — Ask or Autonomous, and in
 *   Autonomous the warning and the budget each answer runs on.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import RunModePicker from '../../src/skylab/RunModePicker'
import { reloadRunSettingsForTest, runSettings } from '../../src/skylab/runSettings'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
  reloadRunSettingsForTest()
})

it('switches to Autonomous, warns, and sets the budget', () => {
  render(<RunModePicker open onOpenChange={() => {}} />)
  expect(screen.getByRole('radio', { name: /Accept edits/ })).toHaveProperty('checked', true)
  // Ask has no budget to set and nothing to warn about.
  expect(screen.queryByRole('group', { name: /budget/ })).toBeNull()
  expect(screen.queryByRole('note')).toBeNull()
  fireEvent.click(screen.getByRole('radio', { name: /Autonomous/ }))
  expect(runSettings().mode).toBe('autonomous')
  expect(screen.getByRole('note').textContent).toContain('with your permissions')
  const runs = screen.getByRole('spinbutton', { name: 'Cell runs' }) as HTMLInputElement
  // Emptied, it stays empty while retyped (it used to snap back to a digit).
  fireEvent.change(runs, { target: { value: '' } })
  expect(runs.value).toBe('')
  expect(runSettings().budget.runs).toBe(20)
  fireEvent.change(runs, { target: { value: '40' } })
  expect(runSettings().budget.runs).toBe(40)
  // No zero, no minus, nothing over the most.
  fireEvent.change(runs, { target: { value: '0' } })
  expect(runs.value).toBe('')
  fireEvent.change(runs, { target: { value: '-5' } })
  expect(runs.value).toBe('5')
  expect(runSettings().budget.runs).toBe(5)
  fireEvent.change(runs, { target: { value: '500' } })
  expect(runSettings().budget.runs).toBe(100)
  // Left empty, a blur puts the saved value back.
  fireEvent.change(runs, { target: { value: '' } })
  fireEvent.blur(runs)
  expect(runs.value).toBe('100')
  // The bar's icon wears Autonomous.
  expect(screen.getByRole('button', { name: /how Nova may run/ }).className).toContain('on')
})

it('opens and closes through the bar', () => {
  const asked: boolean[] = []
  render(<RunModePicker open={false} onOpenChange={(open) => asked.push(open)} />)
  expect(screen.queryByRole('radio')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /how Nova may run/ }))
  expect(asked).toEqual([true])
})

it('says where the code runs when notebooks run on a Jupyter server', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ state: 'ready', detail: '', packages: [], lab: true, server: 'gpu:8888' }),
    ),
  )
  render(<RunModePicker open onOpenChange={() => {}} />)
  fireEvent.click(screen.getByRole('radio', { name: /Autonomous/ }))
  expect(await screen.findByText(/your Jupyter server at gpu:8888/)).toBeTruthy()
  expect(screen.getByRole('note').textContent).not.toContain('with your permissions')
})
