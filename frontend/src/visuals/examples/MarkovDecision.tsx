/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A hand-written visual in the free-form format: a Markov decision process,
 * as the state diagram it is rather than a plot. The racing car of Berkeley's
 * CS188 (Cool, Warm, Overheated; Slow or Fast): the reader picks an action
 * per state (on the diagram or below it) and the discount γ; the values of
 * that policy are solved exactly, the readout says whether either state would
 * do better switching (one step of policy improvement), and a sampled drive
 * plays out along the diagram's arrows with its discounted rewards adding up.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { path as svgPath } from 'd3'
import {
  Choice,
  Controls,
  Legend,
  Player,
  Readout,
  shown,
  Slider,
  Stage,
  TryThis,
  usePlayback,
  Visual,
} from 'house'

/** The states; Overheated ends the drive. */
export type State = 'cool' | 'warm' | 'overheated'
/** The two actions. */
export type Action = 'slow' | 'fast'
/** An action per state that has a choice. */
export type Policy = Record<'cool' | 'warm', Action>
/** One way an action can turn out. */
type Outcome = { to: State; chance: number; reward: number }

/** What each action does from each state. */
export const MODEL: Record<'cool' | 'warm', Record<Action, Outcome[]>> = {
  cool: {
    slow: [{ to: 'cool', chance: 1, reward: 1 }],
    fast: [
      { to: 'cool', chance: 0.5, reward: 2 },
      { to: 'warm', chance: 0.5, reward: 2 },
    ],
  },
  warm: {
    slow: [
      { to: 'cool', chance: 0.5, reward: 1 },
      { to: 'warm', chance: 0.5, reward: 1 },
    ],
    fast: [{ to: 'overheated', chance: 1, reward: -10 }],
  },
}

/** The display names. */
const NAMES: Record<State, string> = { cool: 'Cool', warm: 'Warm', overheated: 'Overheated' }
const ACTION_NAMES: Record<Action, string> = { slow: 'Slow', fast: 'Fast' }

/**
 * What an action is worth from a state, given what each state is worth.
 *
 * @param state Where the car is.
 * @param action What it does.
 * @param worth What each state is worth.
 * @param discount γ.
 * @returns The expected reward now plus the discounted worth of where it lands.
 */
export function actionWorth(
  state: 'cool' | 'warm',
  action: Action,
  worth: Record<State, number>,
  discount: number,
): number {
  return MODEL[state][action].reduce(
    (sum, outcome) => sum + outcome.chance * (outcome.reward + discount * worth[outcome.to]),
    0,
  )
}

/**
 * What each state is worth under a policy: the two Bellman equations, solved
 * exactly (Overheated is worth 0, nothing follows it).
 *
 * @param policy The action per state.
 * @param discount γ, below 1.
 * @returns The worth of each state.
 */
export function policyWorth(policy: Policy, discount: number): Record<State, number> {
  const terms = (state: 'cool' | 'warm') => {
    const outcomes = MODEL[state][policy[state]]
    const chanceTo = (to: State) =>
      outcomes
        .filter((outcome) => outcome.to === to)
        .reduce((sum, outcome) => sum + outcome.chance, 0)
    return {
      reward: outcomes.reduce((sum, outcome) => sum + outcome.chance * outcome.reward, 0),
      toCool: chanceTo('cool'),
      toWarm: chanceTo('warm'),
    }
  }
  const cool = terms('cool')
  const warm = terms('warm')
  // (1 − γ·Pcc)·Vc − γ·Pcw·Vw = Rc ; −γ·Pwc·Vc + (1 − γ·Pww)·Vw = Rw
  const topLeft = 1 - discount * cool.toCool
  const topRight = -discount * cool.toWarm
  const bottomLeft = -discount * warm.toCool
  const bottomRight = 1 - discount * warm.toWarm
  const determinant = topLeft * bottomRight - topRight * bottomLeft
  return {
    cool: (cool.reward * bottomRight - topRight * warm.reward) / determinant,
    warm: (topLeft * warm.reward - bottomLeft * cool.reward) / determinant,
    overheated: 0,
  }
}

/** One transition of a drive. */
export type Leg = { from: 'cool' | 'warm'; action: Action; to: State; reward: number }

/**
 * A drive under a policy from Cool, chance decided by a seeded generator so
 * the same seed drives the same way.
 *
 * @param policy The action per state.
 * @param seed The generator's seed.
 * @param legs The most transitions.
 * @returns The transitions, stopping early if the engine overheats.
 */
export function drive(policy: Policy, seed: number, legs = 8): Leg[] {
  let stateNow: State = 'cool'
  let hash = seed >>> 0
  const random = () => {
    // mulberry32
    hash = (hash + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(hash ^ (hash >>> 15), 1 | hash)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
  const trip: Leg[] = []
  while (trip.length < legs && stateNow !== 'overheated') {
    const from: 'cool' | 'warm' = stateNow
    const action = policy[from]
    let roll = random()
    const outcome: Outcome =
      MODEL[from][action].find((option) => (roll -= option.chance) < 0) ??
      MODEL[from][action].at(-1)!
    trip.push({ from, action, to: outcome.to, reward: outcome.reward })
    stateNow = outcome.to
  }
  return trip
}

/* The diagram's layout, in stage units. */
const WIDTH = 660
const HEIGHT = 330
const RADIUS = 46
const AT: Record<State, [number, number]> = {
  cool: [150, 180],
  warm: [370, 180],
  overheated: [570, 180],
}
/** Where each action's decision dot sits, and which way its loops bend. */
const DOT: Record<'cool' | 'warm', Record<Action, [number, number]>> = {
  cool: { slow: [46, 92], fast: [260, 288] },
  warm: { slow: [260, 64], fast: [470, 92] },
}

type Point = [number, number]

/**
 * A whole number in superscript digits, for powers in SVG text.
 *
 * @param power The number.
 * @returns It, raised.
 */
function superscript(power: number): string {
  return String(power).replace(/\d/g, (digit) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(digit)])
}

/**
 * The point at a distance from a state's centre toward another point: where
 * an arrow meets the state's ring.
 *
 * @param centre The state's centre.
 * @param toward The point it heads for.
 * @param distance How far out.
 * @returns The point.
 */
function rim(centre: Point, toward: Point, distance: number): Point {
  const across = toward[0] - centre[0]
  const down = toward[1] - centre[1]
  const length = Math.hypot(across, down) || 1
  return [centre[0] + (across / length) * distance, centre[1] + (down / length) * distance]
}

/**
 * An outcome's arrow from its decision dot to where it lands: bent to one
 * side, more when it returns to the state it left, so it clears the stem.
 *
 * @param dot The decision dot.
 * @param from The state the action was taken in.
 * @param to The state it lands in.
 * @returns The path, its control point, and where its label goes.
 */
function outcomeArrow(dot: Point, from: State, to: State) {
  const target = AT[to]
  const across = target[0] - dot[0]
  const down = target[1] - dot[1]
  const length = Math.hypot(across, down) || 1
  const bend = from === to ? 62 : 26
  const middle: Point = [(dot[0] + target[0]) / 2, (dot[1] + target[1]) / 2]
  const control: Point = [middle[0] + (down / length) * bend, middle[1] - (across / length) * bend]
  const end = rim(target, control, RADIUS + 6)
  const drawn = svgPath()
  drawn.moveTo(dot[0], dot[1])
  drawn.quadraticCurveTo(control[0], control[1], end[0], end[1])
  // The curve's midpoint, for the label.
  const label: Point = [
    0.25 * dot[0] + 0.5 * control[0] + 0.25 * end[0],
    0.25 * dot[1] + 0.5 * control[1] + 0.25 * end[1],
  ]
  return { line: drawn.toString(), control, label }
}

/**
 * Render the visual.
 *
 * @returns The card.
 */
export default function MarkovDecision() {
  const [policy, setPolicy] = useState<Policy>({ cool: 'slow', warm: 'slow' })
  const [discount, setDiscount] = useState(0.9)
  const [seed, setSeed] = useState(7)
  const trip = useMemo(() => drive(policy, seed), [policy, seed])
  const playback = usePlayback(trip.length, 900)
  const { seek } = playback
  const worth = useMemo(() => policyWorth(policy, discount), [policy, discount])
  const still = useReducedMotion()
  const marker = useId().replace(/:/g, '')

  // A new policy or drive starts the drive again.
  useEffect(() => seek(0), [policy, seed, seek])

  const choose = (state: 'cool' | 'warm', action: Action) =>
    setPolicy((current) => ({ ...current, [state]: action }))

  // Where the car is, and the leg it just drove. It parks on its state's
  // ring, clear of the name, and drives through the decision dot.
  const taken = playback.step > 0 ? trip[playback.step - 1] : null
  const carAt: State = taken ? taken.to : 'cool'
  const lastStep = useRef(0)
  const park = (state: State): Point => [AT[state][0] - RADIUS * 0.72, AT[state][1] - RADIUS * 0.72]
  const keyframes = (() => {
    const target = park(carAt)
    if (taken && playback.step === lastStep.current + 1) {
      const dot = DOT[taken.from][taken.action]
      const { label } = outcomeArrow(dot, taken.from, taken.to)
      const start = park(taken.from)
      return {
        cx: [start[0], dot[0], label[0], target[0]],
        cy: [start[1], dot[1], label[1], target[1]],
      }
    }
    return { cx: target[0], cy: target[1] }
  })()
  useEffect(() => {
    lastStep.current = playback.step
  }, [playback.step])

  // The drive's rewards so far, each worth γ times the one before.
  const earned = trip.slice(0, playback.step)
  const total = earned.reduce((sum, leg, index) => sum + leg.reward * discount ** index, 0)
  const tally = earned.length
    ? `${earned
        .map((leg, index) => {
          const sign = leg.reward < 0 ? (index ? ' − ' : '−') : index ? ' + ' : ''
          const factor = index ? `×${shown(discount, 2)}${index > 1 ? superscript(index) : ''}` : ''
          return `${sign}${Math.abs(leg.reward)}${factor}`
        })
        .join('')} = ${shown(total, 2)}`
    : 'press Play; the car starts Cool.'

  // One step of policy improvement: would either state do better switching?
  const better = (['cool', 'warm'] as const).flatMap((state) => {
    const other: Action = policy[state] === 'slow' ? 'fast' : 'slow'
    const gain = actionWorth(state, other, worth, discount)
    return gain > worth[state] + 1e-9 ? [{ state, other, gain }] : []
  })
  const advice = better.length
    ? better
        .map(
          (switchTo) =>
            `From ${NAMES[switchTo.state]}, ${ACTION_NAMES[switchTo.other]} would be worth $${shown(switchTo.gain, 1)}$, more than $${shown(worth[switchTo.state], 1)}$: switch it.`,
        )
        .join(' ')
    : `Neither state gains by switching: this is the best policy for $\\gamma = ${shown(discount, 2)}$.`

  const tone = (state: 'cool' | 'warm', action: Action) =>
    policy[state] === action ? 'input' : 'context'

  return (
    <Visual
      title="A policy is worth the rewards it expects to collect"
      intro="A car is Cool, Warm or Overheated. In each state you choose Slow or Fast; chance decides where it lands, and every move pays a reward. Click the dots on the diagram to choose, and watch what your policy is worth from each state."
    >
      <Stage
        width={WIDTH}
        height={HEIGHT}
        label="The racing-car MDP: three states, two actions, chance and rewards on the arrows"
      >
        <defs>
          {(['input', 'context', 'highlight'] as const).map((ink) => (
            <marker
              key={ink}
              id={`${marker}-${ink}`}
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M0,0 L10,5 L0,10 z" style={{ fill: `var(--vis-${ink})` }} />
            </marker>
          ))}
        </defs>

        {(['cool', 'warm'] as const).flatMap((state) =>
          (['slow', 'fast'] as const).map((action) => {
            const dot = DOT[state][action]
            const chosen = policy[state] === action
            const ink = tone(state, action)
            const stemStart = rim(AT[state], dot, RADIUS)
            return (
              <g
                key={state + action}
                opacity={chosen ? 1 : 0.32}
                style={{ transition: 'opacity 0.3s' }}
              >
                <line
                  x1={stemStart[0]}
                  y1={stemStart[1]}
                  x2={dot[0]}
                  y2={dot[1]}
                  style={{ stroke: `var(--vis-${ink})` }}
                  strokeWidth={2}
                />
                {MODEL[state][action].map((outcome) => {
                  const { line, label } = outcomeArrow(dot, state, outcome.to)
                  const lit =
                    taken &&
                    taken.from === state &&
                    taken.action === action &&
                    taken.to === outcome.to
                  const arrowInk = lit ? 'highlight' : ink
                  return (
                    <g key={outcome.to}>
                      <path
                        d={line}
                        fill="none"
                        style={{ stroke: `var(--vis-${arrowInk})`, transition: 'stroke 0.2s' }}
                        strokeWidth={lit ? 3 : 2}
                        markerEnd={`url(#${marker}-${arrowInk})`}
                      />
                      <text
                        x={label[0]}
                        y={label[1] + 4}
                        textAnchor="middle"
                        className="vis-note vis-halo"
                      >
                        {`${Math.round(outcome.chance * 100)}% · ${outcome.reward > 0 ? '+' : '−'}${Math.abs(outcome.reward)}`}
                      </text>
                    </g>
                  )
                })}
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`${ACTION_NAMES[action]} from ${NAMES[state]}`}
                  aria-pressed={chosen}
                  style={{ cursor: 'pointer' }}
                  onClick={() => choose(state, action)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') choose(state, action)
                  }}
                >
                  <circle cx={dot[0]} cy={dot[1]} r={14} fill="transparent" />
                  <circle
                    cx={dot[0]}
                    cy={dot[1]}
                    r={chosen ? 7 : 6}
                    style={{ fill: `var(--vis-${ink})` }}
                  />
                  <text
                    x={dot[0]}
                    y={action === 'fast' && state === 'cool' ? dot[1] + 24 : dot[1] - 13}
                    textAnchor="middle"
                    className="vis-label vis-halo"
                  >
                    {ACTION_NAMES[action]}
                  </text>
                </g>
              </g>
            )
          }),
        )}

        {(Object.keys(AT) as State[]).map((state) => (
          <g key={state}>
            <circle
              cx={AT[state][0]}
              cy={AT[state][1]}
              r={RADIUS}
              style={{
                fill: 'var(--panel)',
                stroke: state === 'overheated' ? 'var(--vis-warning)' : 'var(--text-strong)',
              }}
              strokeWidth={state === carAt && playback.step > 0 ? 3 : 1.5}
            />
            <text x={AT[state][0]} y={AT[state][1] - 4} textAnchor="middle" className="vis-name">
              {NAMES[state]}
            </text>
            <text x={AT[state][0]} y={AT[state][1] + 15} textAnchor="middle" className="vis-number">
              {state === 'overheated' ? 'drive ends' : `V = ${shown(worth[state], 1)}`}
            </text>
          </g>
        ))}

        <motion.circle
          className="vis-glow-output"
          r={9}
          initial={false}
          animate={keyframes}
          transition={still ? { duration: 0 } : { duration: 0.75, ease: 'easeInOut' }}
          style={{ fill: 'var(--vis-output)', stroke: 'var(--bg)', strokeWidth: 2 }}
        />

        <text x={20} y={26} className="vis-note">
          {`This drive: ${tally}`}
        </text>
      </Stage>

      <Legend
        items={[
          { tone: 'input', text: 'your policy: the action chosen in each state' },
          { tone: 'context', text: 'the action not chosen' },
          { tone: 'highlight', text: 'the move just made' },
          { tone: 'output', text: 'the car' },
        ]}
      />

      <Readout>{`Your policy is worth $V = ${shown(worth.cool, 1)}$ from Cool and $V = ${shown(worth.warm, 1)}$ from Warm. ${advice}`}</Readout>

      <Controls>
        <Choice
          label="In Cool"
          explains="Slow earns +1 and stays Cool. Fast earns +2 but may warm the engine."
          options={[
            { value: 'slow', label: 'Slow' },
            { value: 'fast', label: 'Fast' },
          ]}
          value={policy.cool}
          onChange={(action) => choose('cool', action)}
        />
        <Choice
          label="In Warm"
          explains="Slow earns +1 and may cool down. Fast overheats the engine: −10, and the drive is over."
          options={[
            { value: 'slow', label: 'Slow' },
            { value: 'fast', label: 'Fast' },
          ]}
          value={policy.warm}
          onChange={(action) => choose('warm', action)}
        />
        <Slider
          label="Discount $\gamma$"
          explains="How much a reward one step later counts, relative to the same reward now."
          min={0.1}
          max={0.98}
          step={0.01}
          value={discount}
          onChange={setDiscount}
        />
        <Player
          label="A drive"
          explains="Each step takes your action from where the car is; chance picks where it lands."
          playback={playback}
          unit="move"
          extra={
            <button
              type="button"
              className="vis-pill"
              onClick={() => setSeed((current) => current + 1)}
            >
              New drive
            </button>
          }
        />
      </Controls>

      <TryThis
        items={[
          {
            label: 'Slow everywhere',
            note: 'A steady +1 forever is worth $1/(1-\\gamma) = 10$ from either state. The readout finds a better policy.',
            apply: () => {
              setPolicy({ cool: 'slow', warm: 'slow' })
              setDiscount(0.9)
            },
          },
          {
            label: 'Fast only when Cool',
            note: 'Speeding while Cool risks only getting Warm, and Warm can cool back down. Worth $15.5$ from Cool: the best policy at $\\gamma = 0.9$.',
            apply: () => {
              setPolicy({ cool: 'fast', warm: 'slow' })
              setDiscount(0.9)
            },
          },
          {
            label: 'Fast everywhere',
            note: 'Fast while Warm overheats the engine. Press Play: the drive soon ends at −10, and both values go negative.',
            apply: () => {
              setPolicy({ cool: 'fast', warm: 'fast' })
              setDiscount(0.9)
            },
          },
          {
            label: 'Short-sighted, γ = 0.1',
            note: 'With $\\gamma = 0.1$ the crash two moves away barely counts, so Fast from Cool is still worth more than Slow. The discount decides which policy is best.',
            apply: () => {
              setPolicy({ cool: 'fast', warm: 'fast' })
              setDiscount(0.1)
            },
          },
        ]}
      />
    </Visual>
  )
}
