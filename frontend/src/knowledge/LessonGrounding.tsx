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
 * A lesson's grounding line, folding open to its passages.
 *
 * @param props Component props.
 * @param props.grounding The passages it built on, by source.
 * @returns The line, or nothing when it built on none.
 */
export default function LessonGrounding({ grounding }: { grounding?: Grounding }) {
  const [open, setOpen] = useState(false)
  const count = grounding?.sources?.length ?? 0
  const paper = grounding?.paper
  if (!grounding || (count === 0 && !paper)) return null
  const ofPaper = paper ? 'the paper' : ''
  const ofLibrary = count ? `${count} of your sources` : ''
  const words = `grounded in ${[ofPaper, ofLibrary].filter(Boolean).join(' and ')} ✦`
  // Read from the paper alone: nothing to fold open, so a plain line.
  if (count === 0)
    return (
      <div className="chat-cited lesson-grounding">
        <span className="lesson-grounding-paper" title={`Taught from the full text of “${paper}”`}>
          {words}
        </span>
      </div>
    )
  return (
    <div className="chat-cited lesson-grounding">
      <FoundToggle open={open} onToggle={() => setOpen((previous) => !previous)}>
        {words}
      </FoundToggle>
      <FoundList open={open} sources={grounding.sources} actions={{ sourceRefs: grounding.refs }} />
    </div>
  )
}
