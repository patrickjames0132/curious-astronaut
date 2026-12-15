// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Tests for `skylab/highlight`: what a highlight in Skylab says (an editor's
 * own text, lines and all) and where it's from (the file, the cell, its
 * output).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, expect, it } from 'vitest'
import { skylabPassageFrom, skylabSelectionText } from '../../src/skylab/highlight'

afterEach(() => {
  document.body.innerHTML = ''
})

/**
 * A range over an element's text.
 *
 * @param element The element.
 * @returns The range.
 */
function over(element: Element): Range {
  const range = document.createRange()
  range.selectNodeContents(element)
  return range
}

it('names the file, or the cell and its output in a notebook', () => {
  document.body.innerHTML =
    '<p id="note">a note</p>' +
    '<section data-cell-number="3"><p id="source">x = 1</p>' +
    '<div class="nb-outputs"><pre id="output">1</pre></div></section>'
  const path = 'Deep RL/Atari/q.ipynb'
  expect(skylabPassageFrom(over(document.getElementById('note')!), path)).toBe('“q.ipynb”')
  expect(skylabPassageFrom(over(document.getElementById('source')!), path)).toBe(
    'cell 3 of “q.ipynb”',
  )
  expect(skylabPassageFrom(over(document.getElementById('output')!), path)).toBe(
    'the output of cell 3 of “q.ipynb”',
  )
})

it('reads a highlight in an editor as the editor’s text, line breaks kept', () => {
  const view = new EditorView({
    state: EditorState.create({ doc: 'for step in range(3):\n    act(step)\nprint("done")' }),
    parent: document.body,
  })
  view.dispatch({ selection: { anchor: 0, head: 35 } })
  expect(skylabSelectionText(over(view.contentDOM))).toBe('for step in range(3):\n    act(step)')
  view.destroy()
})

it('reads a highlight outside an editor as the page’s text', () => {
  document.body.innerHTML = '<p id="text">plain words</p>'
  expect(skylabSelectionText(over(document.getElementById('text')!))).toBe('plain words')
})
