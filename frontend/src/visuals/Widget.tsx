/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The kit's card: one widget in the same order every time, so a reader
 * learns the shape once, and the picture first. Top to bottom:
 *
 * 1. **Title and "what you're looking at"** (`intro`), a sentence or two.
 * 2. **The plot** (`Plot`, drawn by Mafs), most things on it dragged
 *    directly, and under it **the key**: what each colour means.
 * 3. **The readout**: the current state, in words, updated as anything moves
 *    (a polite live region, so a screen reader hears it too).
 * 4. **The controls**, compact: each with its label, its value, and a short
 *    line saying what it changes; a dragged point shows its colour, value and
 *    where to drag it.
 * 5. **Try this**: guided experiments. Each sets the controls, and its note
 *    says what to watch for.
 *
 * A stepper's steps animate: its value eases from one count to the next, so
 * a scene can draw the motion (a hop along the path), and Play chains them.
 * Dragging a point restarts every stepper. A widget that fails the template
 * (`problems`) shows a plain notice instead.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MathText from '../notation/MathText'
import { shown } from './format'
import Plot from './Plot'
import type { Control, Point, StepperControl, Value, Values, WidgetSpec } from './types'
import { initialValues, problems } from './validate'
import './visuals.css'

/** Default ms one step takes to animate. */
const STEP_MS = 520
/** The pause between steps while playing. */
const BETWEEN_MS = 140

/**
 * Ease in and out, so a step starts and lands softly.
 *
 * @param progress From 0 to 1.
 * @returns The eased progress.
 */
function ease(progress: number): number {
  return progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2
}

/**
 * Decimals a slider's value needs: as many as its step has.
 *
 * @param step The step.
 * @returns The decimals.
 */
function stepDigits(step: number): number {
  const text = String(step)
  return text.includes('.') ? text.split('.')[1].length : 0
}

/**
 * Render a widget.
 *
 * @param props Component props.
 * @param props.spec The widget.
 * @returns Its card.
 */
export default function Widget({ spec }: { spec: WidgetSpec }) {
  const faults = useMemo(() => problems(spec), [spec])
  const [values, setValues] = useState<Values>(() => initialValues(spec.controls))
  const [playing, setPlaying] = useState<string | null>(null)
  const [tried, setTried] = useState<number | null>(null)
  const frame = useRef<number | null>(null)
  const steppers = spec.controls.filter(
    (control): control is StepperControl => control.kind === 'stepper',
  )

  /** Stop any step mid-animation. */
  const halt = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = null
  }, [])
  useEffect(() => halt, [halt])

  /**
   * Animate one step of a stepper, from its count to the next.
   *
   * @param control The stepper.
   */
  const step = useCallback(
    (control: StepperControl) => {
      if (frame.current !== null) return
      const from = Math.floor(Number(values[control.id]))
      if (from >= control.max) return
      const duration = control.duration ?? STEP_MS
      let began: number | null = null
      const tick = (now: number) => {
        began ??= now
        const progress = Math.min(1, (now - began) / duration)
        const value = progress >= 1 ? from + 1 : from + ease(progress)
        setValues((current) => ({ ...current, [control.id]: value }))
        frame.current = progress >= 1 ? null : requestAnimationFrame(tick)
      }
      frame.current = requestAnimationFrame(tick)
    },
    [values],
  )

  // Play: once a step lands, take the next after a beat; stop at the end.
  const player = steppers.find((control) => control.id === playing)
  const count = player ? Number(values[player.id]) : 0
  useEffect(() => {
    if (!player || !Number.isInteger(count)) return
    if (count >= player.max) {
      setPlaying(null)
      return
    }
    const timer = window.setTimeout(() => step(player), count === 0 ? 0 : BETWEEN_MS)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on each landing, not each frame
  }, [player, count])

  /**
   * Set a control's value; a dragged point restarts every stepper.
   *
   * @param id The control.
   * @param value Its value.
   */
  const set = (id: string, value: Value) => {
    const restart = spec.controls.find((control) => control.id === id)?.kind === 'point'
    if (restart) {
      halt()
      setPlaying(null)
    }
    setValues((current) => {
      const next: Record<string, Value> = { ...current, [id]: value }
      if (restart) for (const control of steppers) next[control.id] = 0
      return next
    })
  }

  if (faults.length)
    return (
      <div className="vis-widget vis-broken" role="note">
        <strong>This visual couldn’t be shown.</strong>
        <ul>
          {faults.map((fault) => (
            <li key={fault}>{fault}</li>
          ))}
        </ul>
      </div>
    )

  let group: string | undefined
  return (
    <section className="vis-widget" aria-label={spec.title}>
      <h3 className="vis-title">{spec.title}</h3>
      <p className="vis-intro">
        <MathText>{spec.intro}</MathText>
      </p>

      <Plot frame={spec.frame} shapes={spec.scene(values)} onDrag={set} />
      <ul className="vis-legend" aria-label="What the colours mean">
        {spec.legend.map((entry) => (
          <li key={entry.tone + entry.text}>
            <i className={`vis-swatch vis-tone-${entry.tone}`} aria-hidden="true" />
            <MathText>{entry.text}</MathText>
          </li>
        ))}
      </ul>

      <p className="vis-readout" aria-live="polite">
        <MathText>{spec.readout(values)}</MathText>
      </p>

      <div className="vis-controls">
        {spec.controls.map((control) => {
          const heading = control.group !== group ? control.group : undefined
          group = control.group
          return (
            <div key={control.id} className="vis-control-wrap">
              {heading && (
                <h4 className="vis-group">
                  <MathText>{heading}</MathText>
                </h4>
              )}
              <ControlRow
                control={control}
                value={values[control.id]}
                playing={playing === control.id}
                onChange={(value) => set(control.id, value)}
                onStep={() => control.kind === 'stepper' && step(control)}
                onPlay={(on) => setPlaying(on ? control.id : null)}
                onReset={() => {
                  halt()
                  setPlaying(null)
                  set(control.id, 0)
                }}
              />
            </div>
          )
        })}
      </div>

      <div className="vis-try">
        <h4 className="vis-group">Try this</h4>
        <div className="vis-try-buttons">
          {spec.experiments.map((experiment, index) => (
            <button
              key={experiment.label}
              type="button"
              className={`vis-pill${tried === index ? ' on' : ''}`}
              onClick={() => {
                halt()
                const next: Record<string, Value> = { ...values }
                for (const control of steppers) next[control.id] = 0
                Object.assign(next, experiment.set)
                setValues(next)
                setTried(index)
                setPlaying(experiment.play && steppers[0] ? steppers[0].id : null)
              }}
            >
              {experiment.label}
            </button>
          ))}
        </div>
        <p className="vis-try-note">
          <MathText>
            {tried === null
              ? 'Pick one to set things up, then watch the plot and the readout.'
              : spec.experiments[tried].note}
          </MathText>
        </p>
      </div>
    </section>
  )
}

/**
 * One control: its label and value, the input, and what it changes.
 *
 * @param props Component props.
 * @param props.control The control.
 * @param props.value Its value now.
 * @param props.playing Its stepper is playing.
 * @param props.onChange Set its value.
 * @param props.onStep Take one step.
 * @param props.onPlay Start or stop its stepper.
 * @param props.onReset Send its stepper back to 0.
 * @returns The row.
 */
function ControlRow({
  control,
  value,
  playing,
  onChange,
  onStep,
  onPlay,
  onReset,
}: {
  control: Control
  value: Value
  playing: boolean
  onChange: (value: Value) => void
  onStep: () => void
  onPlay: (on: boolean) => void
  onReset: () => void
}) {
  const explainId = `vis-explains-${control.id}`
  const explains = (
    <p id={explainId} className="vis-explains">
      <MathText>{control.explains}</MathText>
    </p>
  )
  const label = (
    <span className="vis-control-label">
      <MathText>{control.label}</MathText>
    </span>
  )
  switch (control.kind) {
    case 'slider': {
      const number = Number(value)
      const fraction = (number - control.min) / (control.max - control.min)
      return (
        <div className="vis-control">
          <label className="vis-control-head">
            {label}
            <input
              type="range"
              className="vis-slider"
              min={control.min}
              max={control.max}
              step={control.step}
              value={number}
              aria-describedby={explainId}
              style={{ '--vis-fill': `${fraction * 100}%` } as React.CSSProperties}
              onChange={(event) => onChange(Number(event.target.value))}
            />
            <output className="vis-control-value">
              {shown(number, control.digits ?? stepDigits(control.step))}
            </output>
          </label>
          {explains}
        </div>
      )
    }
    case 'toggle':
      return (
        <div className="vis-control">
          <label className="vis-control-head vis-toggle">
            {label}
            <input
              type="checkbox"
              role="switch"
              className="vis-switch"
              checked={value === true}
              aria-describedby={explainId}
              onChange={(event) => onChange(event.target.checked)}
            />
          </label>
          {explains}
        </div>
      )
    case 'stepper': {
      const count = Math.floor(Number(value))
      return (
        <div className="vis-control">
          <div className="vis-control-head">
            {label}
            <div className="vis-stepper" role="group" aria-label={control.label}>
              <button
                type="button"
                className="vis-pill vis-play"
                onClick={() => {
                  if (!playing && count >= control.max) onReset()
                  onPlay(!playing)
                }}
              >
                {playing ? '❚❚ Pause' : '▶ Play'}
              </button>
              <button
                type="button"
                className="vis-pill"
                onClick={onStep}
                disabled={playing || count >= control.max}
                aria-describedby={explainId}
              >
                Step
              </button>
              <button
                type="button"
                className="vis-pill"
                onClick={onReset}
                disabled={count === 0 && !playing}
              >
                Reset
              </button>
            </div>
            <output className="vis-control-value">
              {count} / {control.max}
            </output>
          </div>
          {explains}
        </div>
      )
    }
    case 'point': {
      const [pointX, pointY] = value as Point
      return (
        <div className="vis-control">
          <div className="vis-control-head">
            <span className="vis-control-label vis-point-label">
              <i className={`vis-knob vis-tone-${control.tone}`} aria-hidden="true" />
              <MathText>{control.label}</MathText>
            </span>
            <span className="vis-drag-hint">drag it on the plot</span>
            <output className="vis-control-value">
              ({shown(pointX, 1)}, {shown(pointY, 1)})
            </output>
          </div>
          {explains}
        </div>
      )
    }
  }
}
