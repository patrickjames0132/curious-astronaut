/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What the Knowledge Graph lends the one assistant (v8.25.0 as a panel of
 * its own; since v9.0.0, stage 3, a view of the one panel, `teacher/Teacher`,
 * through `assistant/views`). It answers from the course (its concepts, what
 * each needs, the reader's check-offs and every lesson written, the open one
 * whole) through the researcher, which reaches the library and the web — not
 * the literature since v8.28.0, finding papers being the General chat's job.
 * Its questions are tagged with the paper and its course, in the dock's chat.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { paperTag } from '../../store/chats'
import { threadSourceId } from '../../store/explorations'
import { useMemo } from 'react'
import type { AssistantView } from '../../assistant/views'
import type { ThreadRecord } from '../../store/explorations'
import { useCourseSelection } from '../courseSelection'
import { requestLessonOpen } from '../openLesson'
import { askCourse } from './askCourse'
import { useAnswerConcepts } from './useAnswerConcepts'

/**
 * The course's view, while the Knowledge Graph is the view on screen.
 *
 * @param thread The paper thread whose course is open, or undefined when the
 *   Knowledge Graph isn't on screen.
 * @returns The view, or null.
 */
export function useCourseView(thread: ThreadRecord | undefined): AssistantView | null {
  // What an answer lights on the course (v9.71.0): the concepts it drew on.
  const concepts = useAnswerConcepts(thread?.id)
  // Picked concepts scope the question (v9.71.0); the bar's line says so.
  const picked = useCourseSelection(thread?.id).length
  return useMemo<AssistantView | null>(
    () =>
      thread
        ? {
            tool: 'knowledge',
            tag: paperTag(thread, 'knowledge'),
            // A library source's course (2026-12-22) stays beside it, as its
            // Reader's questions do: placed elsewhere, it would lose the source.
            ...(threadSourceId(thread) && { placeable: false }),
            provider: thread.data.provider ?? 's2',
            thread,
            available: !!thread.knowledge,
            ask: askCourse,
            passages: concepts,
            openConcept: (nodeId) => requestLessonOpen(thread.id, nodeId),
            copy: {
              hint:
                'Ask Nova about the course: what a concept means, how two of them connect, or what to ' +
                'study next. Highlight a passage in a lesson and choose Explain to ask about it ' +
                'here, or Chat to attach it and ask anything.',
              context: picked
                ? `Asking about your ${picked} selected concept${picked === 1 ? '' : 's'}, from their lessons`
                : `Asking about the course on ${thread.title}`,
              tip:
                'It reads the course’s lessons before writing its own, and the concepts an answer ' +
                'draws on light up on the graph: click an answer to light them again. Select ' +
                'concepts on the graph to have it answer from just their lessons. It talks in ' +
                'the chat you were last in (switch it under the title); type @ to bring in another ' +
                'chat from this exploration. Highlight a passage in a lesson and choose Explain to ' +
                'ask about it here, or Chat to attach it and ask anything.',
              placeholder: 'Ask Nova about this course, or @ another chat…',
              className: 'course-assistant',
            },
          }
        : null,
    [concepts, picked, thread],
  )
}
