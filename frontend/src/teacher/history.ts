/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Convert the durable transcript into completed model history.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import type { BorrowedThread, ChatMsg, HistoryTurn, ThreadContext } from '../api'
import { mentionedSpaceChats } from '../mentions/spaceChats'
import type { RootState } from '../store'
import { chatTurns, explorationChats, mentionsChat, type ChatEntry } from '../store/chats'
import { selectChatKey } from '../store/transcript'

/** The most of each turn a mentioned chat's history carries. */
const BORROWED_TURN_CHARS = 12000

/** Render one completed turn, including lecture prose.
 * @param message The saved or live transcript turn.
 * @returns Model history, or null for incomplete or empty turns.
 */
export function toHistoryTurn(message: ChatMsg): HistoryTurn | null {
  if (message.failed || message.unfinished) return null
  const content = (
    message.beats?.length
      ? message.beats.map((beat) => `${beat.heading}\n${beat.text}`).join('\n\n')
      : message.text
  )
    .replace(/[ \t]*<<FIG \d+>>\n?/g, '')
    .trim()
  return content ? { role: message.role, content } : null
}

/** Keep completed exchanges together so an abandoned question cannot leak in.
 * @param chat The thread transcript before the new request.
 * @returns Completed conversational history.
 */
export function conversationHistory(chat: ChatMsg[]): HistoryTurn[] {
  const history: HistoryTurn[] = []
  let question: HistoryTurn | null = null
  for (const message of chat) {
    const turn = toHistoryTurn(message)
    if (message.role === 'user') {
      question = turn
      continue
    }
    if (turn) {
      if (question) history.push(question)
      history.push(turn)
    }
    question = null
  }
  return history
}

/**
 * The other chats in the active exploration a message can reference: every
 * chat but the one asking (`store/chats`; since v9.0.0 papers hold none).
 *
 * @param state Current store.
 * @param currentKey The asking chat's key.
 * @returns The chats, in thread order.
 */
export function otherChats(state: RootState, currentKey: string): ChatEntry[] {
  const record = state.explorations.byId[state.explorations.activeId]
  if (!record) return []
  return explorationChats(record).filter((chat) => chat.key !== currentKey)
}

/** Build a sibling index and attach only explicitly mentioned discussions.
 * @param state Current store, read before starting the turn.
 * @param question User message with optional @thread references.
 * @param currentKey The asking chat's key; the chat on screen by default.
 * @returns Labelled sibling context for the request.
 */
export function siblingContext(
  state: RootState,
  question: string,
  currentKey: string = selectChatKey(state),
): ThreadContext[] {
  return otherChats(state, currentKey)
    .map((chat) => {
      const mentioned = mentionsChat(question, chat)
      return {
        title: chat.label,
        summary: chat.thread.summary ?? 'No summary available yet.',
        mentioned,
        history: mentioned
          ? conversationHistory(chatTurns(state.transcript, chat.thread)).map((turn) => ({
              ...turn,
              content: turn.content.slice(0, BORROWED_TURN_CHARS),
            }))
          : undefined,
      }
    })
    .sort((left, right) => Number(right.mentioned) - Number(left.mentioned))
    .slice(0, 40)
}

/**
 * The chats a message mentions, for its `Context from` line.
 *
 * @param state Current store.
 * @param question The message.
 * @param currentKey The asking chat's key.
 * @returns Each one's key (what the link opens) and label.
 */
export function borrowedChats(
  state: RootState,
  question: string,
  currentKey: string,
): { id: string; title: string }[] {
  return otherChats(state, currentKey)
    .filter((chat) => mentionsChat(question, chat))
    .map((chat) => ({ id: chat.key, title: chat.label }))
}

/**
 * Everything a message's chat mentions carry (v9.32.0): every sibling's
 * index entry (`siblingContext`) plus, for each chat from another space it
 * names, its history; and the chats to stamp on the turn, whose chips link
 * there. Async because another space's chat may have to be fetched.
 *
 * @param state Current store, read before starting the turn.
 * @param question User message with optional @thread references.
 * @param currentKey The asking chat's key.
 * @returns The request's thread context and the turn's borrowed chats.
 */
export async function mentionContext(
  state: RootState,
  question: string,
  currentKey: string,
): Promise<{ context: ThreadContext[]; borrowed: BorrowedThread[] }> {
  const others = await mentionedSpaceChats(state, question, state.explorations.activeId)
  return {
    context: [
      ...others.map(({ chat, label, turns }) => ({
        title: label,
        summary: chat.summary ?? 'No summary available yet.',
        mentioned: true,
        history: conversationHistory(turns).map((turn) => ({
          ...turn,
          content: turn.content.slice(0, BORROWED_TURN_CHARS),
        })),
      })),
      ...siblingContext(state, question, currentKey),
    ].slice(0, 40),
    borrowed: [
      ...borrowedChats(state, question, currentKey),
      ...others.map(({ chat, label }) => ({ id: chat.chatId, title: label, space: chat.space })),
    ],
  }
}
