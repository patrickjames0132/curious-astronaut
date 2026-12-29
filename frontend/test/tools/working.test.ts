/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: What a card's pill says its tool is doing (`tools/working`).
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import { pillWords, type CardTool } from '../../src/tools/working'

/**
 * A pill's words for some keys under a prefix.
 * @param tool The card.
 * @param rests What follows the prefix in each key.
 * @returns The words.
 */
const words = (tool: CardTool, ...rests: string[]) =>
  pillWords(
    tool,
    'x:1:',
    rests.map((rest) => `x:1:${rest}`),
  ).map((each) => each.word)

it('says Drawing and Briefing on the card they happen in', () => {
  expect(words('knowledge', 'node1', 'expand:node2')).toEqual(['Teaching'])
  expect(words('knowledge', 'visual:node1', 'node1')).toEqual(['Teaching', 'Drawing'])
  expect(words('frontier', 'briefing:week')).toEqual(['Briefing'])
  expect(words('frontier', 'look:', 'news:week', 'open:week')).toEqual(['Looking'])
  expect(words('reviews', '')).toEqual(['Reviewing'])
  expect(words('reviews', 'briefing')).toEqual(['Briefing'])
  expect(words('reader', 'pdf')).toEqual(['Reading'])
})

it('says nothing for another subject’s work, or with no prefix', () => {
  expect(pillWords('reviews', 'reviews:p1:', ['reviews:p10:'])).toEqual([])
  expect(pillWords('reviews', null, ['reviews:p1:'])).toEqual([])
})
