/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Criticisms chart's arithmetic — its span of years, its labelled years, and a lane's dots.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import { chartSpan, chartTicks, laneDots } from '../../src/criticisms/Chart'
import type { CitingPaper, Criticism } from '../../src/api'

/** A citing paper.
 * @param id Its id.
 * @param year Its year.
 * @returns The paper.
 */
function paper(id: string, year: number | null): CitingPaper {
  return { id, arxiv_id: null, title: id, year, authors: null, citation_count: 1, url: null }
}

const CRITICISM: Criticism = {
  name: 'Quadratic cost',
  summary: 'It scales badly.',
  papers: 4,
  quotes: [
    { text: 'One.', paper: paper('flash', 2023) },
    { text: 'Two.', paper: paper('restormer', 2021) },
    { text: 'Again.', paper: paper('flash', 2023) },
    { text: 'Three.', paper: paper('vit', 2021) },
    { text: 'Four.', paper: paper('undated', null) },
  ],
  ways: [
    { approach: 'Tiles', how: 'Tiled.', tradeoff: null, quote: null, paper: paper('flash', 2023) },
  ],
}

it('spans from the paper to this year, or from its first critic when its year is unknown', () => {
  expect(chartSpan([CRITICISM], 2017, 2026)).toEqual({ first: 2017, last: 2026 })
  expect(chartSpan([CRITICISM], null, 2026)).toEqual({ first: 2021, last: 2026 })
  expect(chartSpan([], 2026, 2026)).toEqual({ first: 2026, last: 2027 })
})

it('labels the first and last years and about two between, never crowding the last', () => {
  expect(chartTicks(2017, 2026)).toEqual([2017, 2020, 2023, 2026])
  expect(chartTicks(2015, 2026)).toEqual([2015, 2019, 2023, 2026])
  expect(chartTicks(2019, 2026)).toEqual([2019, 2022, 2026])
  expect(chartTicks(2025, 2026)).toEqual([2025, 2026])
})

it('dots each paper raising it once, in year order, the ones addressing it marked', () => {
  const dots = laneDots(CRITICISM)
  expect(dots.map((dot) => [dot.key, dot.year, dot.stack, dot.addressed])).toEqual([
    ['restormer', 2021, 0, false],
    ['vit', 2021, 1, false],
    ['flash', 2023, 0, true],
  ])
})
