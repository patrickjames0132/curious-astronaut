/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The tours with and without Nova — her stops drop keyless, and their keyless twins join.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import { CARDS_TOUR, HOME_TOUR, READER_TOUR, forNova } from '../../src/tour/steps'

const titles = (steps: { title: string }[]) => steps.map((step) => step.title)

it('keeps every Nova stop, and no keyless one, with a model set up', () => {
  expect(forNova(HOME_TOUR, true).some((step) => step.needs === 'keyless')).toBe(false)
  expect(titles(forNova(HOME_TOUR, true))).toContain('While Nova answers')
})

it('drops Nova’s stops keyless and teaches search in their place', () => {
  const home = forNova(HOME_TOUR, false)
  expect(titles(home)).not.toContain('While Nova answers')
  expect(titles(home)).not.toContain('One chat, every view')
  const start = home.filter((step) => step.title === 'Start here')
  expect(start).toHaveLength(1)
  expect(start[0].body).toMatch(/search/i)
})

it('drops every stop staged on Nova’s open panel', () => {
  for (const tour of [CARDS_TOUR, READER_TOUR]) {
    expect(forNova(tour, false).some((step) => step.stage === 'assistant')).toBe(false)
  }
  expect(titles(forNova(CARDS_TOUR, false))).toContain('Some cards need AI')
})
