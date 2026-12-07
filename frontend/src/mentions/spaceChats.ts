/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Chats in other spaces, for `@` (v9.32.0, the OnePager's stage 2b). A
 * library source's chats live in its own space (v9.31.0), apart from the
 * rail's explorations, so `@` reaching only the open exploration's chats
 * cut them off from each other. Patrick: both ways — a source's chat can
 * mention an exploration's or another source's, and an exploration's can
 * mention a source's.
 *
 * The list is every saved chat that has been talked in
 * (`GET /api/sessions/chats`), held here and fetched afresh each time the
 * `@` list opens, so a chat saved a moment ago is there. A mention of one
 * reads its last save (autosave keeps it close), or the store's own turns
 * when its exploration is loaded this sitting.
 *
 * Following one, from a question's chip, goes there (Patrick): the shell
 * opens its space, the library's viewer for a source's, with the chat in
 * Nova's panel. Whether a space is open is the shell's state (`App.tsx`),
 * so the ask travels as a window event, as the viewer's own does
 * (`library/viewerRequest`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchSpaceChat, fetchSpaceChats } from '../api'
import type { ChatMsg, ChatSpace, SpaceChat } from '../api'
import type { RootState } from '../store'
import { SPACE_SEPARATOR, threadLabel, type MentionThread } from './parse'

/** The last list fetched. */
let known: SpaceChat[] = []

/**
 * Fetch the list afresh.
 *
 * @returns Every saved chat talked in, in every space.
 */
export async function refreshSpaceChats(): Promise<SpaceChat[]> {
  known = await fetchSpaceChats()
  return known
}

/**
 * A saved chat as the `@` list offers it.
 *
 * @param chat The chat.
 * @returns Its row.
 */
function asThread(chat: SpaceChat): MentionThread {
  return { id: chat.chatId, title: chat.title, space: chat.space }
}

/**
 * The chats in every space but this one, for its `@` list, and a refresh
 * to call each time the list opens.
 *
 * @param spaceId The open space: the active exploration's id.
 * @returns The other spaces' chats (the most recent space first) and the refresh.
 */
export function useOtherSpaceChats(spaceId: string): {
  threads: MentionThread[]
  refresh: () => void
} {
  const [chats, setChats] = useState<SpaceChat[]>(known)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  const refresh = useCallback(() => {
    void refreshSpaceChats().then((fresh) => {
      if (live.current) setChats(fresh)
    })
  }, [])
  const threads = useMemo(
    () => chats.filter((chat) => chat.space.id !== spaceId).map(asThread),
    [chats, spaceId],
  )
  return { threads, refresh }
}

/** A chat from another space a message mentions, with its turns. */
export interface MentionedSpaceChat {
  chat: SpaceChat
  /** Its mention's words, `Space › Chat`. */
  label: string
  turns: ChatMsg[]
}

/**
 * The other spaces' chats a message mentions, with their turns: the
 * store's when its exploration is loaded this sitting (fresher), else its
 * last save. A mention the list doesn't know (a question resent after a
 * reload) fetches the list once.
 *
 * @param state Current store.
 * @param question The message.
 * @param spaceId The asking chat's space.
 * @returns Them, in the list's order.
 */
export async function mentionedSpaceChats(
  state: RootState,
  question: string,
  spaceId: string,
): Promise<MentionedSpaceChat[]> {
  if (!question.includes('@thread[') || !question.includes(SPACE_SEPARATOR)) return []
  /** The chats from other spaces the message names.
   * @returns Them, from the list as it stands.
   */
  const named = () =>
    known.filter(
      (chat) =>
        chat.space.id !== spaceId && question.includes(`@thread[${threadLabel(asThread(chat))}]`),
    )
  let chats = named()
  if (chats.length === 0) {
    await refreshSpaceChats()
    chats = named()
  }
  return Promise.all(
    chats.map(async (chat) => ({
      chat,
      label: threadLabel(asThread(chat)),
      turns: loadedTurns(state, chat) ?? (await fetchSpaceChat(chat.space.id, chat.chatId)),
    })),
  )
}

/**
 * A chat's turns from the store, when its exploration is loaded: fresher
 * than its last save.
 *
 * @param state Current store.
 * @param chat The chat.
 * @returns Its turns, or undefined when it isn't loaded.
 */
function loadedTurns(state: RootState, chat: SpaceChat): ChatMsg[] | undefined {
  const live = state.transcript.byKey[chat.chatId]?.chat
  if (live) return live
  return state.explorations.byId[chat.space.id]?.threads.find((thread) => thread.id === chat.chatId)
    ?.data.chat
}

/** The event the shell listens for; its `detail` is a {@link ChatOpen}. */
export const CHAT_OPEN_EVENT = 'curious-astronaut:chat-open'

/** A chat in another space to go to. */
export interface ChatOpen {
  space: ChatSpace
  chatId: string
}

/**
 * Ask the shell to open a chat in another space: its exploration, or for a
 * library source's, the viewer, with the chat in Nova's panel.
 *
 * @param space The space.
 * @param chatId The chat.
 */
export function requestChatOpen(space: ChatSpace, chatId: string): void {
  window.dispatchEvent(new CustomEvent<ChatOpen>(CHAT_OPEN_EVENT, { detail: { space, chatId } }))
}
