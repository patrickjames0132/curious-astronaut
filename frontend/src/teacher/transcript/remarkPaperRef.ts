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
import { SKIP, visit } from 'unist-util-visit'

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
    visit(tree, (node, index, parent: Parent | undefined) => {
      // A link's words stay its own: `AnswerMarkdown` reads a link to the
      // paper as a place itself (`placeOfLink`), and a link inside a link
      // let the outer one win (Patrick: off to the paper online).
      if (node.type === 'link') return SKIP
      if (!parent || index === undefined || node.type !== 'text') return
      const value = (node as Text).value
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

/**
 * The first place a run of words names, if any.
 *
 * @param words The words.
 * @returns Where it points (`section:4.2`, …), or null.
 */
export function placeInWords(words: string): string | null {
  const match = [...words.matchAll(PLACE)][0]
  return match ? placeOf(match) : null
}

/** A link into a paper on arXiv or ar5iv: its id, and the anchor after #. */
const PAPER_LINK =
  /^https?:\/\/(?:www\.)?(?:arxiv\.org|ar5iv(?:\.labs)?\.arxiv\.org|ar5iv\.org)\/(?:abs|pdf|html)\/([^?#]+?)(?:v\d+)?(?:\.pdf)?\/?(?:[?][^#]*)?(?:#(.*))?$/i

/**
 * Where a link Nova wrote to a paper online points in it (v9.21.0): it
 * linked "[Section 2](https://ar5iv…/1312.5602#S2)" itself, and those
 * anchors are the ids the Reader's arXiv HTML uses. Tried as the anchor
 * first, then as the place its words name ("Eq. (2)").
 *
 * @param href The link.
 * @param words Its words.
 * @returns `{paper, target}` (targets joined by `|`, tried in turn), or
 *   null for a link that isn't to a place in an arXiv paper.
 */
export function placeOfLink(href: string, words: string): { paper: string; target: string } | null {
  const link = PAPER_LINK.exec(href)
  if (!link) return null
  const [, paper, anchor] = link
  const targets = [
    anchor && !anchor.startsWith(':~:') ? `id:${decodeURIComponent(anchor)}` : null,
    placeInWords(words),
  ].filter((target): target is string => !!target)
  return targets.length ? { paper, target: targets.join('|') } : null
}
