// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The MDP visual (v9.107.0): its policy values solved exactly, against the textbook
 * numbers; drives that follow the policy and end at Overheated; and the diagram's dots and the
 * controls choosing the policy the readout values.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import MarkovDecision, {
  actionWorth,
  drive,
  policyWorth,
} from '../../../src/visuals/examples/MarkovDecision'

afterEach(cleanup)

describe('policyWorth', () => {
  it('solves the Bellman equations exactly', () => {
    const steady = policyWorth({ cool: 'slow', warm: 'slow' }, 0.9)
    expect(steady.cool).toBeCloseTo(10)
    expect(steady.warm).toBeCloseTo(10)
    const best = policyWorth({ cool: 'fast', warm: 'slow' }, 0.9)
    expect(best.cool).toBeCloseTo(15.5)
    expect(best.warm).toBeCloseTo(14.5)
    expect(policyWorth({ cool: 'fast', warm: 'fast' }, 0.9).cool).toBeCloseTo(-2.5 / 0.55)
  })

  it('finds no better action under the best policy, and Fast from Cool under Slow everywhere', () => {
    const best = policyWorth({ cool: 'fast', warm: 'slow' }, 0.9)
    expect(actionWorth('cool', 'slow', best, 0.9)).toBeLessThan(best.cool)
    expect(actionWorth('warm', 'fast', best, 0.9)).toBeLessThan(best.warm)
    const steady = policyWorth({ cool: 'slow', warm: 'slow' }, 0.9)
    expect(actionWorth('cool', 'fast', steady, 0.9)).toBeCloseTo(11)
  })
})

describe('drive', () => {
  it('follows the policy, the same way for the same seed, and stops on overheating', () => {
    const trip = drive({ cool: 'fast', warm: 'fast' }, 3)
    expect(drive({ cool: 'fast', warm: 'fast' }, 3)).toEqual(trip)
    expect(trip.every((leg) => leg.action === 'fast')).toBe(true)
    expect(trip.at(-1)?.to).toBe('overheated')
    expect(drive({ cool: 'slow', warm: 'slow' }, 3)).toHaveLength(8)
  })
})

describe('MarkovDecision', () => {
  it('chooses the policy from the diagram or the controls, and the readout follows', () => {
    render(<MarkovDecision />)
    const readout = () => document.querySelector('.vis-readout')!.textContent!
    expect(readout()).toMatch(/From Cool, Fast would be worth/)
    fireEvent.click(screen.getByRole('button', { name: 'Fast from Cool' }))
    expect(readout()).toMatch(/Neither state gains by switching/)
    fireEvent.click(screen.getAllByRole('radio', { name: 'Fast' })[1])
    expect(readout()).toMatch(/From Warm, Slow would be worth/)
    fireEvent.click(screen.getByRole('button', { name: 'Slow everywhere' }))
    expect(screen.getByText(/A steady \+1 forever/)).toBeTruthy()
  })
})
