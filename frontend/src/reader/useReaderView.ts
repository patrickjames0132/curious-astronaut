/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What the Reader lends the one assistant (v8.38.0 as a panel of its own;
 * since v9.0.0, stage 3, a view of the one panel, `teacher/Teacher`, through
 * `assistant/views`). It answers from the paper (the section in view whole,
 * the rest as it fits) through the researcher, which also reaches the library
 * and the web, not the literature; it gives a guided read when asked
 * (`askOrGuideReader`). Its questions are tagged with the paper and the
 * Reader, in the dock's chat, and only the answers to those light passages
 * in the paper (`owns`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useMemo } from 'react'
import type { TurnTag } from '../api'
import { useAnswerPassages } from '../assistant/useAnswerPassages'
import type { AssistantView } from '../assistant/views'
import type { ThreadRecord } from '../store/explorations'
import { paperTag } from '../store/chats'
import { askOrGuideReader, documentRef } from './askReader'

/**
 * The Reader's view, while the Reader is the view on screen.
 *
 * @param thread The paper thread being read, or undefined when the Reader
 *   isn't on screen.
 * @returns The view, or null.
 */
export function useReaderView(thread: ThreadRecord | undefined): AssistantView | null {
  // What an answer lights in the paper (v8.45.0), shared with the library's
  // viewer since v9.40.0 (`assistant/useAnswerPassages`). Only the answers
  // to questions asked beside this paper's Reader light passages in it
  // (v9.0.0): the chat is the dock's, and also holds turns asked beside
  // other views and papers.
  const threadId = thread?.id
  const ownsTag = useCallback(
    (tag: TurnTag | undefined) => tag?.tool === 'reader' && tag.threadId === threadId,
    [threadId],
  )
  const passages = useAnswerPassages(threadId, ownsTag)

  return useMemo<AssistantView | null>(
    () =>
      thread && passages
        ? {
            tool: 'reader',
            tag: paperTag(thread, 'reader'),
            provider: thread.data.provider ?? 's2',
            thread,
            available: !!documentRef(thread),
            ask: askOrGuideReader,
            passages,
            copy: {
              hint:
                'Ask Nova about the paper: what a passage means, where a symbol comes from, why a step ' +
                'follows. Highlight text (or ⌥-drag a box over an equation or figure) ' +
                'and choose Explain or Simplify to ask about it here, or ' +
                'Chat to attach it and ask anything. For a lecture on the whole paper, press Give ' +
                'Lecture On Paper by its title, or ask for one here.',
              context: `Asking about ${thread.paper?.title ?? thread.title}, from the section you’re reading`,
              tip:
                'It reads the paper, starting with the section you’re in, and searches your ' +
                'library and the web only when a question reaches past the paper. The paper’s ' +
                'words it quotes light up in the paper: click an answer or a quote to go there. A ' +
                'lecture lights each step as you go: Back and Next on the step you’re on. It talks ' +
                'in the chat you were last in (switch it under the title); type @ to bring in ' +
                'another chat.',
              placeholder: 'Ask Nova about this paper, or @ another chat…',
              className: 'reader-assistant',
            },
          }
        : null,
    [passages, thread],
  )
}
