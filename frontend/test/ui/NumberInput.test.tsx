// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * NumberInput: shows what's typed while focused — an empty field and an
 * out-of-bounds number included — reports the number clamped into bounds, and
 * shows the reported value on blur, Enter, or when its owner changes it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import NumberInput from '../../src/ui/NumberInput'

afterEach(cleanup)

/**
 * An owner that keeps its value on a cleared field, as a library count does.
 *
 * @param props         The harness's props.
 * @param props.initial The starting value.
 * @param props.report  Spy on every reported value.
 * @returns The input, plus a button that resets it from outside.
 */
function Owner({ initial, report }: { initial: number; report: (value: number | '') => void }) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <NumberInput
        value={value}
        min={1}
        max={254}
        onChange={(next) => {
          report(next)
          if (next !== '') setValue(next)
        }}
      />
      <button type="button" onClick={() => setValue(initial)}>
        Reset
      </button>
    </>
  )
}

/** The field. */
const field = () => screen.getByRole('spinbutton') as HTMLInputElement

it('can be emptied and retyped, reporting each number clamped', () => {
  const report = vi.fn()
  render(<Owner initial={254} report={report} />)
  for (const raw of ['25', '2', '', '3', '30', '300']) {
    fireEvent.change(field(), { target: { value: raw } })
    expect(field().value).toBe(raw)
  }
  expect(report.mock.calls.map(([value]) => value)).toEqual([25, 2, '', 3, 30, 254])
  fireEvent.blur(field())
  expect(field().value).toBe('254')
})

it('puts the value back when left empty, and settles on Enter', () => {
  render(<Owner initial={120} report={vi.fn()} />)
  fireEvent.change(field(), { target: { value: '' } })
  fireEvent.blur(field())
  expect(field().value).toBe('120')
  fireEvent.change(field(), { target: { value: '0' } })
  expect(field().value).toBe('0')
  fireEvent.keyDown(field(), { key: 'Enter' })
  expect(field().value).toBe('1')
})

it('follows its owner when the value changes from outside', () => {
  render(<Owner initial={120} report={vi.fn()} />)
  fireEvent.change(field(), { target: { value: '90' } })
  fireEvent.click(screen.getByText('Reset')) // Discard, or a unit switch lowering a size
  expect(field().value).toBe('120')
})
