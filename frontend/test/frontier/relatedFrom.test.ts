/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Frontier related-papers setting (frontier/relatedFrom): clamped, kept
 * in this browser.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import {
  RELATED_FROM,
  RELATED_FROM_MAX,
  clampRelatedFrom,
  setRelatedFrom,
} from '../../src/frontier/relatedFrom'

afterEach(() => setRelatedFrom(RELATED_FROM))

it('clamps to whole counts from 0 to the most allowed', () => {
  expect(clampRelatedFrom(-3)).toBe(0)
  expect(clampRelatedFrom(12.6)).toBe(13)
  expect(clampRelatedFrom(10_000)).toBe(RELATED_FROM_MAX)
})

it('keeps the count in this browser', () => {
  setRelatedFrom(5)
  expect(localStorage.getItem('ca.frontierRelatedFrom')).toBe('5')
  setRelatedFrom(0)
  expect(localStorage.getItem('ca.frontierRelatedFrom')).toBe('0')
})
