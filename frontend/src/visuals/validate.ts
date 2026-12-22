/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The template's gate: what a widget must carry before the kit will show it.
 * Every word of explanation is required, every control id unique, every
 * experiment and drag aimed at a real control, every range sound. A widget
 * the tutor writes later passes through here; one that fails isn't shown,
 * which is how "a control nobody explained" can't reach the reader.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { Control, Value, Values, WidgetSpec } from './types'

/**
 * Whether a string has words in it.
 *
 * @param text The string.
 * @returns True when it isn't blank.
 */
function said(text: string | undefined): boolean {
  return !!text && text.trim().length > 0
}

/**
 * Each control's starting value.
 *
 * @param controls The widget's controls.
 * @returns The values, by id.
 */
export function initialValues(controls: readonly Control[]): Record<string, Value> {
  const values: Record<string, Value> = {}
  for (const control of controls)
    values[control.id] = control.kind === 'stepper' ? 0 : control.initial
  return values
}

/**
 * What a widget is missing or gets wrong, in plain words: empty when it can
 * be shown. Runs its scene and readout once, at the starting values, so one
 * that throws or drags a control that isn't there is caught here too.
 *
 * @param spec The widget.
 * @returns Its problems.
 */
export function problems(spec: WidgetSpec): string[] {
  const found: string[] = []
  if (!said(spec.title)) found.push('It has no title.')
  if (!said(spec.intro)) found.push('It doesn’t say what you’re looking at.')
  if (!spec.legend.length) found.push('It doesn’t say what its colours mean.')
  for (const entry of spec.legend)
    if (!said(entry.text)) found.push(`Its ${entry.tone} colour has no meaning given.`)
  if (!spec.controls.length) found.push('It has nothing to interact with.')
  if (!spec.experiments.length) found.push('It suggests nothing to try.')

  const [left, right] = spec.frame.x
  const [bottom, top] = spec.frame.y
  if (!(left < right && bottom < top)) found.push('Its plot’s window is empty.')
  if (!said(spec.frame.xLabel) || !said(spec.frame.yLabel))
    found.push('Its axes don’t say what they measure.')

  const byId = new Map<string, Control>()
  for (const control of spec.controls) {
    if (byId.has(control.id)) found.push(`Two controls share the id “${control.id}”.`)
    byId.set(control.id, control)
    if (!said(control.label)) found.push(`Control “${control.id}” has no label.`)
    if (!said(control.explains)) found.push(`Control “${control.id}” doesn’t say what it does.`)
    if (control.kind === 'slider') {
      if (!(control.min < control.max) || control.step <= 0)
        found.push(`Slider “${control.id}” has no range.`)
      else if (control.initial < control.min || control.initial > control.max)
        found.push(`Slider “${control.id}” starts outside its range.`)
    }
    if (control.kind === 'stepper' && control.max < 1)
      found.push(`Stepper “${control.id}” has no steps.`)
  }

  for (const experiment of spec.experiments) {
    if (!said(experiment.label) || !said(experiment.note))
      found.push('An experiment doesn’t say what to try or what to watch for.')
    for (const id of Object.keys(experiment.set))
      if (!byId.has(id))
        found.push(`Experiment “${experiment.label}” sets “${id}”, which isn’t a control.`)
  }

  const values: Values = initialValues(spec.controls)
  try {
    for (const shape of spec.scene(values))
      if (shape.kind === 'handle' && byId.get(shape.control)?.kind !== 'point')
        found.push(`A handle drags “${shape.control}”, which isn’t a point control.`)
    if (!said(spec.readout(values))) found.push('Its readout says nothing.')
  } catch (error) {
    found.push(`It fails to draw: ${error instanceof Error ? error.message : String(error)}`)
  }
  return found
}
