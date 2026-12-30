/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The knowledge graph's legend, bottom-left like the citation graph's (and on
 * its `.legend` styles): the paper and a concept, the one kind of edge, and a
 * concept's states (v8.17.0): known (green) and new (grey, no lesson yet and
 * not broken down; it turns violet once its lesson is written, v9.50.0, or
 * it's broken down). Outlines follow the citation
 * graph and need no entry. A synthesis (v8.23.0) gets its entry once the course
 * has one, and the pyramid (v8.42.0) adds the faded "skipped" state. A
 * section (2026-12-27) gets its entry once the course is broken down by its
 * contents.
 * The Foundations order adds the dashed bottom edge (v10.40.2).
 * Squeezed, it eases onto its new lines (`ui/useSmoothWrap`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useRef } from 'react'
import { dimColor } from '../graph/theme'
import { useSmoothWrap } from '../ui/useSmoothWrap'
import { KNOWLEDGE_COLOR } from './look'

/**
 * Render the legend.
 *
 * @param props Component props.
 * @param props.hasSyntheses The course has a synthesis, so its entry shows.
 * @param props.pyramid The pyramid is on screen, so "skipped" shows.
 * @param props.unsettled A card's row may not be its last, so "Not broken
 *   down yet" shows (v10.40.2; only while there is one, 2026-12-30).
 * @param props.hasSections The course has sections, so their entry shows.
 * @returns The legend row.
 */
export default function KnowledgeLegend({
  hasSyntheses = false,
  pyramid = false,
  unsettled = false,
  hasSections = false,
}: {
  hasSyntheses?: boolean
  pyramid?: boolean
  unsettled?: boolean
  hasSections?: boolean
}) {
  // Squeezed onto a second line, it eases there rather than jumping.
  const rowRef = useRef<HTMLDivElement>(null)
  useSmoothWrap(rowRef)
  return (
    <div className="legend knowledge-legend" data-tour="knowledge-legend" ref={rowRef}>
      <span>
        <i style={{ background: KNOWLEDGE_COLOR.root }} />
        <span className="knowledge-legend-label">Paper</span>
      </span>
      {hasSections && (
        <span title="A chapter or section, from the contents. Break down a section with no sections inside it for the concepts it needs">
          <i style={{ background: KNOWLEDGE_COLOR.section }} />
          <span className="knowledge-legend-label">Section</span>
        </span>
      )}
      <span>
        <i style={{ background: KNOWLEDGE_COLOR.concept }} />
        <span className="knowledge-legend-label">Concept</span>
      </span>
      <span title="An arrow from A to B: understanding A depends on B">
        <b className="legend-arrow" aria-hidden="true">
          →
        </b>
        <span className="knowledge-legend-label">Depends on</span>
      </span>
      <span>
        <i style={{ background: KNOWLEDGE_COLOR.known }} />
        <span className="knowledge-legend-label">Known</span>
      </span>
      <span title="No lesson yet, and not broken down: it turns violet once its lesson is written or it's broken down">
        <i style={{ background: KNOWLEDGE_COLOR.fresh }} />
        <span className="knowledge-legend-label">New</span>
      </span>
      {hasSections && (
        <span title="A section with no lesson yet: it turns amber once its lesson is written">
          <i style={{ background: KNOWLEDGE_COLOR.freshSection }} />
          <span className="knowledge-legend-label">New section</span>
        </span>
      )}
      {unsettled && (
        <span title="Its row may not be its last: what it depends on isn't on the graph yet, so breaking it down can move it up">
          <i className="unsettled" />
          <span className="knowledge-legend-label">Not broken down yet</span>
        </span>
      )}
      {pyramid && (
        <span title="Under something you know: the course skips it, so the pyramid fades it">
          <i style={{ background: dimColor(KNOWLEDGE_COLOR.concept) }} />
          <span className="knowledge-legend-label">Skipped</span>
        </span>
      )}
      {hasSyntheses && (
        <span title="How several concepts or syntheses come together, taught just before what they build toward. Select two or more, then ◆ Synthesize">
          <i className="diamond" style={{ background: KNOWLEDGE_COLOR.synthesis }} />
          <span className="knowledge-legend-label">Synthesis</span>
        </span>
      )}
    </div>
  )
}
