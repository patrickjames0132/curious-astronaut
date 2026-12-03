/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A notebook as Skylab holds it, and its `.ipynb` file (nbformat 4). Pure: no
 * React, no requests.
 *
 * The file's text fields may be a string or a list of lines (Jupyter writes
 * lists); in memory each is one string, and a save writes lists again, so a
 * notebook Skylab saves diffs the way Jupyter's would. Anything Skylab doesn't
 * use (cell metadata, attachments, the notebook's own metadata) is carried
 * through untouched, so opening and saving a notebook from elsewhere never
 * loses what it held.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { NotebookOutput } from '../../api'

/** What kind of cell. Raw cells are kept, shown as plain text. */
export type CellType = 'code' | 'markdown' | 'raw'

/** One cell, in memory. */
export interface NotebookCell {
  id: string
  type: CellType
  source: string
  /** Code cells only. */
  outputs: NotebookOutput[]
  /** The run it last came from (code cells); null if never run. */
  executionCount: number | null
  /** Everything else the file held for the cell, carried through. */
  extra: Record<string, unknown>
}

/** A whole notebook, in memory. */
export interface Notebook {
  cells: NotebookCell[]
  /** The file's top-level fields other than `cells`, carried through. */
  rest: Record<string, unknown>
}

/**
 * A field that may be a string or a list of lines, as one string.
 *
 * @param value The field.
 * @returns Its text ("" for anything else).
 */
export function textOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value))
    return value.map((part) => (typeof part === 'string' ? part : '')).join('')
  return ''
}

/**
 * Split text into lines that keep their newlines, the way Jupyter stores it.
 *
 * @param text The text.
 * @returns Its lines (none for "").
 */
export function linesOf(text: string): string[] {
  return text ? text.split(/(?<=\n)/) : []
}

/**
 * A fresh cell id: nbformat 4.5 wants 1–64 letters, digits, `-` or `_`.
 *
 * @returns The id.
 */
export function newCellId(): string {
  return crypto.randomUUID().replaceAll('-', '').slice(0, 16)
}

/**
 * A new, empty cell.
 *
 * @param type Code or Markdown.
 * @returns The cell.
 */
export function newCell(type: CellType): NotebookCell {
  return { id: newCellId(), type, source: '', outputs: [], executionCount: null, extra: {} }
}

/**
 * Read a notebook from its `.ipynb` text.
 *
 * @param text The file.
 * @returns The notebook.
 * @throws When it isn't JSON, or has no list of cells.
 */
export function parseNotebook(text: string): Notebook {
  const data = JSON.parse(text) as Record<string, unknown>
  if (!data || typeof data !== 'object' || !Array.isArray(data.cells))
    throw new Error('That file isn’t a notebook: it has no list of cells.')
  const { cells, ...rest } = data
  const seen = new Set<string>()
  return {
    rest,
    cells: (cells as Record<string, unknown>[]).map((raw) => {
      const {
        id,
        cell_type: cellType,
        source,
        outputs,
        execution_count: executionCount,
        ...extra
      } = raw
      const type: CellType = cellType === 'markdown' || cellType === 'raw' ? cellType : 'code'
      // An id from the file, unless it's missing or repeated (older notebooks).
      let cellId = typeof id === 'string' && id && !seen.has(id) ? id : newCellId()
      while (seen.has(cellId)) cellId = newCellId()
      seen.add(cellId)
      return {
        id: cellId,
        type,
        source: textOf(source),
        outputs: type === 'code' && Array.isArray(outputs) ? (outputs as NotebookOutput[]) : [],
        executionCount: typeof executionCount === 'number' ? executionCount : null,
        extra,
      }
    }),
  }
}

/**
 * Write a notebook as `.ipynb` text: nbformat 4.5, one-space indents and line
 * lists, as Jupyter writes it.
 *
 * @param notebook The notebook.
 * @returns The file's text.
 */
export function serializeNotebook(notebook: Notebook): string {
  const cells = notebook.cells.map((cell) => {
    const base: Record<string, unknown> = {
      ...cell.extra,
      id: cell.id,
      cell_type: cell.type,
      metadata: cell.extra.metadata ?? {},
      source: linesOf(cell.source),
    }
    if (cell.type === 'code') {
      base.execution_count = cell.executionCount
      base.outputs = cell.outputs.map(outputForFile)
    }
    return base
  })
  const file = {
    ...notebook.rest,
    cells,
    metadata: notebook.rest.metadata ?? {},
    nbformat: 4,
    nbformat_minor: Math.max(5, Number(notebook.rest.nbformat_minor) || 0),
  }
  return `${JSON.stringify(file, null, 1)}\n`
}

/**
 * One output as the file stores it: text fields as line lists.
 *
 * @param output The output.
 * @returns Its file form.
 */
function outputForFile(output: NotebookOutput): NotebookOutput {
  if (output.output_type === 'stream') return { ...output, text: linesOf(textOf(output.text)) }
  if (output.output_type === 'error') return output
  const data: Record<string, unknown> = {}
  for (const [mime, value] of Object.entries(output.data)) {
    // JSON payloads stay structured; text-like ones become line lists.
    data[mime] =
      typeof value === 'string' && !mime.endsWith('json') && !mime.startsWith('image/')
        ? linesOf(value)
        : value
  }
  return { ...output, data, metadata: output.metadata ?? {} }
}

/**
 * Add an output to a cell's outputs, joining a stream onto the one before it
 * when it is the same stream (stdout after stdout), as Jupyter shows it.
 *
 * @param outputs The outputs so far.
 * @param output The new one.
 * @returns The outputs with it added.
 */
export function appendOutput(outputs: NotebookOutput[], output: NotebookOutput): NotebookOutput[] {
  const last = outputs[outputs.length - 1]
  if (
    output.output_type === 'stream' &&
    last?.output_type === 'stream' &&
    last.name === output.name
  ) {
    return [...outputs.slice(0, -1), { ...last, text: textOf(last.text) + textOf(output.text) }]
  }
  return [...outputs, output]
}
