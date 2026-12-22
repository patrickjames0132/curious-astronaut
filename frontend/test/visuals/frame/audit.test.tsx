// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The sandbox's checks on a drawn visual (v9.107.0): a whole visual passes; one
 * outside the kit, one missing its parts or out of order, one off the type scale or the palette,
 * one showing NaN, and one whose TeX lost its backslashes or doesn't parse (v9.108.0) are each told so.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { Choice, Controls, Legend, Readout, Stage, TryThis, Visual } from 'house'
import { audit, houseColour } from '../../../src/visuals/frame/audit'

afterEach(cleanup)

/**
 * A small visual, whole unless told otherwise.
 *
 * @param props Component props.
 * @param props.readout The readout's sentence.
 * @param props.radius The circle's radius, as drawn.
 * @param props.experiments How many Try this.
 * @param props.explains The control's explanation.
 * @param props.children Anything more in the stage.
 * @returns The visual.
 */
function Small({
  readout = 'It shows one circle.',
  radius = '10',
  experiments = 2,
  explains = 'Sets the size.',
  children,
}: {
  readout?: string
  radius?: string
  experiments?: number
  explains?: string
  children?: React.ReactNode
}) {
  return (
    <Visual title="A circle" intro="Look at it.">
      <Stage width={100} height={100} label="A circle">
        <circle
          cx={50}
          cy={50}
          r={radius}
          style={{ fill: 'color-mix(in srgb, var(--vis-output) 40%, transparent)' }}
        />
        <line x1={0} y1={0} x2={10} y2={10} style={{ stroke: 'var(--vis-input)' }} />
        <text x={10} y={90} className="vis-note">
          a label
        </text>
        {children}
      </Stage>
      <Legend items={[{ tone: 'input', text: 'the circle' }]} />
      <Readout>{readout}</Readout>
      <Controls>
        <Choice
          label="Size"
          explains={explains}
          options={[{ value: 'small', label: 'Small' }]}
          value="small"
          onChange={() => undefined}
        />
      </Controls>
      <TryThis
        items={Array.from({ length: experiments }, (_, index) => ({
          label: `Try ${index}`,
          note: 'Notice it.',
          apply: () => undefined,
        }))}
      />
    </Visual>
  )
}

describe('audit', () => {
  it('passes a whole visual', () => {
    const { container } = render(<Small />)
    expect(audit(container)).toEqual([])
  })

  it('asks for the kit, and for each missing part', () => {
    const { container, rerender } = render(<svg />)
    expect(audit(container)).toEqual(['It must render inside <Visual> from "house".'])
    rerender(<Small readout="" experiments={1} explains="" />)
    expect(audit(container)).toEqual([
      'Add a <Readout> saying what the picture shows right now.',
      'The control “Size” needs explains: what it changes.',
      'Add <TryThis> with at least two experiments.',
    ])
  })

  it('catches NaN, in the words and in the drawing', () => {
    const { container } = render(<Small readout="The area is NaN." radius="NaN" />)
    expect(audit(container)).toEqual([
      'It shows NaN in “The area is NaN.”.',
      'A <circle> in the stage has r=“NaN”.',
    ])
  })

  it('catches math whose backslashes a plain string ate, and passes sound math', () => {
    const { container, rerender } = render(
      // What "min(1, w_{\mathrm{new}} / \frac{a}{b})" becomes in a plain JS string.
      <Small readout={'Accept with $min(1, w_{mathrm{new}} / \frac{a}{b})$.'} />,
    )
    const found = audit(container)
    expect(found).toHaveLength(1)
    expect(found[0]).toMatch(/^The math “min\(1, w_\{mathrm\{new\}\}.* lost its backslashes/)
    rerender(<Small readout={String.raw`Broken $\frac{a}{$ here.`} />)
    expect(audit(container)).toEqual([expect.stringMatching(/^The math “.*” doesn't parse: /)])
    rerender(
      <Small
        readout={String.raw`Accept with $\min(1, w_{\mathrm{new}} / \frac{a}{b}) + \text{the sum}$.`}
      />,
    )
    expect(audit(container)).toEqual([])
  })

  it('holds the picture to the type scale and the palette', () => {
    const { container } = render(
      <Small>
        <text x={5} y={5}>
          bare
        </text>
        <text x={5} y={20} className="vis-name" style={{ fontSize: 22 }}>
          shouting
        </text>
        <rect width={4} height={4} fill="#ff0000" />
        <path d="M0,0 L1,1" style={{ stroke: 'rgb(0, 0, 0)' }} />
        <circle r={2} fill="red" />
      </Small>,
    )
    expect(audit(container)).toEqual([
      'The label “bare” needs a type class: vis-name, vis-label, vis-number, vis-note, vis-small.',
      'A <text> sets its own font, size or weight (“shouting”): use the type classes only.',
      'A <rect> is coloured “#ff0000”: use the house colours, var(--vis-input) and the rest, or a color-mix of them.',
      'A <path> is coloured “rgb(0, 0, 0)”: use the house colours, var(--vis-input) and the rest, or a color-mix of them.',
      'A <circle> is coloured “red”: use the house colours, var(--vis-input) and the rest, or a color-mix of them.',
    ])
  })

  it('knows a house colour', () => {
    expect(houseColour('var(--vis-highlight)')).toBe(true)
    expect(houseColour('color-mix(in srgb, var(--vis-output) 40%, transparent)')).toBe(true)
    expect(houseColour('none')).toBe(true)
    expect(houseColour('url(#arrow)')).toBe(true)
    expect(houseColour('#123')).toBe(false)
    expect(houseColour('color-mix(in srgb, var(--vis-output) 40%, white)')).toBe(false)
    expect(houseColour('steelblue')).toBe(false)
  })

  it('keeps the kit’s parts, in order, and nothing else in the card', () => {
    const { container } = render(<Small />)
    const card = container.querySelector('.vis-widget')!
    card.append(card.querySelector('.vis-stage')!)
    card.append(document.createElement('div'))
    expect(audit(container)).toEqual([
      '<Stage> must come before <TryThis>: the order is Stage, Legend, Readout, Controls, TryThis.',
      "Only the kit's parts go in <Visual>; a <div> was found. Draw extra pictures inside the <Stage>.",
    ])
  })
})
