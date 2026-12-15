/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Which model-backed features can run, and which extras are installed, from the readiness probe — and unknown reads as ready.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import { extraReady, featureReady, needsExtra } from '../../src/setup/readiness'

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

it('reads an extra as installed unless the probe says it is missing', () => {
  expect(extraReady(null, 'sources')).toBe(true)
  // A server older than v9.48.0 sends no extras at all.
  expect(extraReady(keyless, 'sources')).toBe(true)
  const lean = { ...keyless, extras: { sources: false, pdf: true } }
  expect(extraReady(lean, 'sources')).toBe(false)
  expect(extraReady(lean, 'pdf')).toBe(true)
})

it('says what to install, by its published name', () => {
  const tip = needsExtra('sources', 'Your library')
  expect(tip).toContain("pip install 'curious-astronaut[sources]'")
  expect(tip).toContain('uv sync --extra sources')
})
