/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The line under a lesson built on the reader's library (v9.76.0, Patrick):
 * "grounded in 2 of your sources", in the words and look of Nova's answers,
 * folding open to the passages the tutor built on, each opening in the
 * Library at its page. The lesson itself carries no markers: v8.17.0 took
 * them out of lessons, and the line says it instead.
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
  const count = grounding?.sources.length ?? 0
  if (!grounding || count === 0) return null
  return (
    <div className="chat-cited lesson-grounding">
      <FoundToggle open={open} onToggle={() => setOpen((previous) => !previous)}>
        grounded in {count} of your sources ✦
      </FoundToggle>
      <FoundList open={open} sources={grounding.sources} actions={{ sourceRefs: grounding.refs }} />
    </div>
  )
}
