/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A concept card's taste of its lesson — the first paragraph of prose, with the images the lesson shows above it.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import type { AnswerFigure } from '../../src/api'
import { lessonOpening } from '../../src/reader/ConceptCard'

/**
 * A lesson image.
 *
 * @param slot Its `<<FIG n>>` slot.
 * @param lead Whether it is the lesson's lead image.
 * @returns The image.
 */
function image(slot: number, lead = false): AnswerFigure {
  return { image: `/fig/${slot}.png`, caption: `Figure ${slot}`, title: null, slot, lead }
}

it('opens with the lead image the opening paragraph calls "the diagram above"', () => {
  // The shape every saved lesson with a lead image has (Patrick, 2026-12-14).
  const lesson = '<<FIG 1>>\n\nThe diagram above shows a convolution.\n\n<<FIG 2>>\n\nMore.'
  const { opening, above } = lessonOpening(lesson, [image(1, true), image(2)])
  expect(opening).toBe('The diagram above shows a convolution.')
  expect(above.map((figure) => figure.slot)).toEqual([1])
})

it('shows the lead image first even when its marker sits later', () => {
  const lesson = 'Opening words.\n\n<<FIG 1>>'
  const { opening, above } = lessonOpening(lesson, [image(1, true)])
  expect(opening).toBe('Opening words.')
  expect(above.map((figure) => figure.slot)).toEqual([1])
})

it('adds an image placed before the opening, skipping headings', () => {
  const lesson = '## Start\n\n<<FIG 2>>\n\nAs drawn above.\n\n<<FIG 3>>'
  const { opening, above } = lessonOpening(lesson, [image(2), image(3)])
  expect(opening).toBe('As drawn above.')
  expect(above.map((figure) => figure.slot)).toEqual([2])
})

it('reads a lesson without images as before', () => {
  expect(lessonOpening('# Title\n\nJust prose.\n\nMore prose.')).toEqual({
    opening: 'Just prose.',
    above: [],
  })
})
