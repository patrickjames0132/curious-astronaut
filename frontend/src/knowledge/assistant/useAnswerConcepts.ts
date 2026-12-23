/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What a course answer lights on the Knowledge Graph (v9.71.0): the concepts
 * it drew on, the lessons Nova read and the items it named (`ChatMsg.concepts`,
 * from the answer's `cited` event). They light the moment the answer
 * finishes, and a click on the answer lights them again (again: unlight), as
 * the Citation Graph's answers light their papers and the Reader's their
 * passages.
 *
 * The lit concepts are `store/highlight`'s `concepts`, keyed by thread, so
 * only that thread's course draws them, and kept apart from the Citation
 * Graph's `ids` so neither graph dims the other's nodes. Only the answers to
 * questions asked beside this course light anything: the chat is the dock's,
 * and also holds turns asked beside other views.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useMemo, useRef } from 'react'
import type { AnswerPassages } from '../../assistant/views'
import { useAppDispatch, useAppSelector } from '../../store'
import { conceptsCleared, conceptsLit } from '../../store/highlight'
import { isSourceThreadId } from '../../store/explorations'
import { selectConversation } from '../../store/transcript'

/** A stable empty transcript, for a course that isn't on screen. */
const NO_TURNS: never[] = []

/**
 * A course answer's concepts, for the Knowledge Graph beside the chat.
 *
 * @param threadId The thread whose course is on screen, or undefined when
 *   none is.
 * @returns What the course's answers light, or undefined off screen.
 */
export function useAnswerConcepts(threadId: string | undefined): AnswerPassages | undefined {
  const dispatch = useAppDispatch()
  const chat = useAppSelector((state) => (threadId ? selectConversation(state).chat : NO_TURNS))
  const asking = useAppSelector((state) => !!threadId && !!selectConversation(state).running.length)
  const lit = useAppSelector((state) => state.highlight?.concepts)
  const active = threadId && lit?.threadId === threadId ? lit.answer : null

  const concepts = useMemo(() => {
    if (!threadId) return undefined
    const owns = (index: number) => {
      const tag = chat[index - 1]?.tag
      // A library source's course (2026-12-22) asks under the source's tag.
      if (tag?.tool === 'library')
        return (
          tag.sourceTool === 'knowledge' &&
          !!tag.sourceId &&
          isSourceThreadId(threadId, tag.sourceId)
        )
      return tag?.tool === 'knowledge' && tag.threadId === threadId
    }
    const light = (answer: number) => {
      const ids = chat[answer]?.concepts ?? []
      if (ids.length) dispatch(conceptsLit({ threadId, answer, ids }))
      else dispatch(conceptsCleared())
    }
    return {
      active,
      owns,
      onActivate: (index: number) => {
        if (active === index) dispatch(conceptsCleared())
        else light(index)
      },
      // Lighting an answer the moment it finishes, when it drew on any.
      finished: (index: number) => {
        if (owns(index) && chat[index]?.concepts?.length) light(index)
      },
    }
  }, [active, chat, dispatch, threadId])

  // An answer finishing: light what it drew on.
  const wasAsking = useRef(asking)
  useEffect(() => {
    const finished = wasAsking.current && !asking
    wasAsking.current = asking
    const last = chat.at(-1)
    if (finished && concepts && last?.role === 'assistant' && !last.failed)
      concepts.finished(chat.length - 1)
  }, [asking, chat, concepts])

  return concepts
}
