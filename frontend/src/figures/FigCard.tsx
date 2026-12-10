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
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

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
          <FigureLink
            link={figure.link}
            paper={figure.paper}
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
    </figure>
  )
}
