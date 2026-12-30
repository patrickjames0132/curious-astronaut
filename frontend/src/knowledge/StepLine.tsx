/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What the tutor is doing, on one line that unfolds into every step so far:
 * while a lesson is written, and while its videos are looked for (v10.40.3).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState } from 'react'
import Fold from '../ui/Fold'
import QuickResponse from '../ui/QuickResponse'

/**
 * What the tutor is doing (v8.24.0): one line, each new step rising in from
 * below in place of the last (Patrick: like a chat app's "thinking" line;
 * ported from the parked `feature/visuals`), cut short with an ellipsis. A
 * click unfolds every step so far, the tutor's train of thought, as plain
 * lines (the researcher's trace, without its chips), easing open and shut.
 *
 * It opens from the first step, the one on the line included (v8.32.1).
 * Listing only the steps before it left the toggle disabled until a second
 * arrived, and the first, the opening image search, is the longest wait.
 *
 * @param props Component props.
 * @param props.text The step now.
 * @param props.steps Every step so far, oldest first.
 * @param props.onQuick Give up on the images and have the lesson now, when
 *   that is still on offer.
 * @returns The line.
 */
export default function StepLine({
  text,
  steps = [],
  onQuick,
}: {
  text: string
  steps?: string[]
  onQuick?: () => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className={`lesson-step${open ? ' open' : ''}`}>
      <div className="lesson-step-row">
        <span className="spin" />
        <button
          type="button"
          className="lesson-step-toggle"
          onClick={() => setOpen((previous) => !previous)}
          aria-expanded={open}
          title={open ? 'Hide the steps' : 'Show every step so far'}
          disabled={!steps.length}
        >
          {/* Keyed by its words, so each new step mounts and plays the rise. */}
          <span key={text} className="lesson-step-text" aria-live="polite">
            {text}
          </span>
          {/* After the words (v8.26.0): before them, it sat against the
              spinner as two odd marks side by side. */}
          {steps.length > 0 && (
            <span className={`trace-caret${open ? ' open' : ''}`} aria-hidden="true">
              ▸
            </span>
          )}
        </button>
        {onQuick && (
          <QuickResponse
            onClick={onQuick}
            title="Skip the image search: the lesson now, from Nova's own knowledge"
          />
        )}
      </div>
      <Fold open={open && steps.length > 0}>
        <ol className="lesson-steps" aria-label="Steps so far">
          {steps.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
      </Fold>
    </div>
  )
}
