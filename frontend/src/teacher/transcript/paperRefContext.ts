/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What a place an answer names (`remarkPaperRef`: "Section 4.2", "Eq. (5)")
 * opens, when its answer has a paper to point into (v9.21.0): Teacher
 * provides it around Nova's answers in Skylab, about a file in a paper's
 * folder, and `AnswerMarkdown` makes those places links. Elsewhere there is
 * none, and they read as the words they are.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createContext } from 'react'

/** Opens the paper at a place (`section:4.2`, …), given too the link Nova
 *  wrote for it, if it wrote one (opened in a new tab when it's to another
 *  paper); null: no paper to open. */
export type PaperRefOpener =
  | ((target: string, link?: { href: string; paper: string }) => void)
  | null

/** The opener for the answers inside it. */
export const PaperRefContext = createContext<PaperRefOpener>(null)
