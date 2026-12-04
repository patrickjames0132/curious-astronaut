// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Skylab folder setting — the default written out, not an empty box meaning it;
 *   the default itself, or the box left empty, saving as no setting; another folder saving as typed.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_SKYLAB_DIR, SkylabDirInput } from '../../src/settings/SettingsModal'

afterEach(cleanup)

it('shows the default folder written out, and saves the default as no setting', () => {
  const onChange = vi.fn()
  render(<SkylabDirInput value={null} onChange={onChange} />)
  const box = screen.getByRole('textbox') as HTMLInputElement
  expect(box.value).toBe(DEFAULT_SKYLAB_DIR)
  fireEvent.change(box, { target: { value: '~/Research/Notes' } })
  expect(onChange).toHaveBeenLastCalledWith('~/Research/Notes')
  // Cleared to type another: kept empty while typing, the default once left.
  fireEvent.change(box, { target: { value: '' } })
  expect(onChange).toHaveBeenLastCalledWith(null)
  expect(box.value).toBe('')
  fireEvent.blur(box)
  expect(box.value).toBe(DEFAULT_SKYLAB_DIR)
  fireEvent.change(box, { target: { value: ` ${DEFAULT_SKYLAB_DIR} ` } })
  expect(onChange).toHaveBeenLastCalledWith(null)
})

it('shows a folder set before', () => {
  render(<SkylabDirInput value="/Volumes/Work/Skylab" onChange={() => {}} />)
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('/Volumes/Work/Skylab')
})
