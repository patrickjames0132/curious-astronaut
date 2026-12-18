/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What a view lends the one assistant (v9.0.0, the OnePager's "One
 * assistant", stage 3). There is one assistant panel (`teacher/Teacher`),
 * docked beside whatever view is open; the Knowledge Graph and the Reader
 * each give it an `AssistantView` — their words, how they ask, and what
 * their answers can light — through a hook (`knowledge/assistant/
 * useCourseView`, `reader/useReaderView`). The Citation Graph's and the
 * General chat's asking live in the panel itself (`teacher/useConversation`),
 * as they always have. Until stage 3 each of the two had a panel of its own
 * (`DockedAssistant`, v8.25.0 and v8.38.0).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { ReactNode } from 'react'
import type { Provider, TurnTag, TurnTool } from '../api'
import type { AppDispatch, RootState } from '../store'
import type { ThreadRecord } from '../store/explorations'
import type { AssistantQuestion } from './askAssistant'

/** What a view's assistant says. */
export interface AssistantCopy {
  /** Shown in an empty chat: what to ask, and what the highlight menu does. */
  hint: string
  /** The line over the bar saying what is asked about. */
  context: string
  /** The ⓘ tip beside that line. */
  tip: string
  /** The bar's placeholder with nothing attached. */
  placeholder: string
  /** A class for the panel while this view's assistant is docked, which is
   *  also its tour anchor. */
  className: string
}

/**
 * What an answer can light in the view beside it (v8.45.0): the Reader's
 * passages, since v9.40.0 the library viewer's (`useAnswerPassages`), and
 * since v9.71.0 the Knowledge Graph's concepts (`useAnswerConcepts`).
 */
export interface AnswerPassages {
  /** The answer whose passages are lit, by its index in the chat. */
  active: number | null
  /** Whether an answer is this view's to light: its question was asked
   *  beside this paper's tool (v9.0.0). The others stay unclickable here. */
  owns: (index: number) => boolean
  /** An answer clicked: light what it's about and go there (again: unlight). */
  onActivate: (index: number) => void
  /** One of an answer's quotes clicked: light it and go there. Absent where
   *  answers quote nothing to go to (the course). */
  onQuote?: (quote: string) => void
  /** The lecture beat lit (v8.50.0, the guided read), by answer and beat. */
  activeBeat?: { answer: number; beat: number } | null
  /** A lecture beat clicked: light its passage and go there (again: unlight). */
  onBeat?: (answer: number, index: number) => void
}

/** What a view lends the assistant. */
export interface AssistantView {
  /** The tool it is: a paper's, or (v9.21.0) Skylab's. */
  tool: Extract<TurnTool, 'knowledge' | 'reader'> | 'skylab' | 'library'
  /** The tag its questions wear: the paper and tool, or the Skylab file. */
  tag: TurnTag
  /** The provider its searches use: the thread's, or the shell's in Skylab. */
  provider: Provider
  /** The paper thread it answers over; none for Skylab, a file, not a paper. */
  thread?: ThreadRecord
  /** Whether a question typed here may be placed on another view by the
   *  router (v9.0.0, stage 4b). Skylab's may not (v9.21.0): moved anywhere
   *  else, it would lose the note or notebook it was asked about. */
  placeable?: boolean
  copy: AssistantCopy
  /** A line under the panel's header, when the view has something to point
   *  at (Skylab: a file's chats in another exploration, v9.21.0). */
  notice?: ReactNode
  /** Under the chat's last message (Skylab: Accept all / Reject all). */
  footer?: ReactNode
  /** A control of the view's own in the bar, after the model and 📚
   *  pickers (Skylab: the run mode switch, stage 5). The bar arbitrates its
   *  popover with theirs, so only one is open at a time. */
  barControl?: (popover: { open: boolean; onOpenChange: (open: boolean) => void }) => ReactNode
  /** Shift+Tab in the question box (Skylab: switch the run mode, as Claude
   *  Code's Shift+Tab does). Without it the key moves focus as usual. */
  onShiftTab?: () => void
  /** Opens the view's paper at a place its answers name ("Section 4.2"),
   *  making those places links (Skylab, beside a paper's file, v9.21.0). */
  openPlace?: (target: string, link?: { href: string; paper: string }) => void
  /** Whether there is anything to ask over yet (a course; a readable paper);
   *  the bar won't send until there is. */
  available: boolean
  /** How it asks (an `askAssistant` with the view's `prepare`). */
  ask: (
    request: AssistantQuestion,
  ) => (dispatch: AppDispatch, getState: () => RootState) => Promise<void>
  /** What its answers light, when they light anything. */
  passages?: AnswerPassages
  /** Open one of the course's lessons, by node id (v9.71.0): a "Read the
   *  lesson on …" step's link, on the course's own answers. */
  openConcept?: (nodeId: string) => void
}
