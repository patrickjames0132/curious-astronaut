/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The hand-written widgets' math and readouts: gradient descent's regimes by learning
 * rate, and the linear map's product and determinant.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { describe, expect, it } from 'vitest'
import { descent, gradientDescent, hop, loss } from '../../../src/visuals/widgets/gradientDescent'
import { apply, determinant, fromColumns, linearMap } from '../../../src/visuals/widgets/linearMap'

describe('gradient descent', () => {
  it('creeps in, lands, zigzags, bounces or blows up by the learning rate', () => {
    expect(descent(-2, 0.1, 1)[1]).toBeCloseTo(-1.4)
    expect(descent(-2, 0.5, 1)[1]).toBeCloseTo(1)
    const zigzag = descent(-2, 0.9, 2)
    expect(zigzag[1]).toBeGreaterThan(1)
    expect(zigzag[2]).toBeLessThan(1)
    expect(descent(-2, 1, 2)[2]).toBeCloseTo(-2)
    expect(Math.abs(descent(0, 1.1, 10)[10] - 1)).toBeGreaterThan(1)
  })

  it('says what each step did', () => {
    const at = (rate: number, steps: number) =>
      gradientDescent.readout({ rate, start: [-2.5, loss(-2.5)], steps })
    expect(at(0.1, 0)).toMatch(
      /^The slope here is −7\.00, so the first jump is η × slope = 0\.70 to the right/,
    )
    expect(at(0.1, 1)).toMatch(/down from 12\.25/)
    expect(at(0.5, 1)).toMatch(/at the minimum/)
    expect(at(1, 2)).toMatch(/bouncing between the two walls/)
    expect(at(1.1, 1)).toMatch(/up from 12\.25\. It jumped clean over the minimum/)
    // Mid-step, it reads the step it left.
    expect(at(0.1, 1.5)).toEqual(at(0.1, 1))
  })

  it('hops in an arc from one point on the curve to the next', () => {
    expect(hop(-2, 1, 0)).toEqual([-2, loss(-2)])
    expect(hop(-2, 1, 1)).toEqual([1, 0])
    const [, middle] = hop(-2, 1, 0.5)
    expect(middle).toBeGreaterThan((loss(-2) + loss(1)) / 2)
  })

  it('draws a draggable start held to the curve', () => {
    const shapes = gradientDescent.scene({ rate: 0.1, start: [-2.5, loss(-2.5)], steps: 0 })
    const handle = shapes.find((shape) => shape.kind === 'handle')!
    expect(handle.kind === 'handle' && handle.constrain?.([2, 40])).toEqual([2, loss(2)])
    expect(handle.kind === 'handle' && handle.constrain?.([9, 0])[0]).toBeCloseTo(4.85)
  })
})

describe('linear map', () => {
  const shear = { topLeft: 1, topRight: 1, bottomLeft: 0, bottomRight: 1 }

  it('multiplies and measures area', () => {
    expect(apply(shear, [1, 2])).toEqual([3, 2])
    expect(determinant(shear)).toBe(1)
    expect(determinant({ topLeft: 1, topRight: 2, bottomLeft: 0.5, bottomRight: 1 })).toBe(0)
  })

  it('builds A from where î and ĵ land, and reads it out', () => {
    expect(fromColumns([1, 0.5], [2, 1])).toEqual({
      topLeft: 1,
      topRight: 2,
      bottomLeft: 0.5,
      bottomRight: 1,
    })
    const values = { across: [1, 0] as const, up: [0, -1] as const, v: [1, 2] as const, grid: true }
    expect(linearMap.readout(values)).toMatch(
      /^\$A = \\begin\{bmatrix\} 1\.0 & 0\.0 .*sends v to Av = \(1\.0, −2\.0\)\. det A = −1\.00.*flipped over/,
    )
    expect(linearMap.readout({ ...values, across: [1, 0.5], up: [2, 1] })).toMatch(
      /det A = 0: the plane is squashed/,
    )
  })

  it('warps the grid only when asked', () => {
    const base = { across: [1, 0] as const, up: [0, 1] as const, v: [1, 1] as const }
    const segments = (grid: boolean) =>
      linearMap.scene({ ...base, grid }).filter((shape) => shape.kind === 'segment').length
    expect(segments(false)).toBe(0)
    expect(segments(true)).toBe(34)
  })
})
