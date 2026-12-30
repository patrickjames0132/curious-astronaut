/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Wrap an answer's words so each fades in as it appears (v10.41.1). The fade
 * is a CSS animation, which plays when a word mounts, and a word can mount
 * twice: "Eq." is a plain word until "1" comes out and makes it a link. So
 * each is numbered, and `FadeWord` (AnswerMarkdown) starts a word it has
 * already shown where its fade had got to.
 *
 * A formula, a citation chip and inline code fade whole. Code blocks don't
 * fade: their text is read back out for Skylab's Insert and Replace.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { Element as HastElement, ElementContent, Root, RootContent } from 'hast'

/** Elements that fade as one: `remarkCite`'s chips, inline code, a picture. */
const WHOLE = new Set(['citeref', 'sourceref', 'code', 'img'])

/** Wraps content in the element that fades in. */
type Fade = (child: ElementContent) => HastElement

/**
 * Whether an element is a formula KaTeX drew.
 *
 * @param node The element.
 * @returns True for KaTeX's own spans.
 */
function isFormula(node: HastElement): boolean {
  const names = node.properties?.className
  return Array.isArray(names) && names.some((name) => String(name).startsWith('katex'))
}

/**
 * Wrap the words under a node.
 *
 * @param children The node's children.
 * @param faded Wraps one word.
 * @returns The children, each word in a span of its own.
 */
function wrap<Child extends RootContent | ElementContent>(children: Child[], faded: Fade): Child[] {
  return children.flatMap((child): Child[] => {
    if (child.type === 'text')
      return child.value
        .split(/(\s+)/)
        .filter(Boolean)
        .map((value) => {
          const text = { type: 'text' as const, value }
          return (/^\s/.test(value) ? text : faded(text)) as Child
        })
    if (child.type !== 'element' || child.tagName === 'pre') return [child]
    if (WHOLE.has(child.tagName) || isFormula(child)) return [faded(child) as Child]
    child.children = wrap(child.children, faded)
    return [child]
  })
}

/**
 * The rehype plugin. Runs after `rehypeKatex`, which draws the formulas.
 *
 * @returns The transformer.
 */
export function rehypeFadeWords() {
  return (tree: Root): void => {
    let count = 0
    tree.children = wrap(tree.children, (child) => ({
      type: 'element',
      tagName: 'fadeword',
      properties: { order: String(count++) },
      children: [child],
    }))
  }
}
