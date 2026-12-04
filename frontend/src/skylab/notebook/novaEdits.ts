/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Reading Nova's answer for the changes it proposes (v9.21.0). Nova labels
 * each block's fence with where it goes (the Skylab framing in the
 * researcher asks for it):
 *
 * - in a notebook, ```` ```python cell=3 ```` replaces cell 3,
 *   ```` ```python new after=7 ```` is a new code cell after cell 7, and
 *   ```` ```python new ```` one at the end (Patrick: added under the cell
 *   in focus, the rendering of a trained agent landed near the top);
 *   ```` ```markdown new ```` and ```` ```markdown cell=2 ```` do the same
 *   for its explanations;
 * - in a note, ```` ```markdown append ```` adds to its end and
 *   ```` ```markdown note ```` replaces it whole.
 *
 * Pure: what becomes of a change, proposed, accepted or rejected, is
 * `proposals`.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** A notebook cell's kind, as a block can make one. */
export type ProposedCellType = 'code' | 'markdown'

/** Where a notebook block goes: over a numbered cell, or in as a new one. */
export type FenceTarget =
  | { kind: 'replace'; number: number }
  /** A new cell after a numbered one, or (no `after`) at the end. */
  | { kind: 'insert'; after?: number }

/** One block of an answer, as a change to a notebook. */
export interface CellEdit {
  /** Where it goes; null when the fence doesn't say. */
  target: FenceTarget | null
  /** The cell's whole source. */
  code: string
  /** A code cell or a Markdown one. */
  cellType: ProposedCellType
}

/** Where a Markdown block goes in a note. */
export type NoteTarget = 'append' | 'replace'

/** One Markdown block of an answer, as a change to a note. */
export interface NoteEdit {
  target: NoteTarget | null
  text: string
}

/** The languages a block is Python in. */
export const PYTHON = /^(python3?|py|ipython)$/i
/** The languages a block is Markdown in. */
export const MARKDOWN = /^(markdown|md)$/i

/**
 * Where a notebook fence's label sends its block.
 *
 * @param meta The fence's words after the language (`cell=3`, `new`,
 *   `new after=7`).
 * @returns The target, or null when the label names none.
 */
export function fenceTarget(meta: string | undefined): FenceTarget | null {
  if (!meta) return null
  const cell = /\bcell\s*=\s*(\d+)\b/i.exec(meta)
  if (cell) return { kind: 'replace', number: Number(cell[1]) }
  if (!/\bnew\b/i.test(meta)) return null
  const after = /\bafter\s*=\s*(\d+)\b/i.exec(meta)
  return after ? { kind: 'insert', after: Number(after[1]) } : { kind: 'insert' }
}

/**
 * Where a note fence's label sends its text: `append` adds it to the end of
 * the note, `note` replaces the whole note.
 *
 * @param meta The fence's words after the language.
 * @returns The target, or null when the label names none.
 */
export function noteTarget(meta: string | undefined): NoteTarget | null {
  if (!meta) return null
  if (/\b(append|add)\b/i.test(meta)) return 'append'
  return /\b(note|replace|whole)\b/i.test(meta) ? 'replace' : null
}

/** A fence's opening line: its backticks, language and label. */
const OPENING = /^(`{3,})[ \t]*([\w+-]*)[ \t]*(.*)$/

/** One fenced block of an answer. */
export interface FencedBlock {
  language: string
  meta: string
  code: string
}

/**
 * The fenced blocks of an answer, in order. Read line by line, as Markdown
 * does, so one block's closing fence is never taken for the next one's
 * opening, and a longer fence (four backticks) holds a shorter one inside
 * it. Only closed fences count, so an answer cut off mid-block never
 * proposes half a cell.
 *
 * @param markdown The answer's text.
 * @returns Its blocks.
 */
export function fencedBlocks(markdown: string): FencedBlock[] {
  const blocks: FencedBlock[] = []
  let open: { ticks: string; language: string; meta: string; lines: string[] } | null = null
  for (const line of markdown.split('\n')) {
    const bare = line.trim()
    if (open) {
      if (/^`+$/.test(bare) && bare.length >= open.ticks.length) {
        blocks.push({ language: open.language, meta: open.meta, code: open.lines.join('\n') })
        open = null
      } else open.lines.push(line)
      continue
    }
    const opening = OPENING.exec(bare)
    if (opening) open = { ticks: opening[1], language: opening[2], meta: opening[3], lines: [] }
  }
  return blocks
}

/**
 * The cell kind a block makes in a notebook, if it makes one: Python is
 * code, Markdown an explanation, and an unlabelled block is code only when
 * its fence names a place.
 *
 * @param language The fence's language, '' for none.
 * @param meta The fence's label.
 * @returns The kind, or null for a block that isn't a cell (a shell command).
 */
export function cellTypeOf(language: string, meta: string | undefined): ProposedCellType | null {
  if (PYTHON.test(language)) return 'code'
  if (MARKDOWN.test(language)) return 'markdown'
  return !language && fenceTarget(meta) ? 'code' : null
}

/**
 * The blocks of an answer that are cells, as changes to a notebook.
 *
 * @param markdown The answer's text.
 * @returns Its cell blocks.
 */
export function cellEdits(markdown: string): CellEdit[] {
  return fencedBlocks(markdown).flatMap(({ language, meta, code }) => {
    const cellType = cellTypeOf(language, meta)
    return cellType ? [{ target: fenceTarget(meta), code, cellType }] : []
  })
}

/**
 * The Markdown blocks of an answer, as changes to a note.
 *
 * @param markdown The answer's text.
 * @returns Its Markdown blocks.
 */
export function noteEdits(markdown: string): NoteEdit[] {
  return fencedBlocks(markdown).flatMap(({ language, meta, code }) => {
    const target = noteTarget(meta)
    return MARKDOWN.test(language) || (!language && target) ? [{ target, text: code }] : []
  })
}

/**
 * The note with a block added to its end, a blank line between.
 *
 * @param note The note's text now.
 * @param text The block.
 * @returns The note after.
 */
export function appended(note: string, text: string): string {
  const body = note.replace(/\s+$/, '')
  return body ? `${body}\n\n${text}\n` : `${text}\n`
}
