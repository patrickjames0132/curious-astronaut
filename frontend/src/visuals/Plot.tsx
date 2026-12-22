/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The kit's plot: a widget's scene drawn by **Mafs** (mafs.dev, MIT), a React
 * library made for interactive math explainers. It owns the polish the
 * hand-rolled SVG of the first cut lacked: smooth function plots, proper
 * arrowheads, a grid with subdivisions, and draggable points with a ring
 * that grows under the pointer, and keyboard moves. The kit maps its shapes
 * onto Mafs's, its colours (by role, `Tone`) onto the app's inks, and labels
 * TeX into Unicode serif text set beside a point at a fixed pixel gap.
 * Panning and zooming are off: the window is the widget's to choose.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import {
  Coordinates,
  Line,
  Mafs,
  MovablePoint,
  Plot as MafsPlot,
  Point as MafsPoint,
  Polygon,
  Polyline,
  Text,
  Vector,
  type CardinalDirection,
  type vec,
} from 'mafs'
import 'mafs/core.css'
import 'mafs/font.css'
import MathText from '../notation/MathText'
import { latexToUnicode } from '../notation/latexToUnicode'
import type { Frame, HandleShape, Point, Shape, Tone } from './types'

/** The plot's height in pixels: taller for geometry, which is square. */
const HEIGHT = 320
const SQUARE_HEIGHT = 420

/**
 * A role's colour, as the CSS variable `visuals.css` sets.
 *
 * @param tone The role.
 * @returns The colour.
 */
function ink(tone: Tone): string {
  return `var(--vis-${tone})`
}

/**
 * Mafs's own point type, from ours.
 *
 * @param point Ours, read-only.
 * @returns A copy Mafs may hold.
 */
function vector(point: Point): vec.Vector2 {
  return [point[0], point[1]]
}

/**
 * Which side of a point a label should sit on: away from where its arrow
 * came from, so it never sits on the line.
 *
 * @param from Where the arrow starts.
 * @param to Its tip.
 * @returns The compass side.
 */
function sideAway(from: Point, to: Point): CardinalDirection {
  const across = to[0] - from[0]
  const up = to[1] - from[1]
  return `${up >= 0 ? 'n' : 's'}${across >= 0 ? 'e' : 'w'}` as CardinalDirection
}

/**
 * A tick's text: no trailing zeros, a true minus sign, and none at the
 * origin, which is clear without it.
 *
 * @param value The tick.
 * @returns Its text.
 */
function tick(value: number): string {
  if (Math.abs(value) < 1e-9) return ''
  const text = String(Number(value.toFixed(6)))
  return text.startsWith('-') ? `−${text.slice(1)}` : text
}

/**
 * A label on the plot: TeX as Unicode serif italics, beside a point.
 *
 * @param props Component props.
 * @param props.at The point.
 * @param props.tex Its TeX.
 * @param props.tone Its colour's role.
 * @param props.side Which side of the point.
 * @returns The text.
 */
function Label({
  at,
  tex,
  tone,
  side,
}: {
  at: Point
  tex: string
  tone: Tone
  side: CardinalDirection
}) {
  return (
    <Text
      x={at[0]}
      y={at[1]}
      attach={side}
      attachDistance={14}
      size={17}
      color={ink(tone)}
      svgTextProps={{ className: 'vis-label' }}
    >
      {latexToUnicode(tex)}
    </Text>
  )
}

/**
 * Draw a widget's scene.
 *
 * @param props Component props.
 * @param props.frame The window and the axes' names.
 * @param props.shapes What to draw.
 * @param props.onDrag A handle moved: its control id and new point.
 * @returns The plot.
 */
export default function Plot({
  frame,
  shapes,
  onDrag,
}: {
  frame: Frame
  shapes: readonly Shape[]
  onDrag: (id: string, point: Point) => void
}) {
  return (
    <div className="vis-plot">
      <Mafs
        height={frame.square ? SQUARE_HEIGHT : HEIGHT}
        viewBox={{ x: vector(frame.x), y: vector(frame.y), padding: 0 }}
        preserveAspectRatio={frame.square ? 'contain' : false}
        pan={false}
        zoom={false}
      >
        <Coordinates.Cartesian
          xAxis={{ lines: frame.xStep ?? 1, labels: tick }}
          yAxis={{ lines: frame.yStep ?? 1, labels: tick }}
        />
        {shapes.map((shape, index) => (
          <ShapeView key={index} shape={shape} onDrag={onDrag} />
        ))}
      </Mafs>
      <span className="vis-axis-name vis-axis-y">
        <MathText>{`↑ ${frame.yLabel}`}</MathText>
      </span>
      <span className="vis-axis-name vis-axis-x">
        <MathText>{`${frame.xLabel} →`}</MathText>
      </span>
    </div>
  )
}

/**
 * Draw one shape.
 *
 * @param props Component props.
 * @param props.shape The shape.
 * @param props.onDrag A handle moved.
 * @returns Its Mafs element.
 */
function ShapeView({
  shape,
  onDrag,
}: {
  shape: Shape
  onDrag: (id: string, point: Point) => void
}) {
  const color = ink(shape.tone)
  switch (shape.kind) {
    case 'function':
      return (
        <MafsPlot.OfX
          y={shape.y}
          color={color}
          weight={3}
          style={shape.dashed ? 'dashed' : 'solid'}
        />
      )
    case 'curve':
      return (
        <Polyline
          points={shape.points.map(vector)}
          color={color}
          weight={2.5}
          fillOpacity={0}
          strokeStyle={shape.dashed ? 'dashed' : 'solid'}
        />
      )
    case 'segment':
      return (
        <Line.Segment
          point1={vector(shape.from)}
          point2={vector(shape.to)}
          color={color}
          weight={shape.weight ?? 2.5}
          opacity={shape.opacity ?? 1}
          style={shape.dashed ? 'dashed' : 'solid'}
        />
      )
    case 'arrow':
      return (
        <>
          <Vector tail={vector(shape.from)} tip={vector(shape.to)} color={color} weight={3} />
          {shape.label && (
            <Label
              at={shape.to}
              tex={shape.label}
              tone={shape.tone}
              side={sideAway(shape.from, shape.to)}
            />
          )}
        </>
      )
    case 'dot':
      return (
        <>
          <MafsPoint x={shape.at[0]} y={shape.at[1]} color={color} />
          {shape.label && <Label at={shape.at} tex={shape.label} tone={shape.tone} side="ne" />}
        </>
      )
    case 'handle':
      return <HandleView shape={shape} onDrag={onDrag} />
    case 'polygon':
      return (
        <Polygon
          points={shape.points.map(vector)}
          color={color}
          fillOpacity={0.18}
          strokeOpacity={0.6}
          weight={1.5}
        />
      )
    case 'label':
      return <Label at={shape.at} tex={shape.tex} tone={shape.tone} side="ne" />
  }
}

/**
 * A draggable point. Its position comes from the scene, which the widget
 * builds from its values, so it always shows the control it sets.
 *
 * @param props Component props.
 * @param props.shape The handle.
 * @param props.onDrag It moved.
 * @returns The point, and its label.
 */
function HandleView({
  shape,
  onDrag,
}: {
  shape: HandleShape
  onDrag: (id: string, point: Point) => void
}) {
  const constrain = shape.constrain
  return (
    <>
      <MovablePoint
        point={vector(shape.at)}
        color={ink(shape.tone)}
        constrain={constrain ? (point) => vector(constrain(point)) : undefined}
        onMove={(point) => onDrag(shape.control, [point[0], point[1]])}
      />
      {shape.label && <Label at={shape.at} tex={shape.label} tone={shape.tone} side="ne" />}
    </>
  )
}
