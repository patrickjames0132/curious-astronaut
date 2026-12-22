/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Chats own the conversation; views lend it context (v9.0.0, the OnePager's
 * "One assistant", stage 2a). An exploration is a set of papers and several
 * chats: a **chat** is a thread with no paper (`identity: null`), its
 * transcript keyed by its own id, and a **paper thread** is a view (its
 * cards, Citation Graph, course, Reader, reviews) with no conversation of its
 * own. Every view's docked assistant talks in the **dock's chat**: the chat
 * you were last in (`ExplorationRecord.chatId`).
 *
 * Each question is **tagged** with where it was asked (`TurnTag`): General,
 * or a paper and its tool, so a chat that crosses papers still reads on its
 * own. Until v9.0.0 each paper thread held a chat per tool instead (v8.25.0:
 * the Citation Graph's, the Knowledge Graph's, the Reader's), which is what
 * this module used to address.
 *
 * Pure functions over the slices' shapes; type imports only, so any slice
 * can use them without closing an import cycle.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { ChatMsg, TagPaper, TurnTag, TurnTool } from '../api'
import type { ExplorationRecord, ThreadRecord } from './explorations'
import type { TranscriptState } from './transcript'

/** Each tool a question can be asked from, as its card on the paper's home
 *  says it, for a tag's label. */
export const TURN_TOOL_NAMES: Record<TurnTool, string> = {
  graph: 'Citation Graph',
  knowledge: 'Knowledge Graph',
  reader: 'Reader',
}

/** Between a paper's title and its tool's name in a tag's label. */
const LABEL_SEPARATOR = ' › '

/**
 * Whether a thread is a chat (it holds a conversation) rather than a paper.
 *
 * @param thread The thread.
 * @returns True for a thread with no paper.
 */
export function isChat(thread: Pick<ThreadRecord, 'identity'>): boolean {
  return !thread.identity
}

/**
 * The chat an exploration's docks talk in: the chat you were last in, else
 * its first. Empty when it has none: a chat used only to find a paper goes
 * once the paper opens (`searchOnly`), and the dock offers Start chatting.
 *
 * @param record The exploration.
 * @returns The chat's id, its transcript key, or `''`.
 */
export function dockChatId(record: Pick<ExplorationRecord, 'threads' | 'chatId'>): string {
  const chats = record.threads.filter(isChat)
  return chats.find((thread) => thread.id === record.chatId)?.id ?? chats[0]?.id ?? ''
}

/**
 * The conversation on screen: the active chat, or with a paper open, the
 * dock's chat beside it. In a library source's space (v9.31.0) it's always
 * the dock's: the viewer is its view, its chats are only ever switched in
 * the dock's picker, and the thread it opened on stays the active one. So
 * it is while Skylab stands in front (`inFront`, Skylab stage 5's review):
 * a chat full screen underneath stays the active thread, and the dock's
 * picker has to be what switches the panel's chat, or it locks.
 *
 * @param record The exploration.
 * @param inFront A full-page view stands in front of the workspace.
 * @returns The chat's id.
 */
export function chatOnScreen(
  record: Pick<ExplorationRecord, 'threads' | 'chatId' | 'activeThreadId' | 'library'>,
  inFront = false,
): string {
  if (record.library || inFront) return dockChatId(record)
  const active = record.threads.find((thread) => thread.id === record.activeThreadId)
  return active && isChat(active) ? active.id : dockChatId(record)
}

/**
 * The turns a chat holds: what this sitting has written, else what was saved.
 *
 * @param transcript The transcript slice.
 * @param thread The chat.
 * @returns Its turns.
 */
export function chatTurns(
  transcript: Pick<TranscriptState, 'byKey'>,
  thread: ThreadRecord,
): ChatMsg[] {
  return transcript.byKey[thread.id]?.chat ?? thread.data.chat
}

/**
 * Whether a chat offers Delete (v9.3.0): always while another chat or any
 * paper remains (since 2026-12-18 an exploration can hold no chats, so the
 * last one goes for good beside a paper). In an exploration that is nothing
 * but its one chat, deleting starts it over as an empty one, so it offers
 * Delete only once it holds a conversation (Patrick).
 *
 * @param transcript The transcript slice.
 * @param record The exploration.
 * @param thread The chat.
 * @returns True when its Delete should show.
 */
export function chatDeletable(
  transcript: Pick<TranscriptState, 'byKey'>,
  record: Pick<ExplorationRecord, 'threads'>,
  thread: ThreadRecord,
): boolean {
  return record.threads.length > 1 || chatTurns(transcript, thread).length > 0
}

/**
 * Whether a chat was only ever used to find a paper (Patrick, 2026-12-18):
 * nothing in it but `@` searches (`ChatMsg.searched`) and their results, or
 * nothing at all, with nothing running. Opening a paper from one drops it
 * (`workspace.seedPaper`), so the landing chat and the rail's Papers ＋
 * don't leave a `New chat` behind every paper; an exploration can hold no
 * chats, as it can hold no papers. A question for Nova keeps it.
 *
 * @param transcript The transcript slice.
 * @param thread The thread.
 * @returns True for a chat holding nothing worth keeping.
 */
export function searchOnly(
  transcript: Pick<TranscriptState, 'byKey'>,
  thread: ThreadRecord,
): boolean {
  if (!isChat(thread) || transcript.byKey[thread.id]?.running.length) return false
  return chatTurns(transcript, thread).every((turn) => turn.role !== 'user' || !!turn.searched)
}

/** A chat another chat can reference. */
export interface ChatEntry {
  key: string
  thread: ThreadRecord
  label: string
}

/**
 * Every chat in an exploration, in thread order. Titles are unique in an
 * exploration (`uniqueTitle`), so a chat's title is its label.
 *
 * @param record The exploration.
 * @returns The chats.
 */
export function explorationChats(record: ExplorationRecord): ChatEntry[] {
  return record.threads
    .filter(isChat)
    .map((thread) => ({ key: thread.id, thread, label: thread.title }))
}

/**
 * Whether a message mentions a chat.
 *
 * @param message The message as typed.
 * @param chat The chat.
 * @returns True when the message carries its `@thread[…]` mention.
 */
export function mentionsChat(message: string, chat: ChatEntry): boolean {
  return message.includes(`@thread[${chat.label}]`)
}

/** A tag naming one place a transcript shows: a paper's view, (v9.21.0) a
 *  file in Skylab, or (v9.31.0) a source in the library's viewer. */
export type PaperTag = TurnTag & { tool: TurnTool | 'skylab' | 'library' }

/**
 * A place's tool as the label names it: the paper's tool, Skylab, or the
 * Library.
 *
 * @param tool The place's tool.
 * @returns Its name.
 */
export function placeToolName(tool: TurnTool | 'skylab' | 'library'): string {
  if (tool === 'skylab') return 'Skylab'
  if (tool === 'library') return 'Library'
  return TURN_TOOL_NAMES[tool]
}

/**
 * A place's tool as the label names it, a library source's Knowledge Graph
 * by its own name (2026-12-22).
 *
 * @param place The place.
 * @returns Its name.
 */
function placeName(place: PaperTag): string {
  return place.sourceTool === 'knowledge' ? TURN_TOOL_NAMES.knowledge : placeToolName(place.tool)
}

/**
 * The tag for a question asked beside a library source (v9.31.0, the
 * library's viewer; since 2026-12-22 its home, Reader and Knowledge Graph).
 * It names a source, not a paper: its thread id is empty, and a click opens
 * the source again (`assistant/useTurnTags`).
 *
 * @param source The source: its id and title.
 * @param source.id Its id.
 * @param source.title Its title.
 * @param tool The source's tool it was asked in: `knowledge` marks a course
 *   question (`sourceTool`); anything else is its home or Reader.
 * @returns The tag.
 */
export function libraryTag(source: { id: string; title: string }, tool?: TurnTool): TurnTag {
  return {
    threadId: '',
    title: source.title,
    tool: 'library',
    sourceId: source.id,
    ...(tool === 'knowledge' && { sourceTool: 'knowledge' as const }),
  }
}

/**
 * The tag for a question asked in Skylab, beside a note or notebook
 * (v9.21.0). It names a file, not a paper: its thread id is empty, and a
 * click opens Skylab at the file (`assistant/useTurnTags`).
 *
 * @param path The file's workspace-relative path.
 * @returns The tag, titled with the file's name.
 */
export function skylabTag(path: string): TurnTag {
  const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.(md|ipynb)$/i, '')
  return { threadId: '', title: name, tool: 'skylab', path }
}

/**
 * Where a question reads as asked: its tag, except that a bridge question
 * reads as General (Patrick, 2026-10-30). It was its own place, its tag the
 * papers' titles each linked, but no view holds a bridge question, and the
 * papers it is about are in its answer already, cited `[n]` like any
 * search's. The tag itself is kept: it is what asks the question again
 * across those papers (`askAt`).
 *
 * @param tag The tag; absent means General.
 * @returns The place to show, or undefined for General.
 */
export function shownPlace(tag: TurnTag | undefined): PaperTag | undefined {
  return tag && tag.tool !== 'across' ? { ...tag, tool: tag.tool } : undefined
}

/**
 * A tag's label: `General`, or the paper and the tool it was asked from,
 * e.g. `Attention Is All You Need › Reader`. A bridge question reads as
 * General (`shownPlace`). A paper's title is read off its thread, so a
 * rename follows; a paper deleted since keeps the title the tag was stamped
 * with.
 *
 * @param record The exploration, for the paper's current title.
 * @param tag The tag; absent means General.
 * @returns The label.
 */
export function tagLabel(
  record: Pick<ExplorationRecord, 'threads'> | undefined,
  tag?: TurnTag,
): string {
  const place = shownPlace(tag)
  if (!place) return 'General'
  const title = record?.threads.find((thread) => thread.id === place.threadId)?.title ?? place.title
  return `${title}${LABEL_SEPARATOR}${placeName(place)}`
}

/**
 * Where a question was asked, as words for a sentence, the tooltips' way of
 * saying a tag: `the Citation Graph of Attention Is All You Need`, `the
 * Knowledge Graph of …`, `… in the Reader`. Null for General, which each
 * sentence words its own way ("a general question").
 *
 * @param record The exploration, for the paper's current title.
 * @param tag The tag; absent means General.
 * @returns The phrase, or null for General.
 */
export function placePhrase(
  record: Pick<ExplorationRecord, 'threads'> | undefined,
  tag?: TurnTag,
): string | null {
  const place = shownPlace(tag)
  if (!place) return null
  const title = record?.threads.find((thread) => thread.id === place.threadId)?.title ?? place.title
  if (place.tool === 'skylab') return `${title} in Skylab`
  if (place.tool === 'library')
    return place.sourceTool === 'knowledge'
      ? `the Knowledge Graph of ${title}, in your library`
      : `${title} in your library`
  return place.tool === 'reader'
    ? `${title} in the Reader`
    : `the ${TURN_TOOL_NAMES[place.tool]} of ${title}`
}

/**
 * The papers a tag names: a bridge question's, or the one paper.
 *
 * @param tag The tag.
 * @returns Its papers, as stamped.
 */
export function tagPapers(tag: TurnTag): TagPaper[] {
  // A Skylab question is about a file, not a paper (v9.21.0); a library
  // question about a source (v9.31.0).
  if (tag.tool === 'skylab' || tag.tool === 'library') return []
  return tag.tool === 'across' && tag.papers?.length
    ? tag.papers
    : [{ threadId: tag.threadId, title: tag.title }]
}

/**
 * The tag for a question about several papers at once (v9.0.0, stage 4c).
 *
 * @param threads The paper threads, in the order the question named them.
 * @returns The tag, the first paper heading it.
 */
export function acrossTag(threads: Pick<ThreadRecord, 'id' | 'title'>[]): TurnTag {
  const papers = threads.map((thread) => ({ threadId: thread.id, title: thread.title }))
  return { ...papers[0], tool: 'across', papers }
}

/**
 * The tag for a question asked beside a paper's tool. A library source's
 * thread (2026-12-22) is tagged with its source instead, whichever of its
 * tools it was asked from, as the library's viewer tagged it: a click on it
 * opens the source again, and its questions are told apart by the source.
 * Its id is `source:<id>` (`store/explorations`'s `sourceThreadId`).
 *
 * @param thread The paper thread on screen.
 * @param tool The tool it was asked from.
 * @returns The tag.
 */
export function paperTag(thread: Pick<ThreadRecord, 'id' | 'title'>, tool: TurnTool): TurnTag {
  if (thread.id.startsWith('source:'))
    return libraryTag({ id: thread.id.slice('source:'.length), title: thread.title }, tool)
  return { threadId: thread.id, title: thread.title, tool }
}
