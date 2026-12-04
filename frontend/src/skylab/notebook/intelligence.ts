/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The notebook's "IDE intelligence" (v9.20.0, Skylab stage 3), as CodeMirror
 * pieces: ruff's problems turned into underlines, the kernel's completions
 * turned into an autocomplete list, and its docs turned into a hover box. All
 * the knowledge is borrowed (ruff for the squiggles; the live kernel's own
 * `complete_request` and `inspect_request` for the rest, as JupyterLab does),
 * so completions know the notebook's real variables.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { Text } from '@codemirror/state'
import type { Diagnostic } from '@codemirror/lint'
import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import type { KernelCompletion, LintDiagnostic } from '../../api'
import { parseAnsi } from './ansi'

/**
 * An offset in a cell's text from ruff's 1-based row and column, kept inside
 * the text (the cell may have changed since it was linted).
 *
 * @param doc The cell's text.
 * @param row The 1-based row.
 * @param column The 1-based column.
 * @returns The offset.
 */
export function offsetOf(doc: Text, row: number, column: number): number {
  if (row > doc.lines) return doc.length
  const line = doc.line(Math.max(1, row))
  return Math.min(line.from + Math.max(0, column - 1), line.to)
}

/**
 * ruff's problems for one cell as CodeMirror underlines. A zero-width problem
 * (the end of the input) is widened to one character, or to the character
 * before it at the very end, so it can be seen.
 *
 * @param doc The cell's text.
 * @param found That cell's problems.
 * @returns The underlines.
 */
export function toDiagnostics(doc: Text, found: LintDiagnostic[]): Diagnostic[] {
  return found.map((item) => {
    let from = offsetOf(doc, item.start.row, item.start.column)
    let to = offsetOf(doc, item.end.row, item.end.column)
    if (to <= from) {
      if (from < doc.length) to = from + 1
      else from = Math.max(0, from - 1)
    }
    return {
      from,
      to: Math.max(to, from),
      severity: item.severity,
      source: 'ruff',
      message: `${item.message} (${item.code})`,
    }
  })
}

/** The kernel's kinds of completion, as CodeMirror's (which pick the icon). */
const KINDS: Record<string, string> = {
  function: 'function',
  class: 'class',
  module: 'namespace',
  instance: 'variable',
  statement: 'variable',
  param: 'variable',
  keyword: 'keyword',
  path: 'text',
  property: 'property',
}

/**
 * The kernel's completions as CodeMirror's result.
 *
 * @param reply What the kernel suggested.
 * @returns The result, or null when it suggested nothing.
 */
export function toCompletions(reply: KernelCompletion): CompletionResult | null {
  if (reply.matches.length === 0) return null
  return {
    from: reply.start,
    to: reply.end,
    options: reply.matches.map((match) => ({
      label: match,
      type: KINDS[reply.types[match] ?? ''] ?? undefined,
    })),
    // The kernel already filtered by what was typed; let CodeMirror narrow
    // the same list as typing goes on, without asking again per keystroke.
    validFor: /^[\w.]*$/,
  }
}

/**
 * Whether autocomplete should ask the kernel here: after a word character or
 * a dot, or whenever it is asked for explicitly (Ctrl+Space).
 *
 * @param context CodeMirror's completion context.
 * @returns True to ask.
 */
export function wantsCompletion(context: CompletionContext): boolean {
  if (context.explicit) return true
  const before = context.state.sliceDoc(Math.max(0, context.pos - 1), context.pos)
  return /[\w.]/.test(before)
}

/**
 * The hover box for the kernel's docs: the signature and docstring, with
 * IPython's colours, scrolling when long.
 *
 * @param text The docs, ANSI codes and all.
 * @returns The box's element.
 */
export function docsElement(text: string): HTMLElement {
  const box = document.createElement('pre')
  box.className = 'nb-docs'
  for (const run of parseAnsi(text)) {
    const span = document.createElement('span')
    span.textContent = run.text
    const classes = [run.colour && `ansi-${run.colour}`, run.bold && 'ansi-bold'].filter(Boolean)
    if (classes.length > 0) span.className = classes.join(' ')
    box.append(span)
  }
  return box
}
