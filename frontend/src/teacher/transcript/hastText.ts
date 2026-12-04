/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The plain text inside a hast node: a code block's code, a link's words.
 * Shared by `AnswerMarkdown` and Skylab's own Markdown (`skylab/SkylabMarkdown`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { ElementContent, Element as HastElement } from 'hast'

/**
 * The text inside a node, all of it, in order.
 *
 * @param node A hast element or text.
 * @returns Its text.
 */
export function hastText(node: HastElement | ElementContent): string {
  if (node.type === 'text') return node.value
  return 'children' in node ? node.children.map(hastText).join('') : ''
}
