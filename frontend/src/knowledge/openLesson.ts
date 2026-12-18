/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A request to open one of a course's lessons from outside the Knowledge
 * Graph (v9.71.0): a "Read the lesson on …" step in Nova's answer. The chat
 * doesn't hold the course's panel or camera, so it asks, and the course on
 * screen (`KnowledgeNetwork`) opens and centres the item, as a click on its
 * node would. A request for another thread's course is ignored.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** The window event the request travels as. */
export const OPEN_LESSON_EVENT = 'ca:open-lesson'

/** Which lesson to open. */
export interface LessonAsked {
  /** The thread whose course it is in. */
  threadId: string
  /** The course item, by node id. */
  nodeId: string
}

/**
 * Ask the course on screen to open a lesson.
 *
 * @param threadId The thread whose course it is in.
 * @param nodeId The course item, by node id.
 */
export function requestLessonOpen(threadId: string, nodeId: string): void {
  window.dispatchEvent(
    new CustomEvent<LessonAsked>(OPEN_LESSON_EVENT, { detail: { threadId, nodeId } }),
  )
}
