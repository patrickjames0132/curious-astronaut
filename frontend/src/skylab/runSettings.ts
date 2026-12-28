/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * How much Nova may do in a notebook (Skylab stage 5): the run mode, and
 * the budget an Autonomous answer runs on. Both are set in Nova's panel
 * (`RunModePicker`) and sent with every Skylab question (`askSkylab`); the
 * notebook's header shows the mode while it's Autonomous.
 *
 * - **Accept edits** (the default, Patrick 2026-12-09; called Ask before
 *   running until he renamed it, the wire value is still `ask`): Nova
 *   proposes changes and the reader runs cells.
 * - **Autonomous**: Nova edits the notebook and runs cells itself, within
 *   the budget: cell runs per answer, tries at any one cell, minutes.
 *
 * Kept in this browser (`localStorage`), so the choice holds across
 * reloads; nothing on the server stores it. A browser starts in Accept
 * edits until the reader picks Autonomous (Patrick, 2026-12-27). The
 * spike's old flag (`skylab.runMode`) no longer counts and is cleared, since it
 * started browsers in Autonomous that never chose it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useSyncExternalStore } from 'react'
import type { SkylabRunMode } from '../api'

/** An Autonomous answer's budget: what the server's `RunBudget` reads. */
export interface RunBudget {
  /** Cell runs in the whole answer. */
  runs: number
  /** Runs of any one cell: tries before Nova stops and says what's wrong. */
  attempts: number
  /** The answer's wall clock, in minutes. */
  minutes: number
}

/** The run mode and budget together. */
export interface RunSettings {
  mode: SkylabRunMode
  budget: RunBudget
}

/** The budget's defaults (the OnePager's proposal, settled 2026-12-09). */
export const DEFAULT_BUDGET: RunBudget = { runs: 20, attempts: 3, minutes: 10 }

/** Each budget's least and most: the server clamps to the same. */
export const BUDGET_BOUNDS: Record<keyof RunBudget, [number, number]> = {
  runs: [1, 100],
  attempts: [1, 10],
  minutes: [1, 60],
}

const KEY = 'skylab.run'
/** The spike's old flag: ignored, and cleared on load. */
const SPIKE_KEY = 'skylab.runMode'

const listeners = new Set<() => void>()
let current: RunSettings = load()

/**
 * A stored budget value, clamped; a missing or broken one is the default.
 *
 * @param name Which budget.
 * @param value What was stored.
 * @returns A whole number within its bounds.
 */
function clampBudget(name: keyof RunBudget, value: unknown): number {
  const [least, most] = BUDGET_BOUNDS[name]
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_BUDGET[name]
  return Math.min(most, Math.max(least, Math.round(value)))
}

/**
 * Read the settings from this browser; the defaults without storage.
 *
 * @returns The settings.
 */
function load(): RunSettings {
  try {
    localStorage.removeItem(SPIKE_KEY)
    const stored = localStorage.getItem(KEY)
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<RunSettings> | null
      const budget = (parsed?.budget ?? {}) as Partial<RunBudget>
      return {
        mode: parsed?.mode === 'autonomous' ? 'autonomous' : 'ask',
        budget: {
          runs: clampBudget('runs', budget.runs),
          attempts: clampBudget('attempts', budget.attempts),
          minutes: clampBudget('minutes', budget.minutes),
        },
      }
    }
    return { mode: 'ask', budget: { ...DEFAULT_BUDGET } }
  } catch {
    return { mode: 'ask', budget: { ...DEFAULT_BUDGET } }
  }
}

/**
 * The settings now (for an ask, outside React).
 *
 * @returns The settings.
 */
export function runSettings(): RunSettings {
  return current
}

/**
 * Change the mode or part of the budget, keep it in this browser, and tell
 * whoever shows it.
 *
 * @param change The mode, and/or budget parts, to change.
 * @param change.mode The new mode.
 * @param change.budget The budget parts to change, each clamped.
 */
export function setRunSettings(change: {
  mode?: SkylabRunMode
  budget?: Partial<RunBudget>
}): void {
  const budget = { ...current.budget }
  for (const name of Object.keys(change.budget ?? {}) as (keyof RunBudget)[])
    budget[name] = clampBudget(name, change.budget?.[name])
  current = { mode: change.mode ?? current.mode, budget }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // Not kept past this page; it still holds while the page is open.
  }
  for (const listener of listeners) listener()
}

/**
 * Subscribe to changes, for `useSyncExternalStore`.
 *
 * @param listener Called after each change.
 * @returns The unsubscribe.
 */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * The settings, re-rendering on a change.
 *
 * @returns The settings.
 */
export function useRunSettings(): RunSettings {
  return useSyncExternalStore(subscribe, runSettings, runSettings)
}

/** For tests: read storage again, as a fresh page would. */
export function reloadRunSettingsForTest(): void {
  current = load()
}
