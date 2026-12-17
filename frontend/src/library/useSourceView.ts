/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What the library's viewer lends Nova (v9.31.0): the source on screen, read
 * as the Reader reads a paper's PDF. The server takes `source:<id>` wherever
 * the Reader sends a paper's ref (`services/pdf`'s `paper_pdf_url`), so a
 * question gets the page in view, the book's text as far as it fits, a
 * highlighted passage pictured, and the library's search, through the same
 * `reader` view. Like Skylab's, it names a source, not a paper: its
 * questions are tagged with it (`store/chats`' `libraryTag`), a click on the
 * tag opens the viewer there, and the router never places them elsewhere.
 * Since v9.40.0 its answers light what they're about on the page, as the
 * Reader's do (`assistant/useAnswerPassages`), keyed `source:<id>`.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useMemo } from 'react'
import { streamAskReader, type Provider, type Source, type TurnTag } from '../api'
import { useAnswerPassages } from '../assistant/useAnswerPassages'
import type { AssistantView } from '../assistant/views'
import { streamAnswer, type AssistantQuestion } from '../assistant/askAssistant'
import type { AppDispatch } from '../store'
import { libraryTag } from '../store/chats'

/** The source the viewer shows, and the page in view: read when a question
 *  is asked, so scrolling doesn't re-render the panel. */
let onScreen: { source: Source; page: number } | null = null

/**
 * Say which source the viewer shows, and the page in view.
 *
 * @param source The source, or null when the viewer closes.
 * @param page The page at the top of the view.
 */
export function setSourceOnScreen(source: Source | null, page = 1): void {
  onScreen = source ? { source, page } : null
}

/**
 * The ref the Reader's routes and Nova read a library source by.
 *
 * @param sourceId The source's id.
 * @returns `source:<id>`.
 */
export function sourceRef(sourceId: string): string {
  return `source:${sourceId}`
}

/**
 * Ask Nova about the source on screen, tagged with it.
 *
 * @param request The question.
 * @returns The thunk; it settles when the answer has ended.
 */
export function askSource(request: AssistantQuestion) {
  return async (dispatch: AppDispatch): Promise<void> => {
    const screen = onScreen
    if (!screen) return
    const { source, page } = screen
    await dispatch(
      streamAnswer(libraryTag(source), request, (body, handlers) =>
        streamAskReader(
          { ...body, paper: sourceRef(source.id), section: `page:${page}`, title: source.title },
          handlers,
        ),
      ),
    )
  }
}

/**
 * The viewer's view, while it shows a source.
 *
 * @param source The source on screen, or null when the viewer is closed.
 * @param provider The shell's provider, for the searches an answer makes.
 * @returns The view, or null.
 */
export function useSourceView(source: Source | null, provider: Provider): AssistantView | null {
  // An answer to a highlight or a box lights it in the book, as the Reader's
  // do in a paper (v9.40.0, `assistant/useAnswerPassages`): only the answers
  // to questions asked beside this source.
  const sourceId = source?.id
  const ownsTag = useCallback(
    (tag: TurnTag | undefined) => tag?.tool === 'library' && tag.sourceId === sourceId,
    [sourceId],
  )
  const passages = useAnswerPassages(sourceId ? sourceRef(sourceId) : undefined, ownsTag)
  return useMemo<AssistantView | null>(
    () =>
      source
        ? {
            tool: 'library',
            tag: libraryTag(source),
            provider,
            available: true,
            placeable: false,
            ask: askSource,
            passages,
            copy: {
              hint:
                'Ask Nova about this source: what a passage means, where an idea comes from. ' +
                'Highlight text, or hold ⌥ (Alt) and drag a box over a figure or an equation, ' +
                'and choose Explain or Simplify to ask about it here, or Chat to attach it and ' +
                'ask anything.',
              context: `Asking about ${source.title}, from the page you’re reading`,
              tip:
                'Nova reads the page you’re on and as much of the rest as fits, and searches ' +
                'your library and the web when a question reaches past it. Talk in this ' +
                'source’s own chats (the 📚 Library list under the title) or bring the book into ' +
                'any exploration’s: pick one there, and the book stays open. An answer to a ' +
                'highlight or a box lights it on the page: click the answer to go back to it.',
              placeholder: `Ask Nova about ${source.title}…`,
              className: 'library-assistant',
            },
          }
        : null,
    [provider, source, passages],
  )
}
