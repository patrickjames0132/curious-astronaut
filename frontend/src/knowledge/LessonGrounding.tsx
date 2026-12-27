/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The line under a lesson built on the reader's library (v9.76.0, Patrick):
 * "grounded in 2 of your sources", in the words and look of Nova's answers,
 * folding open to the passages the tutor built on, each opening in the
 * Library at its page. The lesson itself carries no markers: v8.17.0 took
 * them out of lessons, and the line says it instead. The paper's own lesson,
 * taught from the paper's full text (v10.16.0), says that on the same line:
 * "grounded in the paper", "… and 2 of your sources".
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState } from 'react'
import type { LessonGrounding as Grounding } from '../api'
import { FoundList, FoundToggle } from '../teacher/transcript/FoundList'

/**
 * A lesson's grounding line, folding open to its passages; for the paper's
 * own lesson, the paper's title, opening its Reader.
 *
 * @param props Component props.
 * @param props.grounding What it built on: the library's passages, by
 *   source, and the paper it read.
 * @param props.onOpenPaper Open the paper in its Reader.
 * @returns The line, or nothing when it built on neither.
 */
export default function LessonGrounding({
  grounding,
  onOpenPaper,
}: {
  grounding?: Grounding
  onOpenPaper?: () => void
}) {
  const [open, setOpen] = useState(false)
  const count = grounding?.sources?.length ?? 0
  const paper = grounding?.paper
  if (!grounding || (count === 0 && !paper)) return null
  // The paper by name (Patrick: "grounded in <paper title>, which links to
  // the Reader"), underlined on hover.
  const title = paper && (
    <>
      {onOpenPaper ? (
        <button
          type="button"
          className="lesson-grounding-paper"
          title="Open it in the Reader"
          onClick={(event) => {
            event.stopPropagation()
            onOpenPaper()
          }}
        >
          {paper}
        </button>
      ) : (
        <span className="lesson-grounding-paper">{paper}</span>
      )}
    </>
  )
  return (
    <div className="chat-cited lesson-grounding">
      {title && (
        <span>
          grounded in {title}
          {count === 0 && ' ✦'}
        </span>
      )}
      {count > 0 && (
        <>
          {title && ' and '}
          <FoundToggle open={open} onToggle={() => setOpen((previous) => !previous)}>
            {title ? '' : 'grounded in '}
            {count} of your sources ✦
          </FoundToggle>
          <FoundList
            open={open}
            sources={grounding.sources}
            actions={{ sourceRefs: grounding.refs }}
          />
        </>
      )}
    </div>
  )
}
