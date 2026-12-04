// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Opening the Reader at a place an answer names — a section found by its number, an
 *   equation by its tag, a figure, table or algorithm by its label (inside lists and floats too);
 *   none for a place the paper hasn't; and the jump left for one paper's Reader, taken once.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, expect, it, vi } from 'vitest'
import type { ReaderSection } from '../../src/api'
import {
  JUMP_PATIENCE_MS,
  requestReaderJump,
  resolvePaperRef,
  takeReaderJump,
} from '../../src/reader/paperRefs'

afterEach(() => {
  vi.useRealTimers()
  takeReaderJump('p1')
})

const SECTIONS: ReaderSection[] = [
  { id: 'S3', level: 1, number: '3', title: [], blocks: [] },
  {
    id: 'S4.SS2',
    level: 2,
    number: '4.2',
    title: [],
    blocks: [
      { kind: 'equation', id: 'E5', latex: 'L', tag: '(5)' },
      {
        kind: 'list',
        ordered: false,
        items: [[{ kind: 'equation', id: 'E6', latex: 'M', tag: '6' }]],
      },
      { kind: 'figure', id: 'F3', tag: 'Figure 3', caption: [], images: [] },
      { kind: 'figure', id: 'T1', tag: 'Table 1:', caption: [], images: [] },
      { kind: 'figure', id: 'A1', tag: 'Algorithm 1', caption: [], images: [] },
    ],
  },
  { id: 'A2', level: 1, number: 'B', title: [], blocks: [] },
]

it('finds each place by its number or label', () => {
  expect(resolvePaperRef(SECTIONS, 'section:4.2')).toBe('S4.SS2')
  expect(resolvePaperRef(SECTIONS, 'section:3')).toBe('S3')
  expect(resolvePaperRef(SECTIONS, 'section:B')).toBe('A2')
  expect(resolvePaperRef(SECTIONS, 'equation:5')).toBe('E5')
  expect(resolvePaperRef(SECTIONS, 'equation:6')).toBe('E6')
  expect(resolvePaperRef(SECTIONS, 'figure:3')).toBe('F3')
  expect(resolvePaperRef(SECTIONS, 'table:1')).toBe('T1')
  expect(resolvePaperRef(SECTIONS, 'algorithm:1')).toBe('A1')
  // An anchor of the paper's arXiv HTML, then the words as a fallback.
  expect(resolvePaperRef(SECTIONS, 'id:E6')).toBe('E6')
  expect(resolvePaperRef(SECTIONS, 'id:S4.SS2')).toBe('S4.SS2')
  expect(resolvePaperRef(SECTIONS, 'id:S9|section:3')).toBe('S3')
  expect(resolvePaperRef(SECTIONS, 'id:S9|section:9')).toBeNull()
  // Not in this paper (or a number the answer got wrong): nowhere.
  expect(resolvePaperRef(SECTIONS, 'section:9')).toBeNull()
  expect(resolvePaperRef(SECTIONS, 'figure:1')).toBeNull()
})

it('leaves a jump for one paper’s Reader, taken once, and not for long', () => {
  requestReaderJump('p1', 'section:3')
  expect(takeReaderJump('p2')).toBeNull()
  expect(takeReaderJump('p1')).toBe('section:3')
  expect(takeReaderJump('p1')).toBeNull()
  vi.useFakeTimers()
  requestReaderJump('p1', 'section:3')
  vi.advanceTimersByTime(JUMP_PATIENCE_MS + 1)
  expect(takeReaderJump('p1')).toBeNull()
})
