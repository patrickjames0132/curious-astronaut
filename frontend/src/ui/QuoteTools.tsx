/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What a quoted paper's line can do, on the Criticisms card and Frontier's
 * open questions alike (v9.106.0, Patrick: the open questions "have none
 * of the buttons"): its Abstract ↗ and PDF ↗ (`PaperLinks`), then two
 * chips in their style, each the mark of the tool it opens (`ui/toolIcons`)
 * and its words (Patrick, at review: icons alone lost the words):
 *
 * - **Show in Citation Graph**, the graph's nodes and edges. Disabled, with
 *   the reason, where the card can't place the paper there (a Frontier
 *   related paper that doesn't cite this one and isn't drawn).
 * - **Open in Reader**, the open book: the paper's Reader, at the quote
 *   when there is one (`reader/openReaderAt`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import PaperLinks, { type LinkedPaper } from './PaperLinks'
import { BookIcon, GraphIcon } from './toolIcons'
import './quoteTools.css'

/**
 * A quoted paper's links and tools.
 *
 * @param props Component props.
 * @param props.paper The paper, for its Abstract and PDF.
 * @param props.show Show it in the Citation Graph: the tooltip, and the
 *   action, or null with why it can't be.
 * @param props.read Open it in the Reader: the tooltip and the action.
 * @param props.tour A `data-tour` anchor for the row, if any.
 * @returns The row.
 */
export default function QuoteTools({
  paper,
  show,
  read,
  tour,
}: {
  paper: LinkedPaper
  show: { title: string; onClick: (() => void) | null }
  read: { title: string; onClick: () => void }
  tour?: string
}) {
  return (
    <p className="quote-tools" data-tour={tour}>
      <PaperLinks paper={paper} small />
      <button
        type="button"
        className="quote-tool paper-link paper-link-small glow-btn"
        onClick={show.onClick ?? undefined}
        disabled={!show.onClick}
        title={show.title}
      >
        <GraphIcon size={14} />
        Show in Citation Graph
      </button>
      <button
        type="button"
        className="quote-tool paper-link paper-link-small glow-btn"
        onClick={read.onClick}
        title={read.title}
      >
        <BookIcon size={14} />
        Open in Reader
      </button>
    </p>
  )
}
