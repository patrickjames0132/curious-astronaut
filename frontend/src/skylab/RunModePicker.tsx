/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The run mode switch in Nova's bar (Skylab stage 5), beside the model
 * picker, while a notebook is open: **Accept edits** (Nova proposes,
 * the reader runs) or **Autonomous** (Nova edits and runs cells itself),
 * and, in Autonomous, the budget each answer runs on. A round icon like
 * the bar's others; Autonomous wears a dot on it, as a model picked for a
 * chat does. What it sets lives in `runSettings`.
 *
 * The warning is the OnePager's (decision 4, 2026-12-09): on this computer,
 * Autonomous runs model-written code with the reader's own permissions, and
 * the switch says so where it's turned on. Since stage 7 (v10.18.0) notebooks
 * can run on a Jupyter server instead, and then the warning says where the
 * code runs, and what it can reach, rather than warn.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState } from 'react'
import { fetchSkylabPython, type SkylabRunMode } from '../api'
import { usePresence } from '../ui/usePresence'
import { BUDGET_BOUNDS, setRunSettings, useRunSettings, type RunBudget } from './runSettings'

/** The modes, in the order they're offered, with what each means. */
const MODES: { mode: SkylabRunMode; title: string; detail: string }[] = [
  {
    mode: 'ask',
    title: 'Accept edits',
    detail: 'Nova proposes changes in red and green; you accept them and run the cells.',
  },
  {
    mode: 'autonomous',
    title: 'Autonomous',
    detail:
      'Nova edits the notebook and runs cells itself, fixing what fails. When it’s done, keep or revert all it changed.',
  },
]

/** The budget's rows: its name and what one unit of it is. */
const BUDGET_ROWS: { name: keyof RunBudget; label: string; title: string }[] = [
  { name: 'runs', label: 'Cell runs', title: 'How many cells Nova may run in one answer' },
  {
    name: 'attempts',
    label: 'Tries per cell',
    title: 'How many times Nova may run any one cell before it stops and says what’s wrong',
  },
  {
    name: 'minutes',
    label: 'Minutes',
    title: 'How long one answer may spend running; a cell still running then is interrupted',
  },
]

/**
 * One budget's field: a number field with its up and down steppers
 * (Patrick: still incremental), which keeps what's typed as a draft, so it
 * can be emptied and retyped (bound to the clamped value, it snapped back to
 * its first digit). Digits only (no 0, no minus, no decimals or exponent);
 * each whole number of at least `least` is saved as it's typed, capped at
 * `most`. Left empty, Enter, Escape or a blur puts the saved value back.
 *
 * @param props Component props.
 * @param props.value The saved value.
 * @param props.least The smallest allowed.
 * @param props.most The largest allowed.
 * @param props.onCommit Save a value, already in bounds.
 * @returns The field.
 */
function BudgetField({
  value,
  least,
  most,
  onCommit,
}: {
  value: number
  least: number
  most: number
  onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      type="number"
      min={least}
      max={most}
      step={1}
      value={draft ?? String(value)}
      onChange={(event) => {
        // Digits only, without leading zeros: "0", "-3" and "2.5" can't be typed.
        const digits = event.target.value.replace(/\D/g, '').replace(/^0+/, '')
        setDraft(digits)
        const typed = Number(digits)
        if (digits && typed >= least) onCommit(Math.min(most, typed))
      }}
      onKeyDown={(event) => {
        // A number field accepts these; a budget is a whole number above 0.
        if (['-', '+', '.', ',', 'e', 'E'].includes(event.key)) {
          event.preventDefault()
        } else if (event.key === 'Enter' || event.key === 'Escape') {
          event.preventDefault()
          setDraft(null)
        }
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

/**
 * The switch's icon: a play triangle, outlined, in `currentColor` like the
 * bar's other glyphs. It fills its box as the model's network does (it was
 * 10 by 13 of 24, reading small beside it), and sits a little right of
 * centre, where a triangle looks centred: its bulk is on its flat side.
 *
 * @returns The glyph.
 */
function RunGlyph() {
  return (
    <svg
      className="run-glyph"
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M7 4.5v15L19.5 12z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * Render the switch.
 *
 * @param props Component props.
 * @param props.open Whether its popover is open.
 * @param props.onOpenChange Open or close it (the bar arbitrates, so only
 *   one of its popovers is open at a time).
 * @returns The trigger and, while open, its popover.
 */
export default function RunModePicker({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { mode, budget } = useRunSettings()
  const popover = usePresence(open)
  const autonomous = mode === 'autonomous'
  // Where notebooks run, asked each time the warning shows: Settings may
  // have changed it since. Unknown (or unanswered) reads as this computer,
  // the case that needs the warning.
  const [server, setServer] = useState<string | null>(null)
  useEffect(() => {
    if (!open || !autonomous) return
    let current = true
    fetchSkylabPython()
      .then((python) => {
        if (current) setServer(python.server ?? null)
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [open, autonomous])
  return (
    <div className="scope-wrap run-picker" data-tour="skylab-run-mode">
      <button
        type="button"
        className={`scope-btn ${autonomous ? 'on' : ''}`}
        onClick={() => onOpenChange(!open)}
        title={
          autonomous
            ? `Autonomous · Nova edits and runs cells itself (up to ${budget.runs} runs an answer) — click to change, or Shift+Tab in the question box`
            : 'Accept edits · Nova proposes, you run — click (or Shift+Tab in the question box) to let Nova run cells itself'
        }
        aria-label="Choose how Nova may run this notebook"
      >
        <span className="scope-btn-icon">
          <RunGlyph />
        </span>
        {/* The mode's own name, as the menu and the tooltip give it (Patrick,
            2026-12-14: "Ask" here read as a third mode). */}
        <span className="scope-btn-label">{autonomous ? 'Autonomous' : 'Accept edits'}</span>
      </button>
      {popover.present && (
        <div
          className={`scope-pop run-pop${popover.closing ? ' closing' : ''}`}
          onAnimationEnd={popover.onAnimationEnd}
        >
          <div className="scope-pop-head">
            {/* Named for what it sets, not where (Patrick, 2026-12-14): notebooks
                only today, Markdown and other files later (Backlog). */}
            <span>Execution Mode</span>
            <span className="scope-pop-actions">
              <button
                type="button"
                className="link-btn"
                onClick={() => onOpenChange(false)}
                aria-label="Close the run mode switch"
              >
                ✕
              </button>
            </span>
          </div>
          {MODES.map((option) => (
            <label key={option.mode} className="scope-item run-mode">
              <input
                type="radio"
                name="skylab-run-mode"
                checked={mode === option.mode}
                onChange={() => setRunSettings({ mode: option.mode })}
              />
              <span className="run-mode-text">
                <span className="run-mode-title">{option.title}</span>
                <span className="run-mode-detail">{option.detail}</span>
              </span>
            </label>
          ))}
          {autonomous && (
            <>
              {/* Stage 7 (v10.18.0): with a Jupyter server set, the code runs
                  there, so this says where instead of warning (Patrick,
                  2026-12-09; the OnePager's stage 7). */}
              {server ? (
                <p className="run-warning remote" role="note">
                  Nova’s code runs on your Jupyter server at {server}: it reaches what that machine
                  and its mounted folder let it, not this device.
                </p>
              ) : (
                <p className="run-warning" role="note">
                  Nova’s code runs on this device with your permissions, as a script you ran would.
                  To keep it off this device, run notebooks on a Jupyter server (Settings → Skylab).
                </p>
              )}
              <div className="run-budget" role="group" aria-label="Each answer’s budget">
                <div className="run-budget-head">Each answer may use</div>
                {BUDGET_ROWS.map((row) => {
                  const [least, most] = BUDGET_BOUNDS[row.name]
                  return (
                    <label key={row.name} className="run-budget-row" title={row.title}>
                      <span>{row.label}</span>
                      <BudgetField
                        value={budget[row.name]}
                        least={least}
                        most={most}
                        onCommit={(value) => setRunSettings({ budget: { [row.name]: value } })}
                      />
                    </label>
                  )
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
