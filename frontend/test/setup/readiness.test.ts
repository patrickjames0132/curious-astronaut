/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Which model-backed features can run, from the readiness probe — and unknown reads as ready.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import { featureReady } from '../../src/setup/readiness'

const keyless = {
  agents: { researcher: false, lecturer: false, summarizer: false, tutor: false },
  data: { s2: false, openalex: false },
}

it('reads unknown as ready, so a configured app never flashes grey', () => {
  expect(featureReady(null, 'nova')).toBe(true)
  expect(featureReady(null, 'knowledge')).toBe(true)
})

it('needs every agent behind a feature', () => {
  expect(featureReady(keyless, 'nova')).toBe(false)
  const tutorOnly = { ...keyless, agents: { ...keyless.agents, tutor: true } }
  expect(featureReady(tutorOnly, 'knowledge')).toBe(true)
  expect(featureReady(tutorOnly, 'reviews')).toBe(false)
})

it('does not lock a feature over an agent the probe did not mention', () => {
  expect(featureReady({ agents: {}, data: keyless.data }, 'tldr')).toBe(true)
})
