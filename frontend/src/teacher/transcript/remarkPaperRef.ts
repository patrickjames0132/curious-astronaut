/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A remark plugin for the places in a paper an answer names (v9.21.0):
 * "Section 4.2", "§3", "Appendix B", "Eq. (5)", "Figure 3", "Table 1",
 * "Algorithm 1" become `paperref` elements, each carrying where it points
 * (`section:4.2`, `equation:5`, `figure:3`, …). `AnswerMarkdown` makes them
 * links to that place in the paper's Reader when the answer has a paper to
 * point into (Nova in Skylab, about a file in a paper's folder), and shows
 * them as the words they were otherwise. Like `remarkQuote`, it runs on text
 * nodes only: inline code and math are left alone.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { Root, Text } from 'mdast'
import type { Parent } from 'unist'
import { visit } from 'unist-util-visit'

/** A place a paper's prose names, in its usual spellings. */
const PLACE =
  /(?:\b(?:Sections?|Secs?\.)\s+|§\s?)(\d+(?:\.\d+)*)|\bAppendix\s+([A-Z](?:\.\d+)*)\b|\b(?:Equations?|Eqs?\.)\s*\(?(\d+)\)?|\b(Figures?|Figs?\.|Tables?|Algorithms?)\s+(\d+)\b/g

/** The synthetic node: `<paperref target="…">…</paperref>` once in hast. */
interface PaperRefNode {
  type: 'paperref'
  data: { hName: 'paperref'; hProperties: { target: string } }
  children: Text[]
}

/**
 * Where a match points.
 *
 * @param match A `PLACE` match.
 * @returns E.g. `section:4.2`, `section:B`, `equation:5`, `figure:3`.
 */
export function placeOf(match: RegExpMatchArray): string {
  const [, section, appendix, equation, word, number] = match
  if (section) return `section:${section}`
  if (appendix) return `section:${appendix}`
  if (equation) return `equation:${equation}`
  const kind = word.toLowerCase().startsWith('fig')
    ? 'figure'
    : word.toLowerCase().startsWith('table')
      ? 'table'
      : 'algorithm'
  return `${kind}:${number}`
}

/**
 * The remark plugin: rewrite the places text nodes name into `paperref`
 * elements.
 *
 * @returns The mdast transformer remark runs over each tree.
 */
export function remarkPaperRef() {
  return (tree: Root): void => {
    visit(tree, 'text', (node: Text, index, parent: Parent | undefined) => {
      if (!parent || index === undefined) return
      const value = node.value
      const replacements: (Text | PaperRefNode)[] = []
      let cursor = 0
      for (const match of value.matchAll(PLACE)) {
        if (match.index > cursor)
          replacements.push({ type: 'text', value: value.slice(cursor, match.index) })
        replacements.push({
          type: 'paperref',
          data: { hName: 'paperref', hProperties: { target: placeOf(match) } },
          children: [{ type: 'text', value: match[0] }],
        })
        cursor = match.index + match[0].length
      }
      if (!replacements.length) return
      if (cursor < value.length) replacements.push({ type: 'text', value: value.slice(cursor) })
      parent.children.splice(index, 1, ...(replacements as Parent['children']))
      return index + replacements.length
    })
  }
}
