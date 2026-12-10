// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Nova's run mode and budget (Skylab stage 5) — Ask by default, kept in this browser,
 *   each budget clamped to its bounds, and the spike's flag read once as the starting mode.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, expect, it } from 'vitest'
import {
  DEFAULT_BUDGET,
  reloadRunSettingsForTest,
  runSettings,
  setRunSettings,
} from '../../src/skylab/runSettings'

afterEach(() => {
  localStorage.clear()
  reloadRunSettingsForTest()
})

it('asks before running by default, with the default budget', () => {
  reloadRunSettingsForTest()
  expect(runSettings()).toEqual({ mode: 'ask', budget: DEFAULT_BUDGET })
})

it('keeps a change in this browser, each budget clamped', () => {
  setRunSettings({ mode: 'autonomous', budget: { runs: 500, minutes: 0 } })
  expect(runSettings()).toEqual({
    mode: 'autonomous',
    budget: { runs: 100, attempts: DEFAULT_BUDGET.attempts, minutes: 1 },
  })
  reloadRunSettingsForTest()
  expect(runSettings().mode).toBe('autonomous')
  expect(runSettings().budget.runs).toBe(100)
})

it('starts from the spike’s flag, then forgets it', () => {
  localStorage.setItem('skylab.runMode', 'autonomous')
  reloadRunSettingsForTest()
  expect(runSettings().mode).toBe('autonomous')
  setRunSettings({ budget: { attempts: 5 } })
  expect(localStorage.getItem('skylab.runMode')).toBeNull()
  reloadRunSettingsForTest()
  expect(runSettings()).toMatchObject({ mode: 'autonomous', budget: { attempts: 5 } })
})

it('falls back to the defaults over broken storage', () => {
  localStorage.setItem('skylab.run', '{not json')
  reloadRunSettingsForTest()
  expect(runSettings()).toEqual({ mode: 'ask', budget: DEFAULT_BUDGET })
})
