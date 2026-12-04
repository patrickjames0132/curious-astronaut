/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The notebook's IDE pieces — ruff's rows and columns as offsets, zero-width problems
 *   made visible, the kernel's completions and kinds, and when autocomplete asks at all.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { EditorState, Text } from '@codemirror/state'
import { CompletionContext } from '@codemirror/autocomplete'
import { describe, expect, it } from 'vitest'
import {
  offsetOf,
  toCompletions,
  toDiagnostics,
  wantsCompletion,
} from '../../../src/skylab/notebook/intelligence'

const DOC = Text.of(['import numpy as np', 'print(y)'])

describe('intelligence', () => {
  it('turns 1-based rows and columns into offsets, kept inside the text', () => {
    expect(offsetOf(DOC, 2, 7)).toBe(19 + 6)
    expect(offsetOf(DOC, 2, 99)).toBe(DOC.length)
    expect(offsetOf(DOC, 9, 1)).toBe(DOC.length)
  })

  it('underlines a problem, widening a zero-width one so it shows', () => {
    const [named] = toDiagnostics(DOC, [
      {
        cell: 0,
        start: { row: 2, column: 7 },
        end: { row: 2, column: 8 },
        code: 'F821',
        message: 'Undefined name `y`',
        severity: 'error',
      },
    ])
    expect(DOC.sliceString(named.from, named.to)).toBe('y')
    expect(named).toMatchObject({ severity: 'error', message: 'Undefined name `y` (F821)' })

    const [atEnd] = toDiagnostics(DOC, [
      {
        cell: 0,
        start: { row: 2, column: 9 },
        end: { row: 2, column: 9 },
        code: 'invalid-syntax',
        message: 'unexpected EOF',
        severity: 'error',
      },
    ])
    expect(atEnd.to - atEnd.from).toBe(1)
  })

  it('maps the kernel’s completions and their kinds', () => {
    const result = toCompletions({
      matches: ['np.arange', 'np.array'],
      start: 0,
      end: 5,
      types: { 'np.arange': 'function', 'np.array': 'class' },
    })!
    expect(result.from).toBe(0)
    expect(result.options.map((option) => [option.label, option.type])).toEqual([
      ['np.arange', 'function'],
      ['np.array', 'class'],
    ])
    expect(toCompletions({ matches: [], start: 0, end: 0, types: {} })).toBeNull()
  })

  it('asks after a word character or a dot, or when asked outright', () => {
    const at = (doc: string, explicit = false) =>
      wantsCompletion(new CompletionContext(EditorState.create({ doc }), doc.length, explicit))
    expect(at('np.')).toBe(true)
    expect(at('pri')).toBe(true)
    expect(at('x = ')).toBe(false)
    expect(at('x = ', true)).toBe(true)
  })
})
