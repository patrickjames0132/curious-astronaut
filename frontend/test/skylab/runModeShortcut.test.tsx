// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Skylab's view lends Nova's bar the run mode (stage 5) — the ▷ switch and Shift+Tab,
 *   both for a notebook only, and the line over the bar naming the mode.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import type { ReactNode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import workspace from '../../src/store/workspace'
import transcript from '../../src/store/transcript'
import explorations from '../../src/store/explorations'
import { useSkylabView } from '../../src/skylab/useSkylabView'
import { showFile } from '../../src/skylab/onScreen'
import { reloadRunSettingsForTest, runSettings } from '../../src/skylab/runSettings'
import { fakeCells, fakeNote } from './notebook/fakeCells'

let hide: () => void = () => {}

afterEach(() => {
  hide()
  vi.restoreAllMocks()
  localStorage.clear()
  reloadRunSettingsForTest()
})

/**
 * Render the view's hook in a store.
 *
 * @returns The hook's result.
 */
function renderView() {
  const store = configureStore({ reducer: { workspace, transcript, explorations } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  return renderHook(() => useSkylabView(true, 's2'), { wrapper }).result
}

it('switches the mode on Shift+Tab beside a notebook, and says which it is', () => {
  vi.spyOn(api, 'fetchSkylabPaper').mockResolvedValue(null as never)
  const fake = fakeCells('a = 1')
  hide = showFile({ path: 'n.ipynb', content: () => '', cells: fake.cells })
  const view = renderView()
  expect(view.current?.barControl).toBeDefined()
  expect(view.current?.copy.context).toContain('Accept edits (⇧Tab)')
  act(() => view.current?.onShiftTab?.())
  expect(runSettings().mode).toBe('autonomous')
  expect(view.current?.copy.context).toContain('Autonomous (⇧Tab)')
  act(() => view.current?.onShiftTab?.())
  expect(runSettings().mode).toBe('ask')
})

it('has no mode beside a note', () => {
  vi.spyOn(api, 'fetchSkylabPaper').mockResolvedValue(null as never)
  const { note } = fakeNote('# SAC')
  hide = showFile({ path: 'sac.md', content: note.text, note })
  const view = renderView()
  expect(view.current?.barControl).toBeUndefined()
  expect(view.current?.onShiftTab).toBeUndefined()
})
