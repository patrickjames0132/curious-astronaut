/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Graph view's speech bubbles (v9.82.0): which lesson picture a node's
 * bubble shows, where it sits (above and right, its tail on the disc), and its fade.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import {
  BUBBLE_WIDTH,
  FADE_FROM_PX,
  FADE_TO_PX,
  BUBBLE_LIMIT,
  bubbleAlpha,
  bubbleBox,
  courseWeights,
  placeBubbles,
  type Candidate,
} from '../../src/knowledge/bubbles'
import { createMap, withChildren } from '../../src/knowledge/model'
import { lessonLead } from '../../src/knowledge/cards'
import type { KnowledgeNode } from '../../src/knowledge/model'

it('shows a written lesson’s lead picture, else its first, else none', () => {
  const node = { id: 'q', title: 'Q-learning', kind: 'concept' } as KnowledgeNode
  const first = { image: '/first', caption: '', title: null }
  const lead = { image: '/lead', caption: '', title: null, lead: true }
  expect(lessonLead({ ...node, images: [first] })).toBeUndefined()
  expect(lessonLead({ ...node, lesson: 'L.', images: [first] })).toBe('/first')
  expect(lessonLead({ ...node, lesson: 'L.', images: [first, lead] })).toBe('/lead')
  expect(lessonLead({ ...node, lesson: 'L.' })).toBeUndefined()
})

it('sits above and to the right, its tail ending just off the disc’s edge', () => {
  const box = bubbleBox(100, 100, 8)
  expect(box.left).toBeGreaterThan(100 + 8 * Math.SQRT1_2)
  expect(box.top + box.height).toBeLessThan(100 - 8 * Math.SQRT1_2)
  // The tip is down-left of the bubble, at the disc's top-right edge.
  expect(box.tipX).toBeLessThan(box.tailFrom)
  expect(box.tipY).toBeGreaterThan(box.top + box.height)
  expect(Math.hypot(box.tipX - 100, box.tipY - 100)).toBeCloseTo(8 + Math.SQRT2, 5)
})

it('fades out as the view zooms far out', () => {
  expect(bubbleAlpha(FADE_TO_PX / BUBBLE_WIDTH)).toBe(1)
  expect(bubbleAlpha(3)).toBe(1)
  expect(bubbleAlpha(FADE_FROM_PX / BUBBLE_WIDTH)).toBe(0)
  const half = (FADE_FROM_PX + FADE_TO_PX) / 2 / BUBBLE_WIDTH
  expect(bubbleAlpha(half)).toBeCloseTo(0.5, 5)
})

it('weighs an item by how much of the course rests on it', () => {
  let map = createMap({ id: 'dqn', title: 'DQN' })
  map = withChildren(map, map.rootId, [
    { name: 'Q-learning', why: '.' },
    { name: 'Replay', why: '.' },
  ])
  map = withChildren(map, 'q learning', [{ name: 'MDPs', why: '.' }])
  const weights = courseWeights(map)
  // MDPs: Q-learning needs it, and DQN through it.
  expect(weights.get('mdps')).toBe(2)
  expect(weights.get('q learning')).toBe(1)
  expect(weights.get('replay')).toBe(1)
  expect(weights.get(map.rootId)).toBe(0)
})

/**
 * A candidate bubble on a node at a spot.
 *
 * @param id Its item.
 * @param nodeX The node's x.
 * @param extra Its rank fields.
 * @returns The candidate.
 */
function candidate(id: string, nodeX: number, extra: Partial<Candidate> = {}): Candidate {
  return {
    id,
    box: bubbleBox(nodeX, 0, 6),
    live: false,
    shown: false,
    known: false,
    weight: 0,
    ...extra,
  }
}

it('fits what has room, the most important first: live, then showing, then unknown, then weight', () => {
  // Three nodes close together (their bubbles overlap) and one far away.
  const crowd = [
    candidate('leaf', 0, { weight: 1 }),
    candidate('foundation', 10, { weight: 5 }),
    candidate('known', 20, { weight: 9, known: true }),
    candidate('far', 500),
  ]
  expect(placeBubbles(crowd)).toEqual(new Set(['foundation', 'far']))
  // A bubble already showing keeps its place against a weightier one...
  const settled = crowd.map((each) => (each.id === 'leaf' ? { ...each, shown: true } : each))
  expect(placeBubbles(settled)).toEqual(new Set(['leaf', 'far']))
  // ...but what the reader is doing takes the room.
  const hovered = settled.map((each) => (each.id === 'known' ? { ...each, live: true } : each))
  expect(placeBubbles(hovered)).toEqual(new Set(['known', 'far']))
  // Spread apart (zoomed in), they all fit.
  expect(
    placeBubbles(crowd.map((each, index) => ({ ...each, box: bubbleBox(index * 80, 0, 6) }))),
  ).toEqual(new Set(['leaf', 'foundation', 'known', 'far']))
})

it('shows at most a count in view, besides what they are doing (Patrick)', () => {
  // Eight nodes spread out: room for every bubble, but Auto at five shows five.
  const spread = Array.from({ length: 8 }, (_, index) =>
    candidate(`item ${index}`, index * 100, { weight: index }),
  )
  const shown = placeBubbles(spread, null, 5)
  // The weightiest five.
  expect(shown).toEqual(new Set(['item 7', 'item 6', 'item 5', 'item 4', 'item 3']))
  // The default, seven, leaves the lightest out.
  expect(BUBBLE_LIMIT).toBe(7)
  expect(placeBubbles(spread).size).toBe(7)
  // A live one shows on top of the count.
  const hovered = spread.map((each) => (each.id === 'item 0' ? { ...each, live: true } : each))
  expect(placeBubbles(hovered, null, 5).size).toBe(6)
  // Zoomed in on three of them: only those are in view, and all three show.
  const view = { left: -20, top: -100, right: 260, bottom: 100 }
  expect(placeBubbles(spread, view, 5)).toEqual(new Set(['item 0', 'item 1', 'item 2']))
})
