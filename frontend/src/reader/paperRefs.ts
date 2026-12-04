/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Opening the Reader at a place an answer names (v9.21.0): "Section 4.2" in
 * Nova's answer beside a Skylab file is a link to that section of the
 * paper the file belongs to. Whoever opens the Reader leaves the place here
 * (`requestReaderJump`), keyed by the paper, since the thread may not exist
 * yet; the Reader takes it once its text is in (or at once, if it already
 * was) and finds the place in the document (`resolvePaperRef`): a section by
 * its number, an equation by its tag, a figure, table or algorithm by its
 * label.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { ReaderBlock, ReaderSection } from '../api'

/** The event the Reader listens for when a jump is left for it. */
export const READER_JUMP_EVENT = 'curious-astronaut:reader-jump'

/** How long a jump waits for its Reader, in ms: a paper's text can be slow. */
export const JUMP_PATIENCE_MS = 60_000

let waiting: { paper: string; target: string; at: number } | null = null

/**
 * Leave a place for a paper's Reader to open at.
 *
 * @param paper The paper's id (a thread's `paper.id`).
 * @param target Where: `section:4.2`, `equation:5`, `figure:3`, …
 */
export function requestReaderJump(paper: string, target: string): void {
  waiting = { paper, target, at: Date.now() }
  window.dispatchEvent(new Event(READER_JUMP_EVENT))
}

/**
 * Take the place left for a paper's Reader, if one is waiting.
 *
 * @param paper The Reader's paper id.
 * @returns The place, or null.
 */
export function takeReaderJump(paper: string | undefined): string | null {
  if (!waiting || !paper || waiting.paper !== paper) return null
  const { target, at } = waiting
  waiting = null
  return Date.now() - at <= JUMP_PATIENCE_MS ? target : null
}

/**
 * Every block of a section, lists' and floats' insides included.
 *
 * @param blocks A section's blocks.
 * @yields Each block.
 */
function* everyBlock(blocks: ReaderBlock[]): Generator<ReaderBlock> {
  for (const block of blocks) {
    yield block
    if (block.kind === 'list') for (const item of block.items) yield* everyBlock(item)
    if (block.kind === 'figure' && block.blocks) yield* everyBlock(block.blocks)
  }
}

/**
 * The element id of the place a target names, in a paper's document.
 *
 * @param sections The document's sections.
 * @param target `section:4.2`, `equation:5`, `figure:3`, `table:1`,
 *   `algorithm:1`, `id:S2.E1` (an anchor of the paper's arXiv HTML), or
 *   several joined by `|`, tried in turn.
 * @returns The section's or block's id, or null when the paper has no such
 *   place (or the answer got its number wrong).
 */
export function resolvePaperRef(sections: ReaderSection[], target: string): string | null {
  // Several, tried in turn: a link's anchor, then the place its words name.
  if (target.includes('|')) {
    for (const each of target.split('|')) {
      const found = resolvePaperRef(sections, each)
      if (found) return found
    }
    return null
  }
  if (target.startsWith('id:')) {
    const id = target.slice(3)
    for (const section of sections) {
      if (section.id === id) return id
      for (const block of everyBlock(section.blocks))
        if ('id' in block && block.id === id) return id
    }
    return null
  }
  const [kind, wanted] = target.split(':')
  if (!wanted) return null
  if (kind === 'section') {
    const number = wanted.replace(/\.$/, '').toLowerCase()
    return (
      sections.find((section) => section.number.replace(/\.$/, '').toLowerCase() === number)?.id ??
      null
    )
  }
  for (const section of sections)
    for (const block of everyBlock(section.blocks)) {
      if (kind === 'equation' && block.kind === 'equation') {
        if (block.tag?.replace(/\D/g, '') === wanted) return block.id
      } else if (block.kind === 'figure') {
        const label = /^(figure|fig\.?|table|algorithm)\s*(\d+)/i.exec(block.tag.trim())
        if (!label || label[2] !== wanted) continue
        const word = label[1].toLowerCase().startsWith('fig') ? 'figure' : label[1].toLowerCase()
        if (word === kind) return block.id
      }
    }
  return null
}
