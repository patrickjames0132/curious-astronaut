/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A hand-written visual in the free-form format: a convolution layer, drawn
 * as the three grids it is (image, filter, feature map) rather than a plot.
 * The reader draws on the image, picks or edits the filter's nine weights and
 * plays the scan: the window glides across the image, each position's nine
 * products show inside it, and the feature map fills in cell by cell. A ReLU
 * switch shows what the activation keeps. Hovering a finished cell puts the
 * window back over the pixels it came from.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import {
  Choice,
  Controls,
  Legend,
  Player,
  Readout,
  shown,
  Stage,
  TryThis,
  usePlayback,
  Visual,
} from 'house'

/** The image's side, in pixels. */
export const SIDE = 8
/** The filter's side. */
export const KERNEL = 3
/** The feature map's side: positions where the whole filter fits. */
export const OUT = SIDE - KERNEL + 1

/** The filters on offer. */
export type Preset = 'vertical' | 'horizontal' | 'blur' | 'custom'
const PRESETS: Record<Exclude<Preset, 'custom'>, { weights: number[]; finds: string }> = {
  vertical: {
    weights: [-1, 0, 1, -1, 0, 1, -1, 0, 1],
    finds:
      'up-and-down edges: positive where ink begins (reading left to right), negative where it ends',
  },
  horizontal: {
    weights: [-1, -1, -1, 0, 0, 0, 1, 1, 1],
    finds:
      'side-to-side edges: positive where ink begins (reading downward), negative where it ends',
  },
  blur: {
    weights: Array(9).fill(1 / 9),
    finds: 'how much ink is nearby: a blurred copy of the image',
  },
}

/**
 * An L, the starting drawing: an upright stroke and a foot.
 *
 * @param shift Columns to move it right.
 * @returns The image, row by row, ink true.
 */
export function letterL(shift = 0): boolean[] {
  return Array.from({ length: SIDE * SIDE }, (_, index) => {
    const row = Math.floor(index / SIDE)
    const column = (index % SIDE) - shift
    return (column === 2 && row >= 1 && row <= 6) || (row === 6 && column >= 2 && column <= 6)
  })
}

/**
 * The filter's answer at one position: the nine pixel × weight products and
 * their sum (cross-correlation, as CNN layers compute it).
 *
 * @param image The image, row by row, ink true.
 * @param weights The filter's nine weights, row by row.
 * @param position The feature-map cell, row by row.
 * @returns The products and their sum.
 */
export function respond(image: boolean[], weights: number[], position: number) {
  const top = Math.floor(position / OUT)
  const left = position % OUT
  const products = weights.map((weight, index) => {
    // A blank pixel contributes 0 (not −0, as 0 × −1 would).
    return image[(top + Math.floor(index / KERNEL)) * SIDE + left + (index % KERNEL)] ? weight : 0
  })
  return { products, sum: products.reduce((total, product) => total + product, 0) }
}

/* Layout, in stage units. */
const WIDTH = 700
const HEIGHT = 312
const CELL = 28
const IMAGE_AT: [number, number] = [24, 52]
const WEIGHT = 36
const FILTER_AT: [number, number] = [
  IMAGE_AT[0] + SIDE * CELL + 54,
  IMAGE_AT[1] + (SIDE * CELL - KERNEL * WEIGHT) / 2,
]
const MAP_AT: [number, number] = [FILTER_AT[0] + KERNEL * WEIGHT + 64, IMAGE_AT[1] + CELL]

/**
 * A response's fill: gold for positive, coral for negative, by strength.
 *
 * @param value The response.
 * @param scale The largest response possible with these weights.
 * @returns The fill style.
 */
function heat(value: number, scale: number) {
  const strength = Math.min(1, Math.abs(value) / (scale || 1))
  if (strength < 1e-9) return { fill: 'transparent' }
  return {
    fill: `color-mix(in srgb, var(${value > 0 ? '--vis-output' : '--vis-highlight'}) ${Math.round(18 + 72 * strength)}%, transparent)`,
  }
}

/**
 * Render the visual.
 *
 * @returns The card.
 */
export default function Convolution() {
  const [image, setImage] = useState(() => letterL())
  const [weights, setWeights] = useState(PRESETS.vertical.weights)
  const [preset, setPreset] = useState<Preset>('vertical')
  const [relu, setRelu] = useState(false)
  const [probe, setProbe] = useState<number | null>(null)
  const [painting, setPainting] = useState<boolean | null>(null)
  const playback = usePlayback(OUT * OUT, 420, OUT * OUT)
  const { seek } = playback
  const still = useReducedMotion()

  const answers = useMemo(
    () => Array.from({ length: OUT * OUT }, (_, position) => respond(image, weights, position)),
    [image, weights],
  )
  const activate = (value: number) => (relu ? Math.max(0, value) : value)
  const scale = weights.reduce((sum, weight) => sum + Math.abs(weight), 0)

  // The window sits where the scan is, or where the pointer asks.
  const scanning = playback.step < playback.last || playback.playing
  const at = probe ?? (playback.step > 0 && scanning ? playback.step - 1 : null)
  const filled = (position: number) => position < playback.step

  const choosePreset = useCallback(
    (next: Preset) => {
      setPreset(next)
      if (next !== 'custom') setWeights(PRESETS[next].weights)
      seek(OUT * OUT)
    },
    [seek],
  )
  const paint = (index: number, ink: boolean) => {
    setImage((current) => current.map((pixel, place) => (place === index ? ink : pixel)))
    seek(OUT * OUT)
  }
  const cycleWeight = (index: number) => {
    setWeights((current) =>
      current.map((weight, place) =>
        place === index ? (weight >= 1 ? -1 : weight < 0 ? 0 : 1) : weight,
      ),
    )
    setPreset('custom')
    seek(OUT * OUT)
  }

  const windowLeft = at === null ? 0 : IMAGE_AT[0] + (at % OUT) * CELL
  const windowTop = at === null ? 0 : IMAGE_AT[1] + Math.floor(at / OUT) * CELL
  const cellLeft = at === null ? 0 : MAP_AT[0] + (at % OUT) * CELL
  const cellTop = at === null ? 0 : MAP_AT[1] + Math.floor(at / OUT) * CELL
  const glide = still ? { duration: 0 } : { type: 'spring' as const, stiffness: 260, damping: 30 }
  // The beams: window → filter → cell, the picture of one multiply-and-add.
  const beamIn = `M${windowLeft + KERNEL * CELL},${windowTop} L${FILTER_AT[0]},${FILTER_AT[1]} L${FILTER_AT[0]},${FILTER_AT[1] + KERNEL * WEIGHT} L${windowLeft + KERNEL * CELL},${windowTop + KERNEL * CELL} Z`
  const beamOut = `M${FILTER_AT[0] + KERNEL * WEIGHT},${FILTER_AT[1]} L${cellLeft},${cellTop} L${cellLeft},${cellTop + CELL} L${FILTER_AT[0] + KERNEL * WEIGHT},${FILTER_AT[1] + KERNEL * WEIGHT} Z`

  const lit = answers.filter((answer) => Math.abs(activate(answer.sum)) > 1e-9).length
  const readout = (() => {
    if (at !== null) {
      const { sum } = answers[at]
      const where = `row ${Math.floor(at / OUT) + 1}, column ${(at % OUT) + 1}`
      const after = relu && sum < 0 ? ', and ReLU turns it into $0$' : ''
      return `At ${where}, the nine pixel × weight products add up to $${shown(sum, preset === 'blur' ? 2 : 0)}$${after}.`
    }
    if (playback.step === 0)
      return 'Press Play to slide the filter across the image, one position per step.'
    const finds =
      preset === 'custom' ? 'wherever the pixels match your weights' : PRESETS[preset].finds
    return `The feature map responds at ${lit} of ${OUT * OUT} positions. This filter finds ${finds}.`
  })()

  return (
    <Visual
      title="A convolution slides one small filter over the whole image"
      intro="The same nine weights are multiplied with every 3 × 3 patch of the image and added up, one patch per cell of the feature map. Press Play to watch the scan; draw on the image or click a weight to change what the filter looks for."
    >
      <Stage
        width={WIDTH}
        height={HEIGHT}
        label="An 8 by 8 image, a 3 by 3 filter, and the 6 by 6 feature map it produces"
      >
        <text x={IMAGE_AT[0]} y={IMAGE_AT[1] - 16} className="vis-name">
          Image
        </text>
        <text x={IMAGE_AT[0] + 52} y={IMAGE_AT[1] - 16} className="vis-note">
          click or drag to draw
        </text>
        <text x={FILTER_AT[0]} y={FILTER_AT[1] - 16} className="vis-name">
          Filter
        </text>
        <text x={MAP_AT[0]} y={IMAGE_AT[1] - 16} className="vis-name">
          Feature map{relu ? ' (after ReLU)' : ''}
        </text>

        {/* The image. */}
        <g onPointerLeave={() => setPainting(null)} onPointerUp={() => setPainting(null)}>
          {image.map((ink, index) => (
            <rect
              key={index}
              x={IMAGE_AT[0] + (index % SIDE) * CELL}
              y={IMAGE_AT[1] + Math.floor(index / SIDE) * CELL}
              width={CELL}
              height={CELL}
              style={{
                fill: ink ? 'var(--text-strong)' : 'var(--panel)',
                stroke: 'var(--border)',
                cursor: 'crosshair',
              }}
              onPointerDown={(event) => {
                ;(event.target as Element).releasePointerCapture?.(event.pointerId)
                setPainting(!ink)
                paint(index, !ink)
              }}
              onPointerEnter={() => painting !== null && paint(index, painting)}
            />
          ))}
        </g>

        {/* The beams and the window. */}
        {at !== null && (
          <g pointerEvents="none">
            <motion.path
              initial={false}
              animate={{ d: beamIn }}
              transition={glide}
              style={{ fill: 'color-mix(in srgb, var(--vis-input) 10%, transparent)' }}
            />
            <motion.path
              initial={false}
              animate={{ d: beamOut }}
              transition={glide}
              style={{ fill: 'color-mix(in srgb, var(--vis-input) 10%, transparent)' }}
            />
            <motion.g initial={false} animate={{ x: windowLeft, y: windowTop }} transition={glide}>
              <rect
                className="vis-glow-input"
                width={KERNEL * CELL}
                height={KERNEL * CELL}
                rx={3}
                fill="none"
                style={{ stroke: 'var(--vis-input)' }}
                strokeWidth={3}
              />
              {answers[at].products.map((product, index) => (
                <text
                  key={index}
                  x={(index % KERNEL) * CELL + CELL / 2}
                  y={Math.floor(index / KERNEL) * CELL + CELL / 2 + 4}
                  textAnchor="middle"
                  className="vis-small"
                  style={{
                    // Dark on an inked pixel, light on a blank one.
                    fill: image[
                      (Math.floor(at / OUT) + Math.floor(index / KERNEL)) * SIDE +
                        (at % OUT) +
                        (index % KERNEL)
                    ]
                      ? 'var(--bg)'
                      : 'var(--text-strong)',
                    opacity: Math.abs(product) < 1e-9 ? 0.5 : 1,
                  }}
                >
                  {shown(
                    product,
                    preset === 'blur' || preset === 'custom'
                      ? Number.isInteger(product)
                        ? 0
                        : 2
                      : 0,
                  )}
                </text>
              ))}
            </motion.g>
          </g>
        )}

        {/* The filter. */}
        {weights.map((weight, index) => {
          const left = FILTER_AT[0] + (index % KERNEL) * WEIGHT
          const top = FILTER_AT[1] + Math.floor(index / KERNEL) * WEIGHT
          return (
            <g
              key={index}
              role="button"
              tabIndex={0}
              aria-label={`Weight ${index + 1}: ${shown(weight, 2)}. Click to change.`}
              style={{ cursor: 'pointer' }}
              onClick={() => cycleWeight(index)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') cycleWeight(index)
              }}
            >
              <rect
                x={left}
                y={top}
                width={WEIGHT}
                height={WEIGHT}
                style={{
                  ...heat(weight, Math.max(...weights.map(Math.abs))),
                  stroke: 'var(--vis-input)',
                }}
                strokeWidth={1.5}
              />
              <text
                x={left + WEIGHT / 2}
                y={top + WEIGHT / 2 + 5}
                textAnchor="middle"
                className="vis-number"
              >
                {Number.isInteger(weight) ? shown(weight, 0) : '⅑'}
              </text>
            </g>
          )
        })}
        <text x={FILTER_AT[0]} y={FILTER_AT[1] + KERNEL * WEIGHT + 20} className="vis-note">
          click a weight to change it
        </text>

        {/* The feature map. */}
        {answers.map((answer, position) => {
          const value = activate(answer.sum)
          const done = filled(position)
          return (
            <g
              key={position}
              onPointerEnter={() => done && setProbe(position)}
              onPointerLeave={() => setProbe(null)}
            >
              <rect
                x={MAP_AT[0] + (position % OUT) * CELL}
                y={MAP_AT[1] + Math.floor(position / OUT) * CELL}
                width={CELL}
                height={CELL}
                style={{
                  ...(done ? heat(value, scale) : { fill: 'transparent' }),
                  stroke: 'var(--border)',
                  strokeDasharray: done ? undefined : '3 3',
                  transition: 'fill 0.25s',
                }}
              />
              {done && Math.abs(value) > 1e-9 && preset !== 'blur' && (
                <text
                  x={MAP_AT[0] + (position % OUT) * CELL + CELL / 2}
                  y={MAP_AT[1] + Math.floor(position / OUT) * CELL + CELL / 2 + 4}
                  textAnchor="middle"
                  className="vis-small"
                  pointerEvents="none"
                >
                  {shown(value, 0)}
                </text>
              )}
            </g>
          )
        })}
        {at !== null && (
          <motion.rect
            className="vis-glow-input"
            initial={false}
            animate={{ x: cellLeft, y: cellTop }}
            transition={glide}
            width={CELL}
            height={CELL}
            fill="none"
            style={{ stroke: 'var(--vis-input)' }}
            strokeWidth={3}
            pointerEvents="none"
          />
        )}
        <text x={MAP_AT[0]} y={MAP_AT[1] + OUT * CELL + 20} className="vis-note">
          hover a cell to see where it came from
        </text>
      </Stage>

      <Legend
        items={[
          { tone: 'input', text: 'the filter and the patch it sees now' },
          { tone: 'output', text: 'a positive response' },
          { tone: 'highlight', text: 'a negative response' },
        ]}
      />

      <Readout>{readout}</Readout>

      <Controls>
        <Choice
          label="Filter"
          explains="Each preset is a set of nine weights that looks for one pattern. Clicking a weight makes your own."
          options={[
            { value: 'vertical', label: 'Vertical edges' },
            { value: 'horizontal', label: 'Horizontal edges' },
            { value: 'blur', label: 'Blur' },
            { value: 'custom', label: 'Your own' },
          ]}
          value={preset}
          onChange={choosePreset}
        />
        <Choice
          label="Activation"
          explains="ReLU keeps positive responses and turns every negative one into 0, as most CNN layers do next."
          options={[
            { value: 'none', label: 'Raw sums' },
            { value: 'relu', label: 'ReLU' },
          ]}
          value={relu ? 'relu' : 'none'}
          onChange={(choice) => setRelu(choice === 'relu')}
        />
        <Player
          label="The scan"
          explains="One step moves the window one pixel and fills one cell of the feature map."
          playback={playback}
          unit="position"
        />
      </Controls>

      <TryThis
        items={[
          {
            label: 'Watch the scan',
            note: 'The window visits all 36 positions with the same nine weights. The upright stroke lights up on both sides: positive where ink begins, negative where it ends.',
            apply: () => {
              setImage(letterL())
              choosePreset('vertical')
              setRelu(false)
              seek(0)
              playback.toggle()
            },
          },
          {
            label: 'Horizontal edges',
            note: 'Now the foot lights up and the upright stroke goes quiet, except at its ends. Each filter detects one pattern; a CNN layer learns dozens of them.',
            apply: () => {
              setImage(letterL())
              setRelu(false)
              choosePreset('horizontal')
            },
          },
          {
            label: 'Move the L',
            note: 'Shift the drawing one pixel right and the feature map shifts with it. The same weights are used everywhere, so the pattern is found wherever it is.',
            apply: () => {
              setImage(letterL(1))
              setRelu(false)
              choosePreset('vertical')
            },
          },
          {
            label: 'Add ReLU',
            note: 'ReLU keeps only the positive answers: the map now marks just the edge where each stroke begins.',
            apply: () => {
              setImage(letterL())
              choosePreset('vertical')
              setRelu(true)
            },
          },
        ]}
      />
    </Visual>
  )
}
