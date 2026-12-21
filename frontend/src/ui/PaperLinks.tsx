/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A paper's Abstract ↗ and PDF ↗ links, shared by the Citation Graph's
 * detail panel, a paper's card home (v9.24.0, Patrick: "similar to
 * citation graph") and the Frontier table's rows (v9.79.0, where they took
 * their icons), so none can drift on which link a paper gets.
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
 * The Abstract link's icon: a page of text.
 *
 * @returns The icon.
 */
export function AbstractIcon() {
  return (
    <svg
      className="paper-link-icon"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="3"
        y="1.75"
        width="10"
        height="12.5"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M5.75 5.5h4.5M5.75 8h4.5M5.75 10.5h2.75"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  )
}

/**
 * The PDF link's icon: a page with its corner folded.
 *
 * @returns The icon.
 */
export function PdfIcon() {
  return (
    <svg
      className="paper-link-icon"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M9.5 1.75H4.5A1.5 1.5 0 0 0 3 3.25v9.5a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5V5.25L9.5 1.75Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M9.5 1.75v3.5H13" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Render the links, as siblings, for the caller's own row to lay out, each
 * an icon and a label (v9.79.0). `url` is always the paper's landing page:
 * arXiv's abstract page, else the provider's own (a Semantic Scholar page, a
 * DOI, an OpenAlex work). The small size is the Frontier table's, whose
 * narrow cells hide the labels (`.paper-link-label`) and keep the icons.
 *
 * @param props Component props.
 * @param props.paper The paper to link.
 * @param props.small The compact size, for a table row.
 * @returns The links; nothing when the paper has neither.
 */
export default function PaperLinks({
  paper,
  small = false,
}: {
  paper: LinkedPaper
  small?: boolean
}) {
  const pdf = pdfUrl(paper)
  const className = `paper-link glow-btn${small ? ' paper-link-small' : ''}`
  return (
    <>
      {paper.url && (
        <a
          className={className}
          href={paper.url}
          target="_blank"
          rel="noreferrer"
          title="Its abstract page"
        >
          <AbstractIcon />
          <span className="paper-link-label">Abstract ↗</span>
        </a>
      )}
      {pdf && (
        <a className={className} href={pdf} target="_blank" rel="noreferrer" title="Its PDF">
          <PdfIcon />
          <span className="paper-link-label">PDF ↗</span>
        </a>
      )}
    </>
  )
}
