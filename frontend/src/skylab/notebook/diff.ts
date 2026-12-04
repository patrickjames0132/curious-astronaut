/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A line diff, for the preview Nova's "Replace cell" shows before it changes
 * anything (v9.21.0): which lines stay, which go, which arrive. The longest
 * common subsequence of lines, which a cell (tens of lines) never makes slow.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** One line of a diff: kept, removed from the old text, or added by the new. */
export interface DiffLine {
  kind: 'same' | 'removed' | 'added'
  text: string
}

/**
 * The lines that change from one text to another.
 *
 * @param before The cell's source now.
 * @param after The source Nova suggests.
 * @returns Every line of both, in order, marked.
 */
export function lineDiff(before: string, after: string): DiffLine[] {
  const old = before.split('\n')
  const next = after.split('\n')
  // lengths[row][col]: the common lines of old[row..] and next[col..].
  const lengths = Array.from({ length: old.length + 1 }, () =>
    new Array<number>(next.length + 1).fill(0),
  )
  for (let row = old.length - 1; row >= 0; row--)
    for (let col = next.length - 1; col >= 0; col--)
      lengths[row][col] =
        old[row] === next[col]
          ? lengths[row + 1][col + 1] + 1
          : Math.max(lengths[row + 1][col], lengths[row][col + 1])
  const lines: DiffLine[] = []
  let row = 0
  let col = 0
  while (row < old.length && col < next.length) {
    if (old[row] === next[col]) {
      lines.push({ kind: 'same', text: old[row] })
      row++
      col++
    } else if (lengths[row + 1][col] >= lengths[row][col + 1]) {
      lines.push({ kind: 'removed', text: old[row++] })
    } else {
      lines.push({ kind: 'added', text: next[col++] })
    }
  }
  while (row < old.length) lines.push({ kind: 'removed', text: old[row++] })
  while (col < next.length) lines.push({ kind: 'added', text: next[col++] })
  return lines
}
