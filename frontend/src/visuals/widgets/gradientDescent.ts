/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Hand-written widget: gradient descent on one weight. The loss is
 * L(w) = (w − 1)², so each step multiplies the distance to the minimum by
 * (1 − 2η): under 0.5 it creeps in, at 0.5 it lands in one step, between 0.5
 * and 1 it zigzags in, at 1 it bounces forever, and above 1 it blows up. One
 * curve shows every regime, which is why it was picked.
 *
 * Picture-first: the start is a ball dragged along the curve itself, each
 * step is drawn as a hop (an arc from one point on the curve to the next),
 * and the hop animates as the stepper eases between counts.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { shown } from '../format'
import type { Point, Shape, Values, WidgetSpec } from '../types'

/** Where the loss bottoms out. */
const MINIMUM = 1
/** The plot's window on w, and how far in a dragged start may go. */
const LEFT = -3
const RIGHT = 5
const EDGE = 0.15

/**
 * The loss.
 *
 * @param weight The weight.
 * @returns (w − 1)².
 */
export function loss(weight: number): number {
  return (weight - MINIMUM) ** 2
}

/**
 * The loss's slope.
 *
 * @param weight The weight.
 * @returns 2(w − 1).
 */
export function slope(weight: number): number {
  return 2 * (weight - MINIMUM)
}

/**
 * The weights gradient descent visits: the start, then one per step.
 *
 * @param start The starting weight.
 * @param rate The learning rate η.
 * @param steps How many steps.
 * @returns steps + 1 weights.
 */
export function descent(start: number, rate: number, steps: number): number[] {
  const path = [start]
  for (let step = 0; step < steps; step++) {
    const weight = path[path.length - 1]
    path.push(weight - rate * slope(weight))
  }
  return path
}

/**
 * A point partway along the hop from one weight to the next: straight across
 * in w, along the chord in loss, lifted by an arc so it reads as a jump.
 *
 * @param from The weight it leaves.
 * @param to The weight it lands on.
 * @param progress How far along, 0 to 1.
 * @returns The point.
 */
export function hop(from: number, to: number, progress: number): Point {
  const lift = Math.min(4, 0.3 * Math.abs(to - from) + 0.4)
  return [
    from + (to - from) * progress,
    loss(from) + (loss(to) - loss(from)) * progress + 4 * lift * progress * (1 - progress),
  ]
}

/**
 * The hop's arc, drawn up to `progress`.
 *
 * @param from The weight it leaves.
 * @param to The weight it lands on.
 * @param progress How much of it to draw.
 * @returns Its points.
 */
function arc(from: number, to: number, progress = 1): Point[] {
  const points: Point[] = []
  for (let index = 0; index <= 24; index++) points.push(hop(from, to, (progress * index) / 24))
  return points
}

/**
 * Read the controls.
 *
 * @param values The widget's values.
 * @returns The rate, the start, and the steps taken (with the fraction of the
 *   step under way).
 */
function read(values: Values) {
  const steps = Number(values.steps)
  return {
    rate: Number(values.rate),
    start: (values.start as Point)[0],
    taken: Math.floor(steps),
    partway: steps - Math.floor(steps),
  }
}

/**
 * The picture: the loss, the hops so far, the ball, the slope where it
 * stands, and the start to drag.
 *
 * @param values The widget's values.
 * @returns The shapes.
 */
function scene(values: Values): Shape[] {
  const { rate, start, taken, partway } = read(values)
  const path = descent(start, rate, taken + 1)
  const shapes: Shape[] = [
    { kind: 'function', y: loss, tone: 'context' },
    { kind: 'label', at: [3.35, 12.2], tex: 'L(w) = (w − 1)²', tone: 'context' },
  ]
  for (let index = 0; index < taken; index++)
    shapes.push({ kind: 'curve', points: arc(path[index], path[index + 1]), tone: 'output' })
  for (let index = 1; index <= taken; index++)
    shapes.push({ kind: 'dot', at: [path[index], loss(path[index])], tone: 'output' })
  if (partway > 0) {
    const [from, to] = [path[taken], path[taken + 1]]
    shapes.push({ kind: 'curve', points: arc(from, to, partway), tone: 'output' })
    shapes.push({ kind: 'dot', at: hop(from, to, partway), tone: 'output' })
  } else if (taken > 0 && Math.abs(path[taken]) < 1e3) {
    const here = path[taken]
    const reach = 0.9
    shapes.push({
      kind: 'segment',
      from: [here - reach, loss(here) - slope(here) * reach],
      to: [here + reach, loss(here) + slope(here) * reach],
      tone: 'highlight',
    })
  }
  if (taken === 0 && partway === 0) {
    const reach = 0.9
    shapes.push({
      kind: 'segment',
      from: [start - reach, loss(start) - slope(start) * reach],
      to: [start + reach, loss(start) + slope(start) * reach],
      tone: 'highlight',
    })
  }
  shapes.push({
    kind: 'handle',
    control: 'start',
    at: [start, loss(start)],
    tone: 'input',
    constrain: ([across]) => {
      const weight = Math.min(RIGHT - EDGE, Math.max(LEFT + EDGE, across))
      return [weight, loss(weight)]
    },
  })
  return shapes
}

/**
 * The current state in words.
 *
 * @param values The widget's values.
 * @returns The readout.
 */
function readout(values: Values): string {
  const { rate, start, taken } = read(values)
  const path = descent(start, rate, taken)
  const weight = path[path.length - 1]
  const height = loss(weight)
  const jump = -rate * slope(weight)
  const next = `next jump: ${shown(Math.abs(jump))} to the ${jump > 0 ? 'right' : 'left'}`
  if (!Number.isFinite(height) || Math.abs(weight) > 1e6)
    return `Step ${taken}: off to infinity. Every jump overshot by more than it corrected.`
  if (taken === 0)
    return Math.abs(slope(weight)) < 1e-9
      ? 'It starts at the minimum: the slope is 0, so there is nowhere to go. Drag the blue ball up the curve.'
      : `The slope here is ${shown(slope(weight))}, so the first jump is η × slope = ${shown(Math.abs(jump))} to the ${jump > 0 ? 'right' : 'left'}. Press Play.`
  if (Math.abs(weight - MINIMUM) < 0.005)
    return `Step ${taken}: at the minimum. The slope is 0, so it stays put.`
  const before = loss(path[path.length - 2])
  if (Math.abs(height - before) < 1e-9)
    return `Step ${taken}: loss ${shown(height)} again. It is bouncing between the two walls of the valley.`
  if (height > before)
    return `Step ${taken}: loss ${shown(height)}, up from ${shown(before)}. It jumped clean over the minimum and landed higher: ${next}.`
  return `Step ${taken}: loss ${shown(height)}, down from ${shown(before)}; ${next}.`
}

/** Gradient descent, as a widget. */
export const gradientDescent: WidgetSpec = {
  title: 'Gradient descent: the learning rate sets the stride',
  intro:
    'Gradient descent heads downhill in jumps, each one the learning rate η times the slope. Drag the blue ball to choose a start, press Play, and see how η decides whether it settles or flies off.',
  frame: {
    x: [LEFT, RIGHT],
    y: [-1, 17],
    xLabel: 'weight $w$',
    yLabel: 'loss $L(w)$',
    yStep: 2,
  },
  controls: [
    {
      kind: 'point',
      id: 'start',
      label: 'Start',
      explains: 'Slide it along the curve. Moving it starts the descent over.',
      initial: [-2.5, loss(-2.5)],
      tone: 'input',
    },
    {
      kind: 'slider',
      id: 'rate',
      label: 'Learning rate η',
      explains: 'The stride: each jump is η × slope.',
      min: 0.05,
      max: 1.2,
      step: 0.05,
      initial: 0.1,
    },
    {
      kind: 'stepper',
      id: 'steps',
      label: 'Steps',
      explains: 'One jump at a time, or Play them in order.',
      max: 25,
    },
  ],
  legend: [
    { tone: 'context', text: 'the loss' },
    { tone: 'input', text: 'the start' },
    { tone: 'output', text: 'the jumps' },
    { tone: 'highlight', text: 'the slope where it stands' },
  ],
  scene,
  readout,
  experiments: [
    {
      label: 'Small strides',
      note: 'η = 0.1: it never overshoots, but each jump is shorter than the last, so it takes many to arrive.',
      set: { rate: 0.1, start: [-2.5, loss(-2.5)] },
      play: true,
    },
    {
      label: 'One jump',
      note: 'η = 0.5: the first jump lands exactly on the minimum. Only this tidy curve allows that.',
      set: { rate: 0.5, start: [-2.5, loss(-2.5)] },
      play: true,
    },
    {
      label: 'Zigzag',
      note: 'η = 0.9: each jump clears the minimum, but by less each time, so it still settles.',
      set: { rate: 0.9, start: [-2.5, loss(-2.5)] },
      play: true,
    },
    {
      label: 'Too big',
      note: 'η = 1.1: each jump lands farther out than the last, and the loss grows. That is divergence.',
      set: { rate: 1.1, start: [0, loss(0)] },
      play: true,
    },
  ],
}
