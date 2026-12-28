/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Nova taking a request to implement something into Skylab (the hand-off,
 * 2026-12-27). Asked to implement, code up or reproduce something anywhere
 * but Skylab, Nova offers a **Continue in Skylab** button under its answer,
 * naming a notebook: one already in the folder the question was about, or a
 * new one. Patrick's three choices: Nova **offers**, nothing opens by itself;
 * the chat **moves** with the reader (the same chat, docked beside the
 * notebook, its next question tagged with it); and Nova **starts at once**
 * there, the task asked the moment the notebook is on screen.
 *
 * Two halves live here:
 * - **The home** (`skylabHomeOf`): the folder a question would continue in,
 *   named by its owner as the paper's Skylab card names it, sent with the
 *   question so Nova can list the notebooks already there, and kept on the
 *   offer so the click opens that folder whatever is on screen by then.
 * - **The click** (`requestSkylabHandoff`): a window event the shell
 *   (`App.tsx`) hears, since whether Skylab is open, and at what, is its
 *   state, as `openRequest` asks it to open Skylab at a file.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { SkylabHome, SkylabOffer, TurnTag } from '../api'
import { documentRef } from '../reader/askReader'
import type { RootState } from '../store'
import { threadSourceId } from '../store/explorations'

/**
 * The folder a question asked here would continue in, in Skylab: its
 * library source's, its paper's in this exploration, or the exploration's
 * own for a question about no one paper (General, several papers at once).
 *
 * @param state The store, as the question is asked.
 * @param tag Where the question is asked; undefined for General.
 * @returns The folder's owner, as `/api/skylab/handoff` takes it.
 */
export function skylabHomeOf(state: RootState, tag: TurnTag | undefined): SkylabHome {
  const record = state.explorations.byId[state.explorations.activeId]
  if (!record) return {}
  const exploration = { id: record.id, name: record.title }
  if (tag?.tool === 'library' && tag.sourceId) {
    return { source: { id: tag.sourceId, title: tag.title } }
  }
  const thread = tag?.threadId ? record.threads.find((item) => item.id === tag.threadId) : undefined
  if (!thread) return { exploration }
  const sourceId = threadSourceId(thread)
  if (sourceId) return { source: { id: sourceId, title: thread.title } }
  const paperId = thread.paper?.id ?? thread.data.graph_ref?.seed.id
  if (!paperId) return { exploration }
  const title = thread.paper?.title ?? thread.data.graph_ref?.seed.title ?? thread.title
  return { exploration, paper: { id: paperId, title, ref: documentRef(thread) || paperId } }
}

/** The event the shell listens for; its `detail` is a {@link SkylabHandoff}. */
export const SKYLAB_HANDOFF_EVENT = 'curious-astronaut:skylab-handoff'

/** What a click on Continue in Skylab asks the shell for. */
export interface SkylabHandoff {
  /** Nova's offer, with the home the question was asked from. */
  offer: SkylabOffer
  /** The chat the offer is in, which moves beside the notebook. */
  chatKey: string
}

/**
 * Ask the shell to open Skylab at the offer's notebook, finding or making
 * it, and to ask the offer's task there once it's on screen.
 *
 * @param handoff The offer and its chat.
 */
export function requestSkylabHandoff(handoff: SkylabHandoff): void {
  window.dispatchEvent(new CustomEvent<SkylabHandoff>(SKYLAB_HANDOFF_EVENT, { detail: handoff }))
}

/**
 * The notebook's name as the button shows it: its file name, without the
 * folders below the home or the `.ipynb`.
 *
 * @param notebook The offer's notebook.
 * @returns Its short name.
 */
export function offerName(notebook: string): string {
  return (notebook.split('/').pop() ?? notebook).replace(/\.ipynb$/i, '')
}
