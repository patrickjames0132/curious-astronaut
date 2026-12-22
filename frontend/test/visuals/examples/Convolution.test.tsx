// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The convolution visual (v9.107.0): each position's nine products and sum, the L's
 * edges found by the vertical filter, and the filter, ReLU and a weight click changing the map.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import Convolution, { OUT, letterL, respond } from '../../../src/visuals/examples/Convolution'

afterEach(cleanup)

const VERTICAL = [-1, 0, 1, -1, 0, 1, -1, 0, 1]

describe('respond', () => {
  it('multiplies the window by the weights and adds them up', () => {
    const image = letterL()
    // Rows 1–3, columns 0–2: the stroke is the window's right column.
    expect(respond(image, VERTICAL, 1 * OUT + 0)).toEqual({
      products: [0, 0, 1, 0, 0, 1, 0, 0, 1],
      sum: 3,
    })
    // Columns 2–4: the stroke is now the left column.
    expect(respond(image, VERTICAL, 1 * OUT + 2).sum).toBe(-3)
    // Far from any ink.
    expect(respond(image, VERTICAL, 5).sum).toBe(0)
  })

  it('finds the same edge one place over when the drawing moves', () => {
    expect(respond(letterL(1), VERTICAL, 1 * OUT + 1).sum).toBe(
      respond(letterL(), VERTICAL, 1 * OUT).sum,
    )
  })
})

describe('Convolution', () => {
  it('opens on the finished map, and a filter, ReLU or a weight changes it', () => {
    render(<Convolution />)
    const readout = () => document.querySelector('.vis-readout')!.textContent!
    expect(readout()).toMatch(/responds at 16 of 36 positions.*up-and-down edges/)
    fireEvent.click(screen.getByRole('radio', { name: 'ReLU' }))
    expect(readout()).toMatch(/responds at 8 of 36/)
    fireEvent.click(screen.getByRole('radio', { name: 'Horizontal edges' }))
    expect(readout()).toMatch(/side-to-side edges/)
    fireEvent.click(screen.getByRole('button', { name: /Weight 1:/ }))
    expect(screen.getByRole('radio', { name: 'Your own' }).getAttribute('aria-checked')).toBe(
      'true',
    )
    expect(readout()).toMatch(/match your weights/)
  })
})
