/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Hand-written widget: a 2×2 matrix as a map of the plane. Picture-first,
 * with no sliders: the reader drags where î = (1, 0) and ĵ = (0, 1) land
 * (A's columns), and the whole grid warps with them, the unit square
 * becoming the shaded shape whose area is |det A|. A third handle, v, shows
 * a single vector and its image Av. The experiments are the classic maps: a
 * rotation, a stretch, a shear, a reflection, and a collapse onto a line.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { shown } from '../format'
import type { Point, Shape, Values, WidgetSpec } from '../types'

/** The plot's half-width, in units. */
const REACH = 4
/** How far the warped grid's lines run, past the window's edge. */
const GRID = 8

/** A 2×2 matrix, by rows. */
export interface Matrix {
  topLeft: number
  topRight: number
  bottomLeft: number
  bottomRight: number
}

/**
 * Apply a matrix to a vector.
 *
 * @param matrix The matrix.
 * @param vector The vector.
 * @returns The product.
 */
export function apply(matrix: Matrix, vector: Point): Point {
  const [across, up] = vector
  return [
    matrix.topLeft * across + matrix.topRight * up,
    matrix.bottomLeft * across + matrix.bottomRight * up,
  ]
}

/**
 * A matrix's determinant: how it scales areas, and by its sign whether it
 * flips the plane over.
 *
 * @param matrix The matrix.
 * @returns ad − bc.
 */
export function determinant(matrix: Matrix): number {
  return matrix.topLeft * matrix.bottomRight - matrix.topRight * matrix.bottomLeft
}

/**
 * The matrix whose columns are where î and ĵ land.
 *
 * @param across Where (1, 0) lands.
 * @param up Where (0, 1) lands.
 * @returns The matrix.
 */
export function fromColumns(across: Point, up: Point): Matrix {
  return { topLeft: across[0], topRight: up[0], bottomLeft: across[1], bottomRight: up[1] }
}

/**
 * Read the controls.
 *
 * @param values The widget's values.
 * @returns The matrix, the vector, and whether the grid shows.
 */
function read(values: Values) {
  return {
    matrix: fromColumns(values.across as Point, values.up as Point),
    vector: values.v as Point,
    showGrid: values.grid === true,
  }
}

/**
 * A number for TeX: one decimal, a plain hyphen (KaTeX sets the minus).
 *
 * @param value The number.
 * @returns Its TeX.
 */
function tex(value: number): string {
  const text = value.toFixed(1)
  return text === '-0.0' ? '0.0' : text
}

/**
 * The picture.
 *
 * @param values The widget's values.
 * @returns The shapes.
 */
function scene(values: Values): Shape[] {
  const { matrix, vector, showGrid } = read(values)
  const origin: Point = [0, 0]
  const across = apply(matrix, [1, 0])
  const up = apply(matrix, [0, 1])
  const shapes: Shape[] = []
  if (showGrid)
    for (let line = -GRID; line <= GRID; line++) {
      for (const [from, to] of [
        [
          [line, -GRID],
          [line, GRID],
        ],
        [
          [-GRID, line],
          [GRID, line],
        ],
      ] as [Point, Point][])
        shapes.push({
          kind: 'segment',
          from: apply(matrix, from),
          to: apply(matrix, to),
          tone: 'output',
          weight: line === 0 ? 1.6 : 1,
          opacity: line === 0 ? 0.6 : 0.3,
        })
    }
  shapes.push(
    { kind: 'polygon', points: [origin, across, apply(matrix, [1, 1]), up], tone: 'output' },
    { kind: 'arrow', from: origin, to: apply(matrix, vector), tone: 'output', label: 'Av' },
    { kind: 'arrow', from: origin, to: vector, tone: 'input', label: 'v' },
    { kind: 'arrow', from: origin, to: across, tone: 'highlight' },
    { kind: 'arrow', from: origin, to: up, tone: 'highlight' },
    { kind: 'handle', control: 'across', at: across, tone: 'highlight', label: 'Aî' },
    { kind: 'handle', control: 'up', at: up, tone: 'highlight', label: 'Aĵ' },
    { kind: 'handle', control: 'v', at: vector, tone: 'input' },
  )
  return shapes
}

/**
 * The current state in words, the matrix typeset.
 *
 * @param values The widget's values.
 * @returns The readout.
 */
function readout(values: Values): string {
  const { matrix, vector } = read(values)
  const [imageX, imageY] = apply(matrix, vector)
  const det = determinant(matrix)
  const written =
    `$A = \\begin{bmatrix} ${tex(matrix.topLeft)} & ${tex(matrix.topRight)} \\\\ ` +
    `${tex(matrix.bottomLeft)} & ${tex(matrix.bottomRight)} \\end{bmatrix}$`
  const image = `sends v to Av = (${shown(imageX, 1)}, ${shown(imageY, 1)})`
  if (Math.abs(det) < 0.02)
    return `${written} ${image}. det A = 0: the plane is squashed onto a line, so the square has no area left.`
  const flip = det < 0 ? ', and the plane is flipped over' : ''
  return `${written} ${image}. det A = ${shown(det)}: every area is scaled by ${shown(Math.abs(det))}${flip}.`
}

/** A linear map, as a widget. */
export const linearMap: WidgetSpec = {
  title: 'A matrix moves every point of the plane',
  intro:
    'A 2×2 matrix A is decided by where it sends î = (1, 0) and ĵ = (0, 1): those are its columns. Drag the two coral points and the whole grid follows; drag the blue v to see one vector carried along.',
  frame: { x: [-REACH, REACH], y: [-REACH, REACH], xLabel: '$x$', yLabel: '$y$', square: true },
  controls: [
    {
      kind: 'point',
      id: 'across',
      label: 'Where î lands',
      explains: 'The first column of A.',
      initial: [1, 0.3],
      tone: 'highlight',
    },
    {
      kind: 'point',
      id: 'up',
      label: 'Where ĵ lands',
      explains: 'The second column of A.',
      initial: [0.5, 1.2],
      tone: 'highlight',
    },
    {
      kind: 'point',
      id: 'v',
      label: 'The vector v',
      explains: 'Any vector; Av is where A carries it.',
      initial: [1.5, 1],
      tone: 'input',
    },
    {
      kind: 'toggle',
      id: 'grid',
      label: 'Show the warped grid',
      explains: 'Where A sends every line of the grid.',
      initial: true,
    },
  ],
  legend: [
    { tone: 'highlight', text: 'A’s columns, where î and ĵ land' },
    { tone: 'output', text: 'the grid and unit square after A, and Av' },
    { tone: 'input', text: 'the vector v' },
  ],
  scene,
  readout,
  experiments: [
    {
      label: 'Rotate',
      note: 'î lands on (0, 1) and ĵ on (−1, 0): a quarter turn. det A = 1, so shapes turn but keep their size.',
      set: { across: [0, 1], up: [-1, 0] },
    },
    {
      label: 'Stretch',
      note: 'î goes to (2, 0), ĵ stays put: every x doubles, the square becomes a 2 × 1 rectangle, det A = 2.',
      set: { across: [2, 0], up: [0, 1] },
    },
    {
      label: 'Shear',
      note: 'ĵ leans over to (1, 1): each row slides sideways by its height. The square leans, but its area stays 1.',
      set: { across: [1, 0], up: [1, 1] },
    },
    {
      label: 'Reflect',
      note: 'ĵ flips to (0, −1): the plane is mirrored in the x-axis. det A = −1: same size, turned over.',
      set: { across: [1, 0], up: [0, -1] },
    },
    {
      label: 'Collapse',
      note: 'ĵ lands on twice î, so both columns point the same way: every point falls onto one line, det A = 0. Drag v and watch Av slide along it.',
      set: { across: [1, 0.5], up: [2, 1] },
    },
  ],
}
