/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * One attached figure: proxied image + caption, click to enlarge. A lesson
 * image (v8.24.0) also links its credit to where it came from and carries
 * the tutor's description of what it shows; Nova's figures link theirs too
 * (v9.35.0). The label ("Figure 1.1") leads where the credit does, and a
 * figure from a library PDF opens in the library's own viewer at its page,
 * as an `[Sn, p.N]` citation does (v9.31.0), not the raw PDF in a new tab;
 * a paper's figure in its Reader when the paper has a thread here
 * (v9.41.0, `FigureLink`).
 *
 * An image that won't load leaves its caption standing, with a line saying
 * why in place of the browser's broken-image icon and alt text (v9.47.0).
 * The usual cause is a library source removed, or removed and added again
 * under a new id, after a saved lesson or answer pointed at its figure.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState } from 'react'
import type { AnswerFigure } from '../api'
import MathText from '../notation/MathText'
import FigureLink from './FigureLink'
import './figures.css'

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
  // Keyed by the image, so a card handed another figure tries it afresh.
  const [failed, setFailed] = useState<string | null>(null)
  if (failed === figure.image) {
    return (
      <figure className="chat-fig missing">
        <p className="chat-fig-missing">{missingReason(figure.image)}</p>
        {caption()}
      </figure>
    )
  }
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
          onError={() => setFailed(figure.image)}
        />
      </button>
      {caption()}
    </figure>
  )

  /**
   * The caption line, shared by a figure that loaded and one that didn't.
   *
   * @returns The caption.
   */
  function caption() {
    return (
      <figcaption className="chat-fig-cap">
        {figure.description && (
          <span className="chat-fig-desc">
            <MathText>{figure.description}</MathText>
          </span>
        )}
        {figure.link ? (
          <FigureLink
            link={figure.link}
            paper={figure.paper}
            provider={figure.provider}
            label={figure.label}
            className="chat-fig-label"
          >
            {label}
          </FigureLink>
        ) : (
          <b>{label}</b>
        )}
        {credit ? (
          <>
            {' · '}
            {/* The source stands out like the label; only the caption stays
                muted. A figure with a link leads to its source. */}
            {figure.link ? (
              <FigureLink
                link={figure.link}
                paper={figure.paper}
                provider={figure.provider}
                label={figure.label}
                className="chat-fig-credit"
              >
                {credit}
              </FigureLink>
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
    )
  }
}

/**
 * Why a figure's image is missing, as far as its address tells: a library
 * source's figure is gone when the source is, and that's the usual case.
 *
 * @param image The image's address.
 * @returns A sentence for the reader.
 */
export function missingReason(image: string): string {
  return image.startsWith('/api/sources/')
    ? 'This image is no longer available: its source isn’t in your Library any more.'
    : 'This image couldn’t be loaded.'
}
