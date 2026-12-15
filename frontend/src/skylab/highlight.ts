/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Skylab's highlight menu (v9.55.0): what a highlight in the open note or
 * notebook says, and where it's from, for the shared `selection/` pill's
 * Explain · Simplify · Chat.
 *
 * **Text in an editor is read from CodeMirror, not the page.** A CodeMirror
 * line is a `<div>`, so the browser's reading of a range across lines runs
 * them together (`range.toString()` has no line breaks), and only the lines
 * on screen are in the page at all. The editor's own selection is the text
 * as written. Everywhere else (the note's preview, a rendered Markdown cell,
 * an output) it is the shared reading, formulas as LaTeX.
 *
 * **Where it's from names the cell**: "cell 3 of “Q-learning.ipynb”", or
 * "the output of cell 3 of …", so the question reads on its own in the chat
 * later, as the Reader's name their section.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { EditorView } from '@codemirror/view'
import { selectionText } from '../selection/formulas'

/**
 * The element a range's end sits in (a text node's parent).
 *
 * @param node The range's start or end container.
 * @returns The element, or null.
 */
function elementOf(node: Node): Element | null {
  return node instanceof Element ? node : node.parentElement
}

/**
 * What a highlight in Skylab says: the editor's own text when it lies in
 * one CodeMirror editor, else the shared reading (formulas as LaTeX).
 *
 * @param range The selection's range.
 * @returns The text.
 */
export function skylabSelectionText(range: Range): string {
  const editor = elementOf(range.startContainer)?.closest<HTMLElement>('.cm-editor')
  if (editor && editor.contains(range.endContainer)) {
    const view = EditorView.findFromDOM(editor)
    const { from, to } = view?.state.selection.main ?? { from: 0, to: 0 }
    if (view && to > from) return view.state.sliceDoc(from, to)
  }
  return selectionText(range)
}

/**
 * Where a highlight in the open file is from, as a phrase for the question:
 * the file, and in a notebook the cell (or its output) it starts in.
 *
 * @param range The selection's range.
 * @param path The open file's path in the workspace.
 * @returns The phrase ("cell 3 of “Q-learning.ipynb”").
 */
export function skylabPassageFrom(range: Range, path: string): string {
  const file = `“${path.split('/').pop() ?? path}”`
  const start = elementOf(range.startContainer)
  const number = start?.closest<HTMLElement>('[data-cell-number]')?.dataset.cellNumber
  if (!number) return file
  const output = start?.closest('.nb-outputs')
  return `${output ? 'the output of ' : ''}cell ${number} of ${file}`
}
