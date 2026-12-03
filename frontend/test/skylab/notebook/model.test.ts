/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The notebook model — reading and writing .ipynb without losing what a notebook from
 *   elsewhere held, ids, line lists, joined streams; and ANSI tracebacks into styled runs.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { describe, expect, it } from 'vitest'
import { parseAnsi } from '../../../src/skylab/notebook/ansi'
import {
  appendOutput,
  linesOf,
  newCell,
  parseNotebook,
  serializeNotebook,
  textOf,
} from '../../../src/skylab/notebook/model'

/** A notebook as Jupyter writes it: line lists, metadata Skylab doesn't use. */
const JUPYTER = JSON.stringify({
  cells: [
    {
      cell_type: 'markdown',
      id: 'intro',
      metadata: { tags: ['keep'] },
      source: ['# Atari\n', 'Q-learning, $Q(s,a)$.'],
    },
    {
      cell_type: 'code',
      id: 'run',
      metadata: {},
      execution_count: 3,
      source: ['import numpy as np\n', 'np.arange(3)'],
      outputs: [
        {
          output_type: 'execute_result',
          execution_count: 3,
          metadata: {},
          data: { 'text/plain': ['array([0, 1, 2])'] },
        },
      ],
    },
  ],
  metadata: {
    kernelspec: { name: 'python3', display_name: 'Python 3', language: 'python' },
    custom: 1,
  },
  nbformat: 4,
  nbformat_minor: 5,
})

describe('notebook model', () => {
  it('reads a Jupyter notebook into cells with one string each', () => {
    const notebook = parseNotebook(JUPYTER)
    expect(notebook.cells.map((cell) => [cell.id, cell.type])).toEqual([
      ['intro', 'markdown'],
      ['run', 'code'],
    ])
    expect(notebook.cells[0].source).toBe('# Atari\nQ-learning, $Q(s,a)$.')
    expect(notebook.cells[1].executionCount).toBe(3)
    expect(notebook.cells[1].outputs).toHaveLength(1)
  })

  it('writes it back as Jupyter would, keeping what it doesn’t use', () => {
    const written = JSON.parse(serializeNotebook(parseNotebook(JUPYTER)))
    const original = JSON.parse(JUPYTER)
    expect(written.cells[0].source).toEqual(original.cells[0].source)
    expect(written.cells[0].metadata).toEqual({ tags: ['keep'] })
    expect(written.cells[1].outputs[0].data['text/plain']).toEqual(['array([0, 1, 2])'])
    expect(written.metadata.custom).toBe(1)
    expect(written.nbformat).toBe(4)
    expect(written.cells[0]).not.toHaveProperty('outputs')
  })

  it('gives cells without ids (older notebooks), or with repeated ones, ids of their own', () => {
    const notebook = parseNotebook(
      JSON.stringify({
        cells: [
          { cell_type: 'code', source: '1' },
          { cell_type: 'code', id: 'same', source: '2' },
          { cell_type: 'code', id: 'same', source: '3' },
        ],
      }),
    )
    const ids = notebook.cells.map((cell) => cell.id)
    expect(new Set(ids).size).toBe(3)
    expect(ids[1]).toBe('same')
    expect(ids.every((cellId) => /^[A-Za-z0-9_-]{1,64}$/.test(cellId))).toBe(true)
  })

  it('refuses something that isn’t a notebook', () => {
    expect(() => parseNotebook('{"metadata": {}}')).toThrow(/no list of cells/)
    expect(() => parseNotebook('nope')).toThrow()
  })

  it('splits and joins text the way the file stores it', () => {
    expect(linesOf('a\nb\n')).toEqual(['a\n', 'b\n'])
    expect(linesOf('a\nb')).toEqual(['a\n', 'b'])
    expect(linesOf('')).toEqual([])
    expect(textOf(['a\n', 'b'])).toBe('a\nb')
    expect(textOf(undefined)).toBe('')
  })

  it('joins a stream onto the same stream before it, and nothing else', () => {
    const one = appendOutput([], { output_type: 'stream', name: 'stdout', text: 'a\n' })
    const two = appendOutput(one, { output_type: 'stream', name: 'stdout', text: 'b\n' })
    expect(two).toEqual([{ output_type: 'stream', name: 'stdout', text: 'a\nb\n' }])
    const three = appendOutput(two, { output_type: 'stream', name: 'stderr', text: 'oops' })
    expect(three).toHaveLength(2)
  })

  it('makes empty cells', () => {
    expect(newCell('markdown')).toMatchObject({
      type: 'markdown',
      source: '',
      outputs: [],
      executionCount: null,
    })
  })
})

describe('ansi', () => {
  it('turns a traceback’s colours into runs and drops other escapes', () => {
    const runs = parseAnsi('\u001b[0;31mZeroDivisionError\u001b[0m: division by zero\u001b[2K')
    expect(runs).toEqual([
      { text: 'ZeroDivisionError', colour: 'red' },
      { text: ': division by zero' },
    ])
  })

  it('knows bright colours and bold', () => {
    expect(parseAnsi('\u001b[1;92mok\u001b[22;39m done')).toEqual([
      { text: 'ok', colour: 'bright-green', bold: true },
      { text: ' done' },
    ])
  })
})
