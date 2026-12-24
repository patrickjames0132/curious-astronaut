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
 * Since 2026-12-22 it is a library source's view too, its thread's: the
 * source's Reader and its card home lend Nova the source, as the library's
 * viewer did (`useSourceView`, gone with it). Its questions are tagged with
 * the source (`store/chats`'s `paperTag`), and are always asked, never
 * lectured on (`askOrGuideReader`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useMemo } from 'react'
import type { TurnTag } from '../api'
import { useAnswerPassages } from '../assistant/useAnswerPassages'
import type { AssistantView } from '../assistant/views'
import { threadSourceId, type ThreadRecord } from '../store/explorations'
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
  const sourceId = threadSourceId(thread)
  const ownsTag = useCallback(
    (tag: TurnTag | undefined) =>
      sourceId
        ? tag?.tool === 'library' && tag.sourceId === sourceId && !tag.sourceTool
        : tag?.tool === 'reader' && tag.threadId === threadId,
    [threadId, sourceId],
  )
  const passages = useAnswerPassages(threadId, ownsTag)

  return useMemo<AssistantView | null>(
    () =>
      thread && passages
        ? {
            // A source's view is the library's: its tags, and no placing a
            // question in another view (it's about this source).
            tool: sourceId ? 'library' : 'reader',
            ...(sourceId ? { placeable: false } : {}),
            tag: paperTag(thread, 'reader'),
            provider: thread.data.provider ?? 's2',
            thread,
            available: !!documentRef(thread),
            ask: askOrGuideReader,
            passages,
            copy: sourceId
              ? sourceCopy(thread.title)
              : {
                  hint:
                    'Ask Nova about the paper: what a passage means, where a symbol comes from, why a step ' +
                    'follows. Highlight text (or ⌥-drag a box over an equation or figure) ' +
                    'and choose Explain or Simplify to ask about it here, or ' +
                    'Chat to attach it and ask anything; over a figure, ✦ rebuilds it as a visual you can play with. For a lecture on the whole paper, press Give ' +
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
    [passages, thread, sourceId],
  )
}

/**
 * What the view says beside a library source, the library's viewer's words.
 *
 * @param title The source's title.
 * @returns The view's copy.
 */
function sourceCopy(title: string): AssistantView['copy'] {
  return {
    hint:
      'Ask Nova about this source: what a passage means, where an idea comes from. ' +
      'Highlight text, or hold ⌥ (Alt) and drag a box over a figure or an equation, ' +
      'and choose Explain or Simplify to ask about it here, or Chat to attach it and ' +
      'ask anything; over a figure, ✦ rebuilds it as a visual you can play with.',
    context: `Asking about ${title}, from the page you’re reading`,
    tip:
      'Nova reads the page you’re on and as much of the rest as fits, and searches ' +
      'your library and the web when a question reaches past it. Talk in this ' +
      'source’s own chats (the 📚 Library list under the title) or bring the source into ' +
      'any exploration’s: pick one there, and the source stays open. An answer to a ' +
      'highlight or a box lights it on the page: click the answer to go back to it.',
    placeholder: `Ask Nova about ${title}…`,
    className: 'library-assistant',
  }
}
