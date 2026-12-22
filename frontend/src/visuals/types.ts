/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What an interactive visual is: a fixed template the kit renders, never a
 * page of its own. A widget names its idea (`title`), says what is on screen
 * (`intro`), keys every colour it draws (`legend`), explains every control
 * (`explains`), says in words what the current state shows (`readout`), and
 * offers guided experiments (`experiments`). The scene is data, shapes on a
 * plot in the widget's own units, drawn by Mafs (`Plot`); the kit owns the
 * layout, the controls, the colours and the type, so every widget looks like
 * the app and like the others. The first try (2026-10, parked) let the model
 * lay out its own SVG and controls, and it read as "AI slop": inconsistent,
 * with controls nobody explained. This template is the answer to that.
 *
 * Text fields may carry math between dollar signs (`$\det A$`), typeset by
 * KaTeX; labels on the plot are TeX throughout.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** A point in the plot's own units. */
export type Point = readonly [number, number]

/** A control's value: a slider's number, a stepper's count, a toggle's
 *  state, or a dragged point. */
export type Value = number | boolean | Point

/** Every control's value, by control id. */
export type Values = Readonly<Record<string, Value>>

/** What every control carries: an id, a short label, and one line on what
 *  it changes in the picture. The explanation is required. */
interface ControlBase {
  id: string
  label: string
  /** What moving it changes, in a sentence. */
  explains: string
  /** A heading the control sits under, shared with its neighbours. */
  group?: string
}

/** A number on a range. */
export interface SliderControl extends ControlBase {
  kind: 'slider'
  min: number
  max: number
  step: number
  initial: number
  /** Decimals in its shown value (default: from the step). */
  digits?: number
}

/** On or off: usually a layer of the picture. */
export interface ToggleControl extends ControlBase {
  kind: 'toggle'
  initial: boolean
}

/** A count of steps taken, from 0 to `max`, with Step, Play and Reset: an
 *  iteration the reader walks through. While a step animates, its value runs
 *  through the fractions between one count and the next, so a scene can draw
 *  the motion; readouts round it down. */
export interface StepperControl extends ControlBase {
  kind: 'stepper'
  max: number
  /** Ms one step takes to animate (default 520). */
  duration?: number
}

/** A point the reader drags on the plot, by a `handle` shape that names it.
 *  Moving one restarts any stepper, so an iteration always starts from where
 *  the points are. */
export interface PointControl extends ControlBase {
  kind: 'point'
  initial: Point
  /** The colour of its handle, shown again beside its row. */
  tone: Tone
}

/** Any control. */
export type Control = SliderControl | ToggleControl | StepperControl | PointControl

/** The kit's colours, by role rather than hue, so every widget agrees:
 *  `input` what the reader moves, `output` what results, `highlight` the
 *  thing to look at, `context` the backdrop, `warning` something going
 *  wrong. */
export type Tone = 'input' | 'output' | 'highlight' | 'context' | 'warning'

/** A function's graph, y = f(x), sampled finely across the window. */
export interface FunctionShape {
  kind: 'function'
  // oxlint-disable-next-line id-length -- y = f(x), the plot's own name
  y: (x: number) => number
  tone: Tone
  dashed?: boolean
}

/** A line through points (a path). */
export interface CurveShape {
  kind: 'curve'
  points: readonly Point[]
  tone: Tone
  dashed?: boolean
}

/** A straight line between two points; thin and faint for a grid. */
export interface SegmentShape {
  kind: 'segment'
  from: Point
  to: Point
  tone: Tone
  dashed?: boolean
  weight?: number
  opacity?: number
}

/** An arrow, a vector, with an optional TeX label past its tip. */
export interface ArrowShape {
  kind: 'arrow'
  from: Point
  to: Point
  tone: Tone
  label?: string
}

/** A dot, with an optional TeX label. */
export interface DotShape {
  kind: 'dot'
  at: Point
  tone: Tone
  label?: string
}

/** A point the reader can drag: it sits at, and sets, the point control it
 *  names. `constrain` maps where the pointer is to where the point may go (a
 *  curve, a line). */
export interface HandleShape {
  kind: 'handle'
  control: string
  /** Where it sits: the control's value, as the scene read it. */
  at: Point
  tone: Tone
  label?: string
  constrain?: (point: Point) => Point
}

/** A filled region, translucent. */
export interface PolygonShape {
  kind: 'polygon'
  points: readonly Point[]
  tone: Tone
}

/** TeX on the plot, beside a point. */
export interface LabelShape {
  kind: 'label'
  at: Point
  tex: string
  tone: Tone
}

/** Anything the scene draws. */
export type Shape =
  | FunctionShape
  | CurveShape
  | SegmentShape
  | ArrowShape
  | DotShape
  | HandleShape
  | PolygonShape
  | LabelShape

/** The plot's window onto the widget's units, and what its axes measure. */
export interface Frame {
  // oxlint-disable-next-line id-length -- the plot's own axis names
  x: readonly [number, number]
  // oxlint-disable-next-line id-length
  y: readonly [number, number]
  /** What the axes measure, in TeX. */
  xLabel: string
  yLabel: string
  /** Grid spacing on each axis (default 1). */
  xStep?: number
  yStep?: number
  /** Keep one unit the same length on both axes (geometry). */
  square?: boolean
}

/** One entry of the key: what a colour means in this widget. */
export interface LegendEntry {
  tone: Tone
  text: string
}

/** A guided experiment: a button that sets the controls, and what to watch. */
export interface Experiment {
  label: string
  /** What to look for once it is set, in a sentence or two. */
  note: string
  /** The controls it sets; any stepper it leaves out goes back to 0. */
  set: Readonly<Record<string, Value>>
  /** Start playing the stepper once set. */
  play?: boolean
}

/** An interactive visual, as the kit renders it. */
export interface WidgetSpec {
  /** The idea, as a heading. */
  title: string
  /** What you're looking at: the picture, and the idea it shows. */
  intro: string
  frame: Frame
  controls: readonly Control[]
  /** What each colour on the plot means. */
  legend: readonly LegendEntry[]
  /** The picture for the current values. */
  scene: (values: Values) => Shape[]
  /** The current state, explained in words. */
  readout: (values: Values) => string
  experiments: readonly Experiment[]
}
