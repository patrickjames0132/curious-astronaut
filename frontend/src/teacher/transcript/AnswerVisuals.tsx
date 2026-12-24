/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The interactive visuals an answer asked the visualizer for (v10.11.0),
 * under its prose: each a figure rebuilt as an explorable, Nova's
 * `make_interactive` tool having handed the visualizer the figure (one it
 * showed, or one the reader boxed) and a brief. Each is a visual job
 * (`visuals/jobs.ts`, keyed `chat-visual:<id>`), so it draws in the
 * background and carries on when the chat scrolls away; it is the same
 * shell as a Knowledge Graph lesson's visual, with its conversation at the
 * foot (v10.9.0). A credit line above names the figure it was rebuilt from.
 * The version on screen and the conversation are kept on the turn
 * (`visualKept`), so a reload shows them with no call to Nova. ⤢ opens it
 * full screen, as in the Knowledge Graph (`VisualModal`). A click inside
 * goes no further: the answer's bubble takes a click as "light what this
 * answer cited", which scrolled the Reader under the visual (Patrick).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState } from 'react'
import type { AnswerVisual } from '../../api'
import { useAppDispatch } from '../../store'
import { visualKept } from '../../store/transcript'
import TutorWidget from '../../visuals/TutorWidget'
import VisualModal from '../../visuals/VisualModal'
import '../../visuals/visuals.css'

/**
 * Where a visual's figure came from, in words.
 *
 * @param visual The visual.
 * @returns "Figure 3 of Playing Atari…", "your boxed figure", and so on.
 */
function creditOf(visual: AnswerVisual): string {
  if (visual.label && visual.title) return `${visual.label} of “${visual.title}”`
  if (visual.label) return visual.label
  if (visual.title) return `a figure of “${visual.title}”`
  return 'the figure you boxed'
}

/**
 * An answer's interactive visuals.
 *
 * @param props Component props.
 * @param props.visuals The turn's visuals.
 * @returns Each visual under its credit, or nothing.
 */
export default function AnswerVisuals({ visuals }: { visuals?: AnswerVisual[] }) {
  // Most turns have none, and reach the store only when they do.
  return visuals?.length ? <VisualList visuals={visuals} /> : null
}

/**
 * The visuals themselves, each keeping what the reader settles on.
 *
 * @param props Component props.
 * @param props.visuals The turn's visuals, at least one.
 * @returns Each visual under its credit.
 */
function VisualList({ visuals }: { visuals: AnswerVisual[] }) {
  const dispatch = useAppDispatch()
  const [fullScreen, setFullScreen] = useState<string | null>(null)
  const shown = visuals.find((visual) => visual.id === fullScreen)

  /**
   * A visual, as a view of its job: in the answer, offering ⤢; full screen,
   * offering ✕.
   *
   * @param visual The visual.
   * @param inAnswer In the answer rather than full screen.
   * @returns The view.
   */
  const viewOf = (visual: AnswerVisual, inAnswer: boolean) => (
    <TutorWidget
      visualKey={`chat-visual:${visual.id}`}
      concept={visual.concept}
      figure={visual.figure}
      brief={visual.brief}
      initial={visual.kept}
      chat={visual.chat}
      onKept={(source) => dispatch(visualKept({ id: visual.id, kept: source }))}
      onChat={(chat) => dispatch(visualKept({ id: visual.id, chat }))}
      onFullScreen={inAnswer ? () => setFullScreen(visual.id) : undefined}
      onClose={inAnswer ? undefined : () => setFullScreen(null)}
    />
  )

  return (
    // Clicks and releases stay here (the modal's too: a portal's events
    // still bubble through React): the bubble's own would light the
    // answer's passages and scroll the Reader.
    <div
      className="chat-visuals"
      onClick={(event) => event.stopPropagation()}
      onMouseUp={(event) => event.stopPropagation()}
    >
      {visuals.map((visual) => (
        <figure key={visual.id} className="chat-visual">
          <figcaption className="chat-visual-credit">
            <span className="chat-visual-from">
              <span className="vis-shell-star" aria-hidden="true">
                ✦
              </span>{' '}
              Rebuilt from {creditOf(visual)}
            </span>
            <a
              href={visual.figure}
              target="_blank"
              rel="noreferrer"
              title="Open the original figure"
            >
              original ↗
            </a>
          </figcaption>
          {viewOf(visual, true)}
        </figure>
      ))}
      {shown && (
        <VisualModal concept={shown.concept} onClose={() => setFullScreen(null)}>
          {viewOf(shown, false)}
        </VisualModal>
      )}
    </div>
  )
}
