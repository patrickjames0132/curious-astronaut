/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A question to ask on arrival (v9.0.0, the OnePager's "One assistant",
 * stage 4b). The assistant never moves the view unasked, with one
 * exception: a question the router places on another paper's Citation Graph
 * or Reader that asks to be **taught** (a lecture, a guided read). A lecture
 * lights its graph or its paper as it goes, so it has to be given where it
 * is about (Patrick, 2026-10-27: "lecture me on the references for the DQN
 * paper" was answered off-screen instead). The panel goes there, which
 * remounts it, so the question waits here and the panel that arrives asks
 * it, through the ordinary path, once the view is ready: its graph built,
 * its paper loaded.
 *
 * **Skylab's hand-off waits here too** (2026-12-27): Continue in Skylab
 * opens a notebook and leaves Nova's task for it, asked by the panel beside
 * the notebook once its file is on screen. A Skylab tag names a file, not a
 * thread, so it matches by its path.
 *
 * **So does an edited question** (2026-12-29), on its way back to the view
 * its tag names. The chat is cut at it only once it arrives (`cut`), so a
 * view that never opens costs the reader nothing they had.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { PdfPlace, TurnTag } from '../api'
import { sameTag } from '../store/chats'

/** How long a question waits for its view, ms: a graph can take a while to
 *  build, but a question asked long ago must not go out unexpectedly. */
const PENDING_LIFE = 90_000

/** A question to ask on arrival, and what goes with it. */
export interface Arrival {
  question: string
  /** Where it was sent from, for its "Ask from … instead". */
  placedFrom?: TurnTag | 'general'
  /** A highlight it quotes: its places, boxed figures and labels. */
  passage?: { places?: PdfPlace[]; figures?: string[]; labels?: string[] }
  /** The turn it takes the place of, and how many turns the chat held then:
   *  a chat that has grown since has moved on, and keeps its turns. */
  cut?: { index: number; turns: number }
}

/** The question waiting for its view, if any. */
let pending: { chatKey: string; tag: TurnTag; arrival: Arrival; at: number } | null = null

/**
 * Leave a question to be asked when its view is on screen.
 *
 * @param chatKey The chat it is asked in.
 * @param tag The view it is for.
 * @param arrival The question, and what goes with it.
 */
export function askOnArrival(chatKey: string, tag: TurnTag, arrival: Arrival): void {
  pending = { chatKey, tag, arrival, at: Date.now() }
}

/**
 * Take the waiting question if this is its chat and its view, once.
 *
 * @param chatKey The chat on screen.
 * @param tag The view on screen, when it is a paper's.
 * @returns The question, or null when none waits for here.
 */
export function takeArrival(chatKey: string, tag: TurnTag | undefined): Arrival | null {
  if (!pending || !tag) return null
  if (Date.now() - pending.at > PENDING_LIFE) {
    pending = null
    return null
  }
  if (pending.chatKey !== chatKey || !sameTag(pending.tag, tag)) return null
  const { arrival } = pending
  pending = null
  return arrival
}
