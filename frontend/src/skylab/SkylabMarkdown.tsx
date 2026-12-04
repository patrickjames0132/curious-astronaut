/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Skylab's own Markdown, rendered: a notebook's Markdown cells and a note's
 * preview (v9.21.0). Math as everywhere (`prepareMath`, KaTeX), and links
 * as in Nova's answers, since its explanation cells land here once
 * accepted (Patrick: their links left the app, and their sections weren't
 * links):
 *
 * - a place in the paper the file belongs to ("Section 4.2", "Eq. (5)",
 *   `remarkPaperRef`), or a link to one on arXiv, opens that paper's
 *   Reader there, when `PaperRefContext` gives a way (the editors provide
 *   it for a file in a paper's folder);
 * - every other link opens in a new tab, never Curious Astronaut's own.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useContext, useMemo, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import { prepareMath } from '../notation/prepareMath'
import { hastText } from '../teacher/transcript/hastText'
import { PaperRefContext } from '../teacher/transcript/paperRefContext'
import { placeOfLink, remarkPaperRef } from '../teacher/transcript/remarkPaperRef'

const REMARK_PLUGINS = [remarkGfm, remarkMath, remarkPaperRef]
const REHYPE_PLUGINS = [rehypeKatex]

/**
 * Markdown from a Skylab file, links and all.
 *
 * @param props Component props.
 * @param props.children The Markdown.
 * @returns It, rendered.
 */
export default function SkylabMarkdown({ children }: { children: string }) {
  const openPlace = useContext(PaperRefContext)
  const components = useMemo<Components>(
    () => ({
      a: ({ href, children: words, node }) => {
        const place = openPlace && href && node ? placeOfLink(href, hastText(node)) : null
        if (place && openPlace)
          return (
            <a
              href={href}
              className="paper-place"
              title="Open this in the paper's Reader"
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                openPlace(place.target, { href: href!, paper: place.paper })
              }}
            >
              {words}
            </a>
          )
        return (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            onClick={(event) => event.stopPropagation()}
          >
            {words}
          </a>
        )
      },
      paperref: ({ target, children: words }: { target?: string; children?: ReactNode }) =>
        target && openPlace ? (
          <a
            href="#"
            className="paper-place"
            title="Open this in the paper's Reader"
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              openPlace(target)
            }}
          >
            {words}
          </a>
        ) : (
          <>{words}</>
        ),
    }),
    [openPlace],
  )
  return (
    <ReactMarkdown
      remarkPlugins={REMARK_PLUGINS}
      rehypePlugins={REHYPE_PLUGINS}
      components={components}
    >
      {prepareMath(children)}
    </ReactMarkdown>
  )
}
