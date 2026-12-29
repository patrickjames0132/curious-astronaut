// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Writing lessons as items arrive — which fresh items go next, in teaching order, as many at once as the reader set (1–12, 2 by default), never a failed one twice, sections included — and the switch, off by default and kept in this browser.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, expect, it } from 'vitest'
import {
  AT_ONCE_MAX,
  AUTO_AT_ONCE,
  clampAtOnce,
  nextToWrite,
  sectionsToWrite,
  setAutoTutor,
  setAutoTutorAtOnce,
} from '../../src/knowledge/autoTutor'
import type { KnowledgeMap, KnowledgeNode } from '../../src/knowledge/model'

afterEach(() => {
  setAutoTutor(false)
  setAutoTutorAtOnce(AUTO_AT_ONCE)
  localStorage.clear()
})

/**
 * A course: the paper needs attention and softmax, attention needs dot
 * products. Teaching order is dot products, attention, softmax, the paper.
 *
 * @param nodes Per id, fields to set on that item.
 * @param known Ids checked off as known.
 * @returns The course.
 */
function course(nodes: Record<string, Partial<KnowledgeNode>> = {}, known: string[] = []) {
  const item = (id: string, kind: KnowledgeNode['kind']): KnowledgeNode => ({
    id,
    title: id,
    kind,
    ...nodes[id],
  })
  return {
    version: 3,
    rootId: 'paper',
    nodes: {
      paper: item('paper', 'paper'),
      attention: item('attention', 'concept'),
      softmax: item('softmax', 'concept'),
      dot: item('dot', 'concept'),
    },
    edges: [
      { from: 'paper', to: 'attention', why: '' },
      { from: 'paper', to: 'softmax', why: '' },
      { from: 'attention', to: 'dot', why: '' },
    ],
    known,
    openId: null,
  } as KnowledgeMap
}

const idle = () => false

it('starts the fresh items in teaching order, as many as fit', () => {
  expect(AUTO_AT_ONCE).toBe(2)
  expect(nextToWrite(course(), idle, new Set())).toEqual(['dot', 'attention'])
})

it('fills only the room left by lessons already being written', () => {
  const writing = (id: string) => id === 'dot'
  expect(nextToWrite(course(), writing, new Set())).toEqual(['attention'])
  const both = (id: string) => id === 'dot' || id === 'attention'
  expect(nextToWrite(course(), both, new Set())).toEqual([])
})

it('skips what has a lesson or is known, not what was opened and only offered', () => {
  const map = course({ dot: { lesson: 'Done.' }, attention: { visited: true } }, ['softmax'])
  expect(nextToWrite(map, idle, new Set())).toEqual(['attention', 'paper'])
})

it('writes sections too, and counts those still to go (v10.38.0)', () => {
  const map = course({
    attention: { kind: 'section' },
    softmax: { kind: 'section', lesson: 'Done.' },
  })
  expect(nextToWrite(map, idle, new Set())).toEqual(['dot', 'attention'])
  expect(sectionsToWrite(map)).toBe(1)
  expect(sectionsToWrite({ ...map, known: ['attention'] })).toBe(0)
})

it('never asks twice for a lesson it already started', () => {
  expect(nextToWrite(course(), idle, new Set(['dot']))).toEqual(['attention', 'softmax'])
})

it('remembers the switch in this browser', () => {
  setAutoTutor(true)
  expect(localStorage.getItem('ca.knowledgeAutoTutor')).toBe('1')
})

it('writes as many at once as the reader set', () => {
  expect(nextToWrite(course(), idle, new Set(), 1)).toEqual(['dot'])
  expect(nextToWrite(course(), idle, new Set(), 3)).toEqual(['dot', 'attention', 'softmax'])
})

it('holds the count whole, from 1 to 12, and keeps it in this browser', () => {
  expect(AT_ONCE_MAX).toBe(12)
  expect([0, -3, 2.6, 40].map(clampAtOnce)).toEqual([1, 1, 3, 12])
  setAutoTutorAtOnce(5)
  expect(localStorage.getItem('ca.knowledgeAutoTutorAtOnce')).toBe('5')
})
