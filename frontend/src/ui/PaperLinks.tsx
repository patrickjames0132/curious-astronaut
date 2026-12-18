/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A paper's Abstract ↗ and PDF ↗ links, shared by the Citation Graph's
 * detail panel and a paper's card home (v9.24.0, Patrick: "similar to
 * citation graph"), so the two can't drift on which link a paper gets.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import './paperLinks.css'

/** The fields the links are built from: what a graph node and a hydrated
 *  paper both carry. */
export interface LinkedPaper {
  url?: string | null
  arxiv_id?: string | null
  oa_pdf?: string | null
}

/**
 * Where a paper's PDF is: arXiv's, when the paper is on arXiv, else the free
 * copy a provider found (`oa_pdf`), else nowhere.
 *
 * @param paper The paper.
 * @returns The PDF's address, or null.
 */
export function pdfUrl(paper: LinkedPaper): string | null {
  if (paper.url && paper.arxiv_id) return paper.url.replace('/abs/', '/pdf/')
  return paper.oa_pdf || null
}

/**
 * Render the links, as siblings, for the caller's own row to lay out.
 * `url` is always the paper's landing page: arXiv's abstract page, else
 * the provider's own (a Semantic Scholar page, a DOI, an OpenAlex work).
 *
 * @param props Component props.
 * @param props.paper The paper to link.
 * @returns The links; nothing when the paper has neither.
 */
export default function PaperLinks({ paper }: { paper: LinkedPaper }) {
  const pdf = pdfUrl(paper)
  return (
    <>
      {paper.url && (
        <a className="paper-link glow-btn" href={paper.url} target="_blank" rel="noreferrer">
          Abstract ↗
        </a>
      )}
      {pdf && (
        <a className="paper-link glow-btn" href={pdf} target="_blank" rel="noreferrer">
          PDF ↗
        </a>
      )}
    </>
  )
}
