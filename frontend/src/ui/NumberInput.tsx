/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A number input that can't produce a value its field would reject, and is
 * still pleasant to type into.
 *
 * The bounds apply to what the input *reports*, not to what it *shows*:
 * while it has focus it shows exactly what was typed — empty, `0`, `500` past
 * a cap of 254 — and reports that number clamped into `[min, max]`; on blur
 * (or Enter) it shows the value it reported. Clamping what it showed, on every
 * keystroke, made a field impossible to retype: deleting the last digit of
 * `254` left `2`, deleting that left an empty field the owner refused, and it
 * snapped back to `2` (Patrick, 2026-12-09). A cleared field reports `''` and
 * the owner decides what that means: an agent knob drops its override, a
 * library count keeps its value, and the field shows that again on blur.
 *
 * Shared by Settings (every numeric knob) and a source's Re-chunk dialog.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { useState } from 'react'

/**
 * Render the number input.
 *
 * @param props             The input's props.
 * @param props.value       Current value; `''` renders empty (an unset optional knob).
 * @param props.min         Smallest value reported — 1 for a positive field, 0 for non-negative.
 * @param props.max         Largest value reported, if bounded.
 * @param props.step        The spinner's step.
 * @param props.placeholder Shown while empty — the default an unset knob falls back to.
 * @param props.disabled    Lock the input.
 * @param props.title       The input's tooltip.
 * @param props.className   The input's classes (`field`, in a dialog).
 * @param props.onChange    Receives the typed number clamped into bounds, or `''`
 *                          when the field was cleared.
 * @returns The input element.
 */
export default function NumberInput({
  value,
  min,
  max,
  step,
  placeholder,
  disabled,
  title,
  className,
  onChange,
}: {
  value: number | ''
  min: number
  max?: number
  step?: number
  placeholder?: string
  disabled?: boolean
  title?: string
  className?: string
  onChange: (value: number | '') => void
}) {
  // What's typed while the field has focus, and what it reported for it;
  // null shows `value`. The typed text shows only while `value` is still the
  // one reported — when the owner changes it (Discard, a unit switch lowering
  // a size) the field follows — or while the field is cleared, so an owner
  // keeping its value for a `''` doesn't snap the field back mid-retype.
  const [typed, setTyped] = useState<{ raw: string; reported: number | '' } | null>(null)
  const shown = typed && (typed.raw === '' || typed.reported === value) ? typed.raw : value
  return (
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      disabled={disabled}
      title={title}
      className={className}
      value={shown}
      onChange={(event) => {
        const raw = event.target.value
        const reported = raw === '' ? '' : Math.min(max ?? Infinity, Math.max(min, Number(raw)))
        setTyped({ raw, reported })
        onChange(reported)
      }}
      onBlur={() => setTyped(null)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') setTyped(null)
      }}
    />
  )
}
