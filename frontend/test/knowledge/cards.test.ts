/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The pyramid's cards (v9.79.0): what a card says, how its text wraps, and
 * its size, which depends on what it shows and never on the zoom. Text is measured by a
 * stand-in canvas at 5 units a character.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import {
  CARD_MAX_HEIGHT,
  CARD_WIDTH,
  cardLayout,
  CARD_IMAGE_HEIGHT,
  GROW_MS,
  grownBy,
  heightAt,
  partGrown,
  onToggle,
  cardSummary,
  wrapLines,
} from '../../src/knowledge/cards'
import type { KnowledgeNode } from '../../src/knowledge/model'

/** A canvas that measures every character as 5 units wide. */
const ctx = {
  font: '',
  measureText: (text: string) => ({ width: text.length * 5 }),
} as unknown as CanvasRenderingContext2D

/**
 * A course item.
 *
 * @param extra Its lesson, summary or images.
 * @returns The item.
 */
function item(extra: Partial<KnowledgeNode> = {}): KnowledgeNode {
  return { id: 'td learning', title: 'TD learning', kind: 'concept', ...extra } as KnowledgeNode
}

it('says the tutor’s one-liner, else the lesson’s opening sentence, else nothing', () => {
  expect(cardSummary(item())).toBe('')
  expect(cardSummary(item({ lesson: 'Long text.', summary: 'Learning from guesses.' }))).toBe(
    'Learning from guesses.',
  )
  expect(cardSummary(item({ lesson: 'TD **bootstraps** its guesses. Then more.' }))).toBe(
    'TD bootstraps its guesses.',
  )
  // An opening the canvas can't render says nothing rather than raw LaTeX.
  expect(cardSummary(item({ lesson: "It updates $V(s)$ from $V(s')$. More." }))).toBe('')
})

it('wraps to a width, cutting the last line it may take with an ellipsis', () => {
  expect(wrapLines(ctx, 'one two three', 100, 2)).toEqual(['one two three'])
  expect(wrapLines(ctx, 'alpha beta gamma delta', 55, 2)).toEqual(['alpha beta', 'gamma delta'])
  const cut = wrapLines(ctx, 'alpha beta gamma delta epsilon zeta', 55, 2)
  expect(cut).toHaveLength(2)
  expect(cut[1].endsWith('…')).toBe(true)
})

it('sizes a card by what it shows: the title alone until the lesson is written', () => {
  const bare = cardLayout(ctx, item())
  expect(bare.width).toBe(CARD_WIDTH)
  expect(bare.summary).toEqual([])
  expect(bare.image).toBeUndefined()
  const full = cardLayout(
    ctx,
    item({
      lesson: 'A lesson.',
      summary: 'Learning from its own guesses, one step at a time, again and again.',
      images: [{ image: '/api/figure_proxy?src=x', caption: 'TD', title: null, slot: 1 }],
    }),
  )
  expect(full.image).toBe('/api/figure_proxy?src=x')
  expect(full.summary.length).toBeGreaterThan(0)
  expect(full.height).toBeGreaterThan(bare.height)
  expect(full.height).toBeLessThanOrEqual(CARD_MAX_HEIGHT)
})

it('cuts a long summary behind an expand mark that grows the card to it all, and back', () => {
  const long = item({
    lesson: 'A lesson.',
    summary: Array.from({ length: 30 }, () => 'word').join(' '),
  })
  const folded = cardLayout(ctx, long)
  const grown = cardLayout(ctx, long, true)
  expect(folded.cut).toBe(true)
  expect(folded.summary).toHaveLength(3)
  expect(folded.summary[2].endsWith('…')).toBe(true)
  expect(grown.expanded).toBe(true)
  expect(grown.summary.length).toBeGreaterThan(3)
  expect(grown.height).toBeGreaterThan(folded.height)
  // The mark sits at the bottom-right, nowhere else.
  expect(onToggle(folded, 0, 0, folded.width / 2 - 10, folded.height / 2 - 10)).toBe(true)
  expect(onToggle(folded, 0, 0, 0, 0)).toBe(false)
  // A summary that fits has no mark.
  expect(cardLayout(ctx, item({ lesson: 'A.', summary: 'Short.' })).cut).toBe(false)
})

it('eases a card between folded and whole, from wherever it was (2026-12-30)', () => {
  const long = item({
    lesson: 'A lesson.',
    summary: Array.from({ length: 30 }, () => 'word').join(' '),
  })
  const folded = cardLayout(ctx, long)
  const whole = cardLayout(ctx, long, true)
  // Nothing clicked: where it is.
  expect([grownBy(undefined, false, 0), grownBy(undefined, true, 0)]).toEqual([0, 1])
  const opening = { from: 0, start: 100 }
  expect(grownBy(opening, true, 100)).toBe(0)
  const half = grownBy(opening, true, 100 + GROW_MS / 2)
  expect(half).toBeGreaterThan(0.5)
  expect(half).toBeLessThan(1)
  expect(grownBy(opening, true, 100 + GROW_MS)).toBe(1)
  // Folded again part way: from there, not from whole.
  expect(grownBy({ from: half, start: 200 }, false, 200)).toBeCloseTo(half)

  expect(partGrown(folded, whole, 0, true)).toBe(folded)
  expect(partGrown(folded, whole, 1, true)).toBe(whole)
  const between = partGrown(folded, whole, 0.5, false)
  expect(between.height).toBeCloseTo((folded.height + whole.height) / 2)
  expect(between).toMatchObject({ moving: true, expanded: false, summary: whole.summary })
})

it('drops its summary zoomed out past reading, and keeps its image (2026-12-30)', () => {
  const full = cardLayout(ctx, item({ lesson: 'A.', summary: 'Learning from guesses.' }))
  expect(heightAt(full, 1)).toBe(full.height)
  expect(heightAt(full, 0.3)).toBe(full.smallHeight)
  expect(full.smallHeight).toBeLessThan(full.height)
  const pictured = cardLayout(
    ctx,
    item({
      lesson: 'A.',
      summary: 'Learning from guesses.',
      images: [{ image: 'lead.png' }] as KnowledgeNode['images'],
    }),
  )
  expect(pictured.smallHeight).toBeGreaterThan(full.smallHeight + CARD_IMAGE_HEIGHT)
})
