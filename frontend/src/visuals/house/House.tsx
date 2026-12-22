/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The house kit: the frame every free-form visual sits in, so each can draw
 * whatever its concept needs while still reading as one family. A visual
 * composes these around its own picture, in this order: `Visual` (title and
 * what it shows), `Stage` (the picture), `Legend`, `Readout`, `Controls`
 * holding `Slider`, `Choice` and `Player` rows (each saying what it changes),
 * and `TryThis`. Text runs through MathText, so `$…$` renders as math.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useId, useState, type ReactNode } from 'react'
import MathText from '../../notation/MathText'
import { shown } from '../format'
import type { Playback } from './playback'
import type { Tone } from '../types'
import '../visuals.css'
import './house.css'

/**
 * The card: title, one sentence on what it shows, then the rest.
 *
 * @param props Component props.
 * @param props.title What the picture shows, as a claim.
 * @param props.intro What to look at and what to do, in a sentence or two.
 * @param props.children The stage, legend, readout, controls and Try this.
 * @returns The card.
 */
export function Visual({
  title,
  intro,
  children,
}: {
  title: string
  intro: string
  children: ReactNode
}) {
  return (
    <section className="vis-widget" aria-label={title}>
      <h3 className="vis-title">{title}</h3>
      <p className="vis-intro">
        <MathText>{intro}</MathText>
      </p>
      {children}
    </section>
  )
}

/**
 * The picture's box: an SVG drawn in its own units, scaled to the card.
 *
 * @param props Component props.
 * @param props.width The drawing's width, in its units.
 * @param props.height The drawing's height, in its units.
 * @param props.label What the picture shows, for a screen reader.
 * @param props.children The drawing.
 * @returns The stage.
 */
export function Stage({
  width,
  height,
  label,
  children,
}: {
  width: number
  height: number
  label: string
  children: ReactNode
}) {
  return (
    <div className="vis-stage">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        {children}
      </svg>
    </div>
  )
}

/**
 * What the colours mean.
 *
 * @param props Component props.
 * @param props.items One line per colour used.
 * @returns The key.
 */
export function Legend({ items }: { items: { tone: Tone; text: string }[] }) {
  return (
    <ul className="vis-legend" aria-label="What the colours mean">
      {items.map((item) => (
        <li key={item.tone + item.text}>
          <i className={`vis-swatch vis-tone-${item.tone}`} aria-hidden="true" />
          <MathText>{item.text}</MathText>
        </li>
      ))}
    </ul>
  )
}

/**
 * The narration under the picture: what it shows right now, with numbers.
 *
 * @param props Component props.
 * @param props.children The sentence.
 * @returns The readout.
 */
export function Readout({ children }: { children: string }) {
  return (
    <p className="vis-readout" aria-live="polite">
      <MathText>{children}</MathText>
    </p>
  )
}

/**
 * The controls' column.
 *
 * @param props Component props.
 * @param props.children The rows.
 * @returns The column.
 */
export function Controls({ children }: { children: ReactNode }) {
  return <div className="vis-controls">{children}</div>
}

/**
 * One control row's frame: label, input, value, and what it changes.
 *
 * @param props Component props.
 * @param props.label The control's name.
 * @param props.explains What it changes in the picture.
 * @param props.value Its value as shown, if any.
 * @param props.children The input.
 * @param props.describedBy The id the explanation takes.
 * @returns The row.
 */
function Row({
  label,
  explains,
  value,
  children,
  describedBy,
}: {
  label: string
  explains: string
  value?: string
  children: ReactNode
  describedBy: string
}) {
  return (
    <div className="vis-control">
      <div className="vis-control-head">
        <span className="vis-control-label">
          <MathText>{label}</MathText>
        </span>
        {children}
        {value !== undefined && <output className="vis-control-value">{value}</output>}
      </div>
      <p id={describedBy} className="vis-explains">
        <MathText>{explains}</MathText>
      </p>
    </div>
  )
}

/**
 * A number on a slider.
 *
 * @param props Component props.
 * @param props.label The control's name.
 * @param props.explains What it changes.
 * @param props.min The lowest value.
 * @param props.max The highest value.
 * @param props.step The step between values.
 * @param props.value The value now.
 * @param props.onChange Set the value.
 * @param props.digits Digits shown after the point.
 * @returns The row.
 */
export function Slider({
  label,
  explains,
  min,
  max,
  step,
  value,
  onChange,
  digits = 2,
}: {
  label: string
  explains: string
  min: number
  max: number
  step: number
  value: number
  onChange: (value: number) => void
  digits?: number
}) {
  const id = useId()
  const fraction = (value - min) / (max - min)
  return (
    <Row label={label} explains={explains} value={shown(value, digits)} describedBy={id}>
      <input
        type="range"
        className="vis-slider"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        aria-describedby={id}
        style={{ '--vis-fill': `${fraction * 100}%` } as React.CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </Row>
  )
}

/**
 * One of a few named options, as a segmented row of pills.
 *
 * @param props Component props.
 * @param props.label The control's name.
 * @param props.explains What it changes.
 * @param props.options The options, value and label.
 * @param props.value The option chosen.
 * @param props.onChange Choose an option.
 * @returns The row.
 */
export function Choice<Option extends string>({
  label,
  explains,
  options,
  value,
  onChange,
}: {
  label: string
  explains: string
  options: { value: Option; label: string }[]
  value: Option
  onChange: (value: Option) => void
}) {
  const id = useId()
  return (
    <Row label={label} explains={explains} describedBy={id}>
      <div className="vis-choice" role="radiogroup" aria-label={label} aria-describedby={id}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            className={`vis-pill${option.value === value ? ' on' : ''}`}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </Row>
  )
}

/**
 * Play, Step and Reset over a playback, with where it is.
 *
 * @param props Component props.
 * @param props.label What plays.
 * @param props.explains What one step is.
 * @param props.playback The playback.
 * @param props.unit What a step is called in the count, e.g. "step".
 * @param props.extra One more button after Reset, e.g. a new random run.
 * @returns The row.
 */
export function Player({
  label,
  explains,
  playback,
  unit = 'step',
  extra,
}: {
  label: string
  explains: string
  playback: Playback
  unit?: string
  extra?: ReactNode
}) {
  const id = useId()
  const { step, last, playing } = playback
  return (
    <Row label={label} explains={explains} value={`${unit} ${step} / ${last}`} describedBy={id}>
      <div className="vis-stepper" role="group" aria-label={label}>
        <button type="button" className="vis-pill vis-play" onClick={playback.toggle}>
          {playing ? '❚❚ Pause' : '▶ Play'}
        </button>
        <button
          type="button"
          className="vis-pill"
          onClick={playback.forward}
          disabled={playing || step >= last}
          aria-describedby={id}
        >
          Step
        </button>
        <button
          type="button"
          className="vis-pill"
          onClick={playback.reset}
          disabled={step === 0 && !playing}
        >
          Reset
        </button>
        {extra}
      </div>
    </Row>
  )
}

/** One experiment: a label, what to notice, and how to set it up. */
export type Experiment = { label: string; note: string; apply: () => void }

/**
 * A few set-ups worth trying, each with what to notice.
 *
 * @param props Component props.
 * @param props.items The experiments.
 * @returns The section.
 */
export function TryThis({ items }: { items: Experiment[] }) {
  const [tried, setTried] = useState<number | null>(null)
  return (
    <div className="vis-try">
      <h4 className="vis-group">Try this</h4>
      <div className="vis-try-buttons">
        {items.map((item, index) => (
          <button
            key={item.label}
            type="button"
            className={`vis-pill${tried === index ? ' on' : ''}`}
            onClick={() => {
              item.apply()
              setTried(index)
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <p className="vis-try-note">
        <MathText>
          {tried === null
            ? 'Pick one to set things up, then watch the picture and the readout.'
            : items[tried].note}
        </MathText>
      </p>
    </div>
  )
}
