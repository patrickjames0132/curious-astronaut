/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Render an agent answer as Markdown + LaTeX. The researcher replies in
 * Markdown (headers, bold, lists, tables) with `$…$` math and
 * inline `[n]` citation markers; this turns all three into real output:
 *   • Markdown structure via remark-gfm,
 *   • math via remark-math + rehype-katex (the same KaTeX the rest of the app
 *     uses through `MathText` — beats, the detail panel, and search hits keep
 *     `MathText`; only answers get the fuller Markdown treatment),
 *   • places in the paper ("Section 4.2", `remarkPaperRef`), links into its
 *     Reader when `PaperRefContext` gives a way there (Nova in Skylab, v9.21.0)
 *   • `[n]` markers via `remarkCite`, made clickable when the answer's `graphRefs`
 *     map resolves them to a graph node (glowing that one paper on click) —
 *     and, with no graph to glow, resolved through `paperRefs` into a button
 *     that maps that paper instead,
 *   • `[Sn, p.N]` markers, rendered as the library source's real title and
 *     page from the answer's `sourceRefs` map — a link that opens the
 *     source's stored PDF at that page in its Reader when it has
 *     one (with the turn's passages from that page lit in red, v9.61.0,
 *     through `sourcePassages`), or the web page a URL source was added from,
 *   • ⟦quotes⟧ of the paper being read (the Reader Assistant's, v8.45.0) via
 *     `remarkQuote`, as quotes that light their place in the paper when
 *     clicked (`onQuote`), or plain quotes without it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import type { Element as HastElement } from 'hast'
import ReactMarkdown from 'react-markdown'
import type { Components, ExtraProps } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import { requestSourceOpen } from '../../library/sourceRequest'
import type { FoundPassage, PaperRef, Provider, SourceRef } from '../../api'
import { PROVIDER_LABEL } from '../../api'
import { prepareMath } from '../../notation/prepareMath'
import { hastText } from './hastText'
import { remarkCite } from './remarkCite'
import { placeOfLink, remarkPaperRef } from './remarkPaperRef'
import { PaperRefContext } from './paperRefContext'
import { remarkQuote } from './remarkQuote'
import { rehypeFadeWords } from './rehypeFadeWords'
import { CodeActionsContext } from '../../skylab/notebook/CodeActions'

/**
 * One node, lit — the companion to `GraphGlyph`, marking the chips that
 * spotlight a paper already on the canvas. Deliberately the *same* motif with
 * the meaningful difference carried by the shape: one node glowing rather than
 * three wired together, which is exactly how the two clicks differ.
 *
 * @returns The inline glyph.
 */
function SpotlightGlyph() {
  return (
    <svg className="cite-ref-glyph" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <circle
        cx="6"
        cy="6"
        r="4.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        opacity="0.5"
      />
      <circle cx="6" cy="6" r="1.9" fill="currentColor" />
    </svg>
  )
}

/**
 * Three nodes and two edges — the app's own motif for "this builds a map",
 * marking the citation chips that seed a graph apart from the ones that
 * spotlight a paper already on it. Drawn rather than typed: no glyph in the
 * unicode block reads as a citation graph, and the ones that come close
 * (⁂, ⌗) render inconsistently across fonts. `currentColor` so it inherits
 * the chip's own colour through hover and focus.
 *
 * @returns The inline glyph.
 */
function GraphGlyph() {
  return (
    <svg className="cite-ref-glyph" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <line x1="2.5" y1="9" x2="6" y2="3.5" stroke="currentColor" strokeWidth="1" />
      <line x1="6" y1="3.5" x2="9.5" y2="8" stroke="currentColor" strokeWidth="1" />
      <circle cx="6" cy="3" r="1.6" fill="currentColor" />
      <circle cx="2.5" cy="9.2" r="1.4" fill="currentColor" />
      <circle cx="9.5" cy="8.2" r="1.4" fill="currentColor" />
    </svg>
  )
}

const REMARK_PLUGINS = [remarkGfm, remarkMath, remarkCite, remarkQuote, remarkPaperRef]
const REHYPE_PLUGINS = [rehypeKatex]
const FADING_PLUGINS = [rehypeKatex, rehypeFadeWords]

/** What an answer is drawn from. */
interface AnswerProps {
  text: string
  /** `[n]` → node-id map for this answer (undefined on old saves / none). */
  graphRefs?: Record<string, string>
  /** `[n]` → paper (title + URL), the fallback when there's no graph to
   *  resolve a marker against. */
  paperRefs?: Record<string, PaperRef>
  /** `[Sn]` index → library source, for rendering a marker as its real title
   *  (undefined on old saves, or when the turn cited no library passage). */
  sourceRefs?: Record<string, SourceRef>
  /** `[Sn]` index → the passages the turn's searches found in it (v9.61.0),
   *  so a `[Sn, p.N]` opens the source's Reader with that page's passages lit. */
  sourcePassages?: Record<string, FoundPassage[]>
  /** Highlight a cited paper on the current graph. */
  onRefClick?: (nodeId: string) => void
  /** Open a paper-search reference directly in its graph thread. */
  onPaperSeed?: (nodeId: string, refProvider?: Provider) => void
  /** Current backend, used to explain a citation's source in its tooltip. */
  provider?: Provider
  /** Light a quoted passage in the paper being read (the Reader's, v8.45.0). */
  onQuote?: (quote: string) => void
  /** Fade each word in as it appears (v10.41.1), while the answer is written. */
  fading?: boolean
}

/** What the pieces of one answer resolve against: its `AnswerMarkdown` props. */
type AnswerParts = Pick<
  AnswerProps,
  | 'graphRefs'
  | 'paperRefs'
  | 'sourceRefs'
  | 'sourcePassages'
  | 'onRefClick'
  | 'onPaperSeed'
  | 'provider'
  | 'onQuote'
>

const AnswerContext = createContext<AnswerParts>({})

/**
 * A code block, with the notebook's buttons under it when there are any.
 *
 * @returns The element.
 */
function CodeBlock({ node, children }: ComponentProps<'pre'> & ExtraProps) {
  // Beside a notebook (v9.21.0), Python blocks offer Insert and Replace.
  const codeActions = useContext(CodeActionsContext)

  const code = node?.children.find(
    (child): child is HastElement => child.type === 'element' && child.tagName === 'code',
  )
  const classes = code?.properties?.className
  const language = (Array.isArray(classes) ? classes : [])
    .map(String)
    .find((name) => name.startsWith('language-'))
  // Python for a notebook, Markdown for a note (v9.21.0); the actions
  // decide which fits the file on screen.
  const editable = !language || /^language-(python|py|ipython|python3|markdown|md)$/.test(language)
  return (
    <>
      <pre>{children}</pre>
      {codeActions &&
        code &&
        editable &&
        codeActions(
          hastText(code).replace(/\n$/, ''),
          (code.data as { meta?: string } | undefined)?.meta,
          language?.replace(/^language-/, '') ?? '',
        )}
    </>
  )
}

/**
 * Links always open in a new tab — an answer lives in a docked panel.
 *
 * @returns The element.
 */
function AnswerLink({ href, children, node }: ComponentProps<'a'> & ExtraProps) {
  const openPlace = useContext(PaperRefContext)

  // A link Nova wrote to a place in the paper ("[Section 2](…ar5iv…#S2)")
  // opens it in the Reader when there's one to open (v9.21.0).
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
        {children}
      </a>
    )
  // Everything else leaves the app in a new tab, never this one.
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  )
}

/**
 * The synthetic citation element from remarkCite. Clickable only when its
 * index resolves to a node; otherwise it degrades to the bare `[n]` text.
 *
 * @returns The element.
 */
function CiteRef({ index, children }: { index?: string; children?: ReactNode }) {
  const { graphRefs, paperRefs, onRefClick, onPaperSeed, provider } = useContext(AnswerContext)

  const nodeId = index && graphRefs ? graphRefs[index] : undefined
  // A paper's identity is valid independently of which graph is loaded.
  if (nodeId && onRefClick) {
    return (
      <button
        type="button"
        className="cite-ref cite-ref-spot"
        title="Highlight this paper on the graph"
        onClick={(event) => {
          event.stopPropagation() // don't also trigger the whole-answer re-light
          onRefClick(nodeId)
        }}
      >
        {children}
        <SpotlightGlyph />
      </button>
    )
  }
  // Graphless answers carry a provider-aware paper reference.
  const paper = index && paperRefs ? paperRefs[index] : undefined
  if (!paper) return <>{children}</>
  if (onPaperSeed) {
    // Graph identity includes the provider that supplied the citation.
    const elsewhere =
      paper.provider && provider && paper.provider !== provider ? paper.provider : null
    return (
      <button
        type="button"
        className="cite-ref cite-ref-seed"
        title={
          elsewhere
            ? `Open this paper’s thread using ${PROVIDER_LABEL[elsewhere]} — ${paper.title}`
            : `Open this paper’s thread — ${paper.title}`
        }
        onClick={(event) => {
          event.stopPropagation() // don't also trigger the whole-answer re-light
          onPaperSeed(paper.node_id, paper.provider)
        }}
      >
        {children}
        <GraphGlyph />
      </button>
    )
  }
  // Nowhere to seed (an old save re-read outside a live workspace):
  // degrade to the link-out this used to be. The title carries here
  // because a bare `[n]` with nothing behind it really would be dead.
  if (!paper.url) return <span className="source-ref">({paper.title})</span>
  return (
    <a
      className="cite-ref"
      href={paper.url}
      target="_blank"
      rel="noreferrer"
      title={paper.title}
      onClick={(event) => event.stopPropagation()}
    >
      ({paper.title})
    </a>
  )
}

/**
 * A library citation from remarkCite. The model wrote `[S2, p.460]`; the
 * reader gets the source's real title and page, and a source with a
 * stored PDF opens in its Reader at that page (v9.31.0,
 * Patrick; a new tab of the raw PDF before, which ⌘/Ctrl-click still
 * gives); a URL source opens its web page in a new tab. One with
 * neither (an old upload, or a save from before the flags) stays the
 * quiet attribution it was.
 * Unresolved (a hallucinated index, or an old save with no map)
 * degrades to the raw marker, same as an unresolved `[n]`.
 *
 * @returns The element.
 */
function SourceCite({
  index,
  page,
  children,
}: {
  index?: string
  page?: string
  children?: ReactNode
}) {
  const { sourceRefs, sourcePassages } = useContext(AnswerContext)

  const source = index && sourceRefs ? sourceRefs[index] : undefined
  if (!source) return <>{children}</>
  const label = `(${source.title}${page ? `, p.${page}` : ''})`
  // A stored PDF opens at the page; a web page opens itself.
  const href = source.pdf
    ? `/api/sources/${encodeURIComponent(source.source_id)}/pdf${page ? `#page=${page}` : ''}`
    : source.url
  if (!href) {
    return (
      <span className="source-ref" title={source.title}>
        {label}
      </span>
    )
  }
  return (
    <a
      className="cite-ref source-ref-link"
      href={href}
      target="_blank"
      rel="noreferrer"
      title={page && source.pdf ? `Open ${source.title} at page ${page}` : `Open ${source.title}`}
      onClick={(event) => {
        event.stopPropagation()
        if (!source.pdf || event.metaKey || event.ctrlKey || event.shiftKey) return
        event.preventDefault()
        const pageNumber = page ? Number(page) || undefined : undefined
        // The page's passages the turn's searches found, lit in the
        // source's Reader (v9.61.0); a page none of them sat on just opens.
        const passages = pageNumber
          ? (index ? sourcePassages?.[index] : undefined)
              ?.filter((passage) => passage.page === pageNumber)
              .map((passage) => passage.text)
          : undefined
        requestSourceOpen(source.source_id, pageNumber, passages, undefined, source.title)
      }}
    >
      {label}
    </a>
  )
}

/**
 * The paper's words, quoted (remarkQuote): a click lights them in it.
 *
 * @returns The element.
 */
function PaperQuote({ quote, children }: { quote?: string; children?: ReactNode }) {
  const { onQuote } = useContext(AnswerContext)
  return quote && onQuote ? (
    // A span acting as a button, not a <button>: a button won't flow
    // inline like text, and the words after a quote broke onto a line
    // of their own.
    <span
      role="button"
      tabIndex={0}
      className="paper-quote"
      title="Show these words in the paper"
      onClick={(event) => {
        event.stopPropagation()
        onQuote(quote)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        event.stopPropagation()
        onQuote(quote)
      }}
    >
      “{children}”
    </span>
  ) : (
    <q className="paper-quote-plain">{children}</q>
  )
}

/**
 * A place in the paper the answer names (v9.21.0, `remarkPaperRef`):
 * a link into the paper's Reader when there's a paper to open, else
 * the words it was.
 *
 * @returns The element.
 */
function PaperPlace({ target, children }: { target?: string; children?: ReactNode }) {
  const openPlace = useContext(PaperRefContext)
  return target && openPlace ? (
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
      {children}
    </a>
  ) : (
    <>{children}</>
  )
}

/** When each word of the answer first appeared, by its number in the text. */
const FadeContext = createContext<number[]>([])

/**
 * A word fading in (`rehypeFadeWords`), from where its fade had got to if it
 * was on screen before: Markdown redraws words as what follows them arrives
 * ("Eq." then "Eq. 1", a link), and starting over made them flicker.
 *
 * @returns The element.
 */
function FadeWord({ order, children }: { order?: string; children?: ReactNode }) {
  const appeared = useContext(FadeContext)
  // Settled as it mounts: changing it later would jump a fade under way.
  const [age] = useState(() => {
    const now = performance.now()
    const index = Number(order)
    appeared[index] ??= now
    return now - appeared[index]
  })
  return (
    <span className="word-in" style={age > 0 ? { animationDelay: `-${age}ms` } : undefined}>
      {children}
    </span>
  )
}

/**
 * How Markdown's elements are drawn. **Fixed for good, never rebuilt from
 * props** (v10.41.1): React takes a new function for a new component and
 * remounts every element it draws, which made quotes and citations flash as
 * their words faded in again. They read what changes from `AnswerContext`.
 */
const COMPONENTS = {
  pre: CodeBlock,
  a: AnswerLink,
  citeref: CiteRef,
  sourceref: SourceCite,
  paperquote: PaperQuote,
  paperref: PaperPlace,
  fadeword: FadeWord,
} as Components

/**
 * Render an answer's Markdown + math + clickable `[n]` citations.
 *
 * @returns The rendered answer body.
 */
export default function AnswerMarkdown({
  text,
  graphRefs,
  sourceRefs,
  sourcePassages,
  paperRefs,
  onRefClick,
  onPaperSeed,
  provider,
  onQuote,
  fading,
}: AnswerProps) {
  const parts = useMemo(
    () => ({
      graphRefs,
      paperRefs,
      sourceRefs,
      sourcePassages,
      onRefClick,
      onPaperSeed,
      provider,
      onQuote,
    }),
    [graphRefs, paperRefs, sourceRefs, sourcePassages, onRefClick, onPaperSeed, provider, onQuote],
  )

  const [appeared] = useState<number[]>([])
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Words can merge (a formula's, once it closes): forget the numbers past
    // the last, so the next words to take them fade in as new.
    const count = box.current?.querySelectorAll('.word-in').length ?? 0
    if (appeared.length > count) appeared.length = count
  }, [text, fading, appeared])

  // Dollars sorted out before remark-math ever sees them — money in prose is
  // not a formula (see `notation/prepareMath`). Memoised because an answer
  // re-renders on every streamed token, and this walks the whole text.
  const markdown = useMemo(() => prepareMath(text), [text])

  return (
    <AnswerContext.Provider value={parts}>
      <FadeContext.Provider value={appeared}>
        <div className="md" ref={box}>
          <ReactMarkdown
            remarkPlugins={REMARK_PLUGINS}
            rehypePlugins={fading ? FADING_PLUGINS : REHYPE_PLUGINS}
            components={COMPONENTS}
          >
            {markdown}
          </ReactMarkdown>
        </div>
      </FadeContext.Provider>
    </AnswerContext.Provider>
  )
}
