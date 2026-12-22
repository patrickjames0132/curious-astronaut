/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The template's gate: a widget missing any explanation, or aiming at a control that
 * isn't there, is refused; the hand-written widgets pass.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { describe, expect, it } from 'vitest'
import type { WidgetSpec } from '../../src/visuals/types'
import { initialValues, problems } from '../../src/visuals/validate'
import { gradientDescent } from '../../src/visuals/widgets/gradientDescent'
import { linearMap } from '../../src/visuals/widgets/linearMap'

describe('problems', () => {
  it('passes the hand-written widgets', () => {
    expect(problems(gradientDescent)).toEqual([])
    expect(problems(linearMap)).toEqual([])
  })

  it('refuses a widget that explains nothing', () => {
    const bare: WidgetSpec = {
      ...linearMap,
      intro: ' ',
      legend: [],
      controls: linearMap.controls.map((control) => ({ ...control, explains: '' })),
      experiments: [{ label: 'Go', note: '', set: { nope: 1 } }],
    }
    const found = problems(bare)
    expect(found).toContain('It doesn’t say what you’re looking at.')
    expect(found).toContain('It doesn’t say what its colours mean.')
    expect(found).toContain('Control “across” doesn’t say what it does.')
    expect(found).toContain('An experiment doesn’t say what to try or what to watch for.')
    expect(found).toContain('Experiment “Go” sets “nope”, which isn’t a control.')
  })

  it('catches a handle aimed at a control that isn’t a point, and a scene that throws', () => {
    const wrongDrag: WidgetSpec = {
      ...linearMap,
      scene: () => [{ kind: 'handle', control: 'grid', at: [0, 0], tone: 'input' }],
    }
    expect(problems(wrongDrag)).toEqual(['A handle drags “grid”, which isn’t a point control.'])
    const throws: WidgetSpec = {
      ...linearMap,
      scene: () => {
        throw new Error('boom')
      },
    }
    expect(problems(throws)).toEqual(['It fails to draw: boom'])
  })

  it('starts each control at its initial value, a stepper at 0', () => {
    expect(initialValues(gradientDescent.controls)).toEqual({
      start: [-2.5, 12.25],
      rate: 0.1,
      steps: 0,
    })
  })
})
