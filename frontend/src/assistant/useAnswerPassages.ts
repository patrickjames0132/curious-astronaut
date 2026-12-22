/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What an answer lights in the PDF beside it (v8.45.0, the Reader's stage 6;
 * a library source's too since v9.40.0): the passage its question
 * was asked about, a highlight's or a box's, else its ⟦quotes⟧; a quote
 * clicked lights just it. On finishing, in place; on a click, there too, and
 * the view goes to it (Patrick). A guided read's beats light one at a time.
 *
 * The lit passage is `store/highlight`'s, keyed by the view's own key (the
 * Reader's thread id, a source's being `source:<id>`), so the view on screen
 * finds and draws it (`reader/usePdfPassages`) and no other view does. Only
 * the answers to questions asked beside that view light anything: the chat
 * is the dock's, and also holds turns asked beside other views, so the view
 * says which turns are its own by their tags.
 *
 * Moved out of `reader/useReaderView` when the library's viewer became its
 * second user (v9.40.0); since 2026-12-22 the viewer is gone, and a source's
 * Reader is the Reader, so `useReaderView` is its only user again.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useMemo, useRef } from 'react'
import type { TurnTag } from '../api'
import { answerLight, beatLight } from '../reader/askReader'
import { useAppDispatch, useAppSelector } from '../store'
import { passagesCleared, passagesLit } from '../store/highlight'
import { selectConversation } from '../store/transcript'
import type { AnswerPassages } from './views'

/** A stable empty transcript, for a view that isn't on screen. */
const NO_TURNS: never[] = []

/**
 * An answer's passages, for the view beside the chat.
 *
 * @param key The view's key in `store/highlight` (the Reader's thread id, a
 *   source's `source:<id>`), or undefined when it isn't on screen.
 * @param ownsTag Whether a question's tag was asked beside this view; kept
 *   stable by the caller, or the passages are rebuilt on every render.
 * @returns The passages, or undefined off screen.
 */
export function useAnswerPassages(
  key: string | undefined,
  ownsTag: (tag: TurnTag | undefined) => boolean,
): AnswerPassages | undefined {
  const dispatch = useAppDispatch()
  const chat = useAppSelector((state) => (key ? selectConversation(state).chat : NO_TURNS))
  const asking = useAppSelector((state) => !!key && !!selectConversation(state).running.length)
  const lit = useAppSelector((state) => state.highlight?.passages)
  const active = key && lit?.threadId === key ? lit.answer : null
  // Kept as one object across renders, so the passages below aren't rebuilt
  // on every one.
  const beatAnswer =
    key && lit?.threadId === key && typeof lit.beat === 'number' ? lit.answer : null
  const beatIndex = beatAnswer !== null ? (lit?.beat ?? null) : null
  const activeBeat = useMemo(
    () =>
      beatAnswer !== null && beatIndex !== null ? { answer: beatAnswer, beat: beatIndex } : null,
    [beatAnswer, beatIndex],
  )

  const passages = useMemo(() => {
    if (!key) return undefined
    // The whole answer stands for the passage it was asked about; its quotes
    // light one at a time, clicked (`answerLight`).
    const about = (index: number) => answerLight(chat, index)
    const show = (answer: number | null, lighting: ReturnType<typeof about>, scroll: boolean) =>
      dispatch(passagesLit({ threadId: key, answer, ...lighting, scroll }))
    // A guided read's beat lights its passage (v8.50.0): its words, and the
    // label of the equation or figure it teaches, in either view.
    const showBeat = (answer: number, index: number) => {
      const beat = chat[answer]?.beats?.[index]
      if (!beat) return
      dispatch(
        passagesLit({
          threadId: key,
          answer,
          beat: index,
          ...beatLight(beat),
          places: [],
          quotes: [],
          scroll: true,
        }),
      )
    }
    const owns = (index: number) => ownsTag(chat[index - 1]?.tag)
    return {
      active,
      activeBeat,
      owns,
      onActivate: (index: number) => {
        if (active === index) dispatch(passagesCleared())
        else show(index, about(index), true)
      },
      onQuote: (quote: string) =>
        show(null, { passage: null, places: [], labels: [], quotes: [quote] }, true),
      onBeat: (answer: number, index: number) => {
        if (activeBeat?.answer === answer && activeBeat.beat === index) dispatch(passagesCleared())
        else showBeat(answer, index)
      },
      // Lighting an answer the moment it finishes, without moving the page.
      finished: (index: number) => {
        // A guided read lit its first beat as it arrived.
        if (chat[index]?.beats?.length || !owns(index)) return
        const lighting = about(index)
        if (lighting.passage || lighting.places.length || lighting.quotes.length)
          show(index, lighting, false)
      },
    }
  }, [active, activeBeat, chat, dispatch, key, ownsTag])

  // An answer finishing (v8.45.0): light what it's about.
  const wasAsking = useRef(asking)
  useEffect(() => {
    const finished = wasAsking.current && !asking
    wasAsking.current = asking
    const last = chat.at(-1)
    if (finished && passages && last?.role === 'assistant' && !last.failed)
      passages.finished(chat.length - 1)
  }, [asking, chat, passages])

  return passages
}
