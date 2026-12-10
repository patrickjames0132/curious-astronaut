/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * One attached figure: proxied image + caption, click to enlarge. A lesson
 * image (v8.24.0) also links its credit to where it came from and carries
 * the tutor's description of what it shows; Nova's figures link theirs too
 * (v9.35.0). The label ("Figure 1.1") leads where the credit does, and a
 * figure from a library PDF opens in the library's own viewer at its page,
 * as an `[Sn, p.N]` citation does (v9.31.0), not the raw PDF in a new tab.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { MouseEvent, ReactNode } from 'react'
import type { AnswerFigure } from '../api'
import { requestSourceOpen } from '../library/viewerRequest'
import MathText from '../notation/MathText'
import './figures.css'

/** A link to a library source's PDF, at a page: what the backend gives a
 *  library figure (`/api/sources/<id>/pdf#page=<n>`). */
const LIBRARY_PDF = /^\/api\/sources\/([^/]+)\/pdf(?:#page=(\d+))?$/

/**
 * The source a library-PDF link names, and its page, or null for any other
 * link (a paper's page, a web page).
 *
 * @param link The figure's link.
 * @returns The source's id and page, or null.
 */
export function libraryPlace(link: string): { sourceId: string; page?: number } | null {
  const match = LIBRARY_PDF.exec(link)
  if (!match) return null
  return {
    sourceId: decodeURIComponent(match[1]),
    page: match[2] ? Number(match[2]) : undefined,
  }
}

/**
 * A link to where a figure came from: a new tab, or for a library PDF the
 * library's viewer at the page (⌘/Ctrl/Shift-click still gives the raw PDF).
 *
 * @param props Component props.
 * @param props.link Where it leads.
 * @param props.className Its class.
 * @param props.children What it says.
 * @returns The link.
 */
function SourceLink({
  link,
  className,
  children,
}: {
  link: string
  className: string
  children: ReactNode
}) {
  const place = libraryPlace(link)
  const open = (event: MouseEvent) => {
    if (!place || event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    requestSourceOpen(place.sourceId, place.page)
  }
  return (
    <a
      className={className}
      href={link}
      target="_blank"
      rel="noreferrer"
      title={place ? 'Open it in the library' : 'Open the source'}
      onClick={open}
    >
      {children}
    </a>
  )
}

/**
 * Render one inline figure card.
 *
 * @param props The card's props.
 * @param props.figure The figure: its image, label, credit, caption, and for
 *   a lesson image its credit's link and description.
 * @param props.onEnlarge Open it in the lightbox.
 * @returns The figure with its numbered caption.
 */
export default function FigCard({
  figure,
  onEnlarge,
}: {
  figure: AnswerFigure
  onEnlarge: (figure: AnswerFigure) => void
}) {
  const credit = figure.title ? <MathText>{figure.title}</MathText> : null
  // The float's own designation when its caption carried one ("Figure
  // 12.4"); else number attachments in answer order.
  const label = figure.label ?? `Figure ${figure.slot ?? figure.figure ?? 1}`
  return (
    <figure className="chat-fig">
      <button
        type="button"
        className="chat-fig-btn"
        onClick={() => onEnlarge(figure)}
        title="Click to enlarge"
        aria-label="Enlarge figure"
      >
        <img
          src={figure.image}
          alt={figure.description || figure.caption || 'Figure'}
          loading="lazy"
        />
      </button>
      <figcaption className="chat-fig-cap">
        {figure.description && (
          <span className="chat-fig-desc">
            <MathText>{figure.description}</MathText>
          </span>
        )}
        {figure.link ? (
          <SourceLink link={figure.link} className="chat-fig-label">
            {label}
          </SourceLink>
        ) : (
          <b>{label}</b>
        )}
        {credit ? (
          <>
            {' · '}
            {/* The source stands out like the label; only the caption stays
                muted. A figure with a link leads to its source. */}
            {figure.link ? (
              <SourceLink link={figure.link} className="chat-fig-credit">
                {credit}
              </SourceLink>
            ) : (
              <b>{credit}</b>
            )}
          </>
        ) : null}
        {figure.caption ? (
          <>
            {' — '}
            <MathText>{figure.caption}</MathText>
          </>
        ) : null}
      </figcaption>
    </figure>
  )
}
