// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Library's per-source re-chunk form, and the one-line summary of a spec.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ChunkSpec } from '../../src/api'
import RechunkForm from '../../src/library/RechunkForm'
import { describeSpec, fitSize, withUnit } from '../../src/library/chunking'

afterEach(cleanup)

const INITIAL: ChunkSpec = { strategy: 'fixed', unit: 'characters', size: 900, overlap: 150 }

it('starts from the given spec and submits the edited one', () => {
  const onSubmit = vi.fn()
  render(
    <RechunkForm
      initial={INITIAL}
      maxTokens={254}
      disabled={false}
      onSubmit={onSubmit}
      onCancel={vi.fn()}
    />,
  )
  fireEvent.change(screen.getByLabelText('Strategy'), { target: { value: 'section' } })
  fireEvent.change(screen.getByLabelText('Measure in'), { target: { value: 'tokens' } })
  fireEvent.change(screen.getByLabelText('Size'), { target: { value: '200' } })
  fireEvent.change(screen.getByLabelText('Overlap'), { target: { value: '30' } })
  fireEvent.click(screen.getByRole('button', { name: 'Re-chunk' }))
  expect(onSubmit).toHaveBeenCalledWith({
    strategy: 'section',
    unit: 'tokens',
    size: 200,
    overlap: 30,
  })
})

it('explains the chosen strategy under the fields', () => {
  render(
    <RechunkForm
      initial={INITIAL}
      maxTokens={254}
      disabled={false}
      onSubmit={vi.fn()}
      onCancel={vi.fn()}
    />,
  )
  fireEvent.change(screen.getByLabelText('Strategy'), { target: { value: 'paragraph' } })
  expect(screen.getByText(/Keeps paragraphs whole/)).toBeTruthy()
})

it('refuses an overlap as big as the size', () => {
  const onSubmit = vi.fn()
  render(
    <RechunkForm
      initial={INITIAL}
      maxTokens={254}
      disabled={false}
      onSubmit={onSubmit}
      onCancel={vi.fn()}
    />,
  )
  fireEvent.change(screen.getByLabelText('Overlap'), { target: { value: '900' } })
  const button = screen.getByRole('button', { name: 'Re-chunk' }) as HTMLButtonElement
  expect(button.disabled).toBe(true)
  expect(button.title).toMatch(/smaller than the size/)
})

it('locks while another re-chunk runs, and cancels', () => {
  const onCancel = vi.fn()
  const { rerender } = render(
    <RechunkForm
      initial={INITIAL}
      maxTokens={254}
      disabled
      onSubmit={vi.fn()}
      onCancel={onCancel}
    />,
  )
  expect((screen.getByRole('button', { name: 'Re-chunk' }) as HTMLButtonElement).disabled).toBe(
    true,
  )
  rerender(
    <RechunkForm
      initial={INITIAL}
      maxTokens={254}
      disabled={false}
      onSubmit={vi.fn()}
      onCancel={onCancel}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(onCancel).toHaveBeenCalled()
})

it('summarizes a spec in one line', () => {
  expect(describeSpec({ strategy: 'section', unit: 'tokens', size: 200, overlap: 30 })).toBe(
    'Sections · 200 tokens',
  )
  expect(describeSpec(INITIAL)).toBe('Fixed size · 900 characters')
})

/** The size field's current value, as a number. */
function sizeValue(): number {
  return Number((screen.getByLabelText('Size') as HTMLInputElement).value)
}

it('never takes a size of 0, or a cleared field, as the size', () => {
  render(
    <RechunkForm
      initial={INITIAL}
      maxTokens={254}
      disabled={false}
      onSubmit={vi.fn()}
      onCancel={vi.fn()}
    />,
  )
  const size = screen.getByLabelText('Size')
  fireEvent.change(size, { target: { value: '0' } })
  fireEvent.blur(size)
  expect(sizeValue()).toBe(1)
  fireEvent.change(size, { target: { value: '400' } })
  fireEvent.change(size, { target: { value: '' } })
  expect((size as HTMLInputElement).value).toBe('') // empty while retyping…
  fireEvent.blur(size)
  expect(sizeValue()).toBe(400) // …and kept, not read as 0, if left empty
})

it('caps a size in tokens at what the model reads, and lowers it on switching unit', () => {
  const onSubmit = vi.fn()
  render(
    <RechunkForm
      initial={INITIAL}
      maxTokens={254}
      disabled={false}
      onSubmit={onSubmit}
      onCancel={vi.fn()}
    />,
  )
  fireEvent.change(screen.getByLabelText('Measure in'), { target: { value: 'tokens' } })
  expect(sizeValue()).toBe(254) // 900 characters don't become 900 tokens
  expect((screen.getByLabelText('Size') as HTMLInputElement).max).toBe('254')
  fireEvent.change(screen.getByLabelText('Size'), { target: { value: '1000' } })
  fireEvent.blur(screen.getByLabelText('Size'))
  expect(sizeValue()).toBe(254)
  fireEvent.change(screen.getByLabelText('Measure in'), { target: { value: 'characters' } })
  fireEvent.change(screen.getByLabelText('Size'), { target: { value: '1000' } })
  fireEvent.blur(screen.getByLabelText('Size'))
  expect(sizeValue()).toBe(1000) // characters have no cap
})

it('opens a recorded token size above the cap already lowered', () => {
  const recorded: ChunkSpec = { strategy: 'fixed', unit: 'tokens', size: 512, overlap: 50 }
  render(
    <RechunkForm
      initial={recorded}
      maxTokens={254}
      disabled={false}
      onSubmit={vi.fn()}
      onCancel={vi.fn()}
    />,
  )
  expect(sizeValue()).toBe(254)
})

it('fits sizes: whole, at least 1, capped only in tokens and only when the cap is known', () => {
  expect(fitSize(0, 'characters', 254)).toBe(1)
  expect(fitSize(-5, 'tokens', 254)).toBe(1)
  expect(fitSize(12.6, 'characters', 254)).toBe(13)
  expect(fitSize(5000, 'characters', 254)).toBe(5000)
  expect(fitSize(5000, 'tokens', 254)).toBe(254)
  expect(fitSize(5000, 'tokens', null)).toBe(5000) // model not loaded: ingestion clamps
  expect(withUnit(INITIAL, 'tokens', 254)).toEqual({ ...INITIAL, unit: 'tokens', size: 254 })
  expect(withUnit({ ...INITIAL, overlap: 600 }, 'tokens', 254).overlap).toBe(253)
})

it('submits the capped size even while 1000 is still typed in the field', () => {
  const onSubmit = vi.fn()
  render(
    <RechunkForm
      initial={{ ...INITIAL, unit: 'tokens', size: 200, overlap: 20 }}
      maxTokens={254}
      disabled={false}
      onSubmit={onSubmit}
      onCancel={vi.fn()}
    />,
  )
  fireEvent.change(screen.getByLabelText('Size'), { target: { value: '1000' } })
  fireEvent.submit(screen.getByLabelText('Size').closest('form') as HTMLFormElement)
  expect(onSubmit).toHaveBeenCalledWith({
    strategy: 'fixed',
    unit: 'tokens',
    size: 254,
    overlap: 20,
  })
})
