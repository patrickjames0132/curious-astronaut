/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Exploration ownership and atomic thread navigation.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { createAction, createSlice, nanoid } from '@reduxjs/toolkit'
import type { PayloadAction } from '@reduxjs/toolkit'
import type {
  AnswerFigure,
  Breakdown,
  ContentsPart,
  KnowledgeChild,
  LessonGrounding,
  PaperDetails,
  Provider,
  SearchOptions,
  SessionData,
} from '../api'
import {
  isCurrentMap,
  withChildren,
  withContents,
  withSwitched,
  withSynthesis,
  withBreakdownAgain,
  withRestored,
  withPrerequisite,
  withoutItems,
  withForgotten,
  withUnhidden,
  withKnown,
  withLevels,
  withHiddenChange,
  type BreakdownBy,
  type HiddenBatch,
  type HiddenChange,
  type KnowledgeMap,
  type KnowledgeNode,
  type LessonWriter,
} from '../knowledge/model'
import type { VisualChat } from '../visuals/jobs'
import type { WorkspaceState } from './workspace'
import { DEFAULT_LAYOUT } from './layout'

/**
 * Which surface a paper thread shows: its card home, or one of the tools the
 * cards open. General has no seed, so it has no cards and no tool.
 */
export type ThreadTool = 'cards' | 'graph' | 'knowledge' | 'reader' | 'reviews' | 'frontier'

/** How the Reader shows a paper: its HTML render's text, or its PDF. */
export type ReaderView = 'text' | 'pdf'

/** A way back (`ThreadRecord.returnTo`). */
export interface ReturnTo {
  /** The tool it goes back to. */
  tool: ThreadTool
  /** The tool it was set for, and shows over. */
  from: ThreadTool
  /** The thread that tool is another's (2027-01-01): a lesson's figure from
   *  a library book, or from another paper. Absent for the thread's own. */
  threadId?: string
}

/** A place in the Reader (v8.44.0): the section or page at the top of the
 *  pane (its `data-section-id`) and how far into it, as a fraction of its
 *  height, so the place holds when images load or pages rescale. */
export interface ReaderPlace {
  view: ReaderView
  at: string
  fraction: number
}

export interface ThreadRecord {
  id: string
  title: string
  identity: string | null
  data: SessionData
  workspace?: WorkspaceState
  summary?: string
  summarizedThrough?: number
  origin?: string
  /**
   * The tool last used in this paper thread, so a reload or a rail click
   * reopens it (a second rail click goes up to the cards: `openThread`). Absent
   * on threads saved before the card home (v8.13.0): those were always on
   * their graph, so `threadTool` reads absence as `'graph'`.
   */
  tool?: ThreadTool
  /** The seed's hydrated details, for the card home's header. Fetched once. */
  paper?: PaperDetails
  /** How the Reader shows the paper (v8.40.0): its text, or its PDF. Absent
   *  means the text, when there is one; a paper with no HTML render shows
   *  its PDF regardless. */
  readerView?: ReaderView
  /** Where the reader was in the Reader (v8.44.0), so it reopens there. */
  readerPlace?: ReaderPlace
  /**
   * A tool to come back to (v8.44.0): set when the Reader opens a concept's
   * lesson in the Knowledge Graph, so the Knowledge Graph offers the way back
   * to the paper. It lasts only while the thread stays on `from`.
   */
  returnTo?: ReturnTo
  /** The knowledge network's course (v8.14.0), once its card has been opened. */
  knowledge?: KnowledgeMap
  /** A chat's choices for how Nova answers it, saved with it (`ChatChoices`). */
  choices?: ChatChoices
}

/**
 * What a chat chose for how Nova answers it, saved with the chat (Patrick,
 * 2026-12-24): each lasts as long as the chat, through view and exploration
 * switches and a reload. They used to live in the chat panel's state, the
 * model in the transcript's: the panel's reset whenever it remounted, and
 * none survived a reload, so the next answer could run on another model or
 * cite a source left out, without a word. What only changes the view (the
 * "Showing" filter, `assistant/TagFilter`) is left to the sitting. Absent,
 * each is its default.
 */
export interface ChatChoices {
  /** The model picked for it, `provider:model` (`teacher/ModelPicker`). */
  model?: string
  /** The exploration's sources unchecked in its 📚 Sources
   *  (`teacher/useSourceScope`): by exclusion, so one added later is in. */
  excludedSources?: string[]
  /** Its ▽ Paper filters (`search/SearchControls`). */
  paperFilters?: SearchOptions
}

/**
 * Find a thread anywhere, by id — knowledge updates land on the thread that
 * asked, even after the reader has moved to another one.
 *
 * @param state Exploration state.
 * @param threadId The thread.
 * @returns The thread and its exploration, or undefined.
 */
function findThread(
  state: ExplorationsState,
  threadId: string,
): { record: ExplorationRecord; thread: ThreadRecord } | undefined {
  for (const record of Object.values(state.byId)) {
    const thread = record.threads.find((item) => item.id === threadId)
    if (thread) return { record, thread }
  }
  return undefined
}

/** No choices made: one object, so a selector's answer is stable. */
const NO_CHOICES: ChatChoices = {}

/**
 * A chat's saved choices, in whichever exploration holds it.
 *
 * @param state Exploration state.
 * @param chatId The chat.
 * @returns Its choices, empty when it has made none.
 */
export function chatChoices(state: ExplorationsState, chatId: string): ChatChoices {
  return findThread(state, chatId)?.thread.choices ?? NO_CHOICES
}

/**
 * An item with its lesson taken off it, and all that came with the lesson.
 * Its visual stays: it is the reader's, kept until they make another.
 *
 * @param node The item.
 * @returns The item, unwritten.
 */
function withoutLesson(node: KnowledgeNode): KnowledgeNode {
  const {
    lesson: _lesson,
    fitFor: _fitFor,
    images: _images,
    grounding: _grounding,
    summary: _summary,
    ...rest
  } = node
  return rest
}

/**
 * Apply a change to a thread's course and mark the exploration for autosave.
 *
 * @param state Exploration state.
 * @param threadId The thread.
 * @param change Returns the new tree from the old one.
 */
function updateKnowledge(
  state: ExplorationsState,
  threadId: string,
  change: (map: KnowledgeMap) => KnowledgeMap,
): void {
  const found = findThread(state, threadId)
  if (!isCurrentMap(found?.thread.knowledge)) return
  found.thread.knowledge = change(found.thread.knowledge)
  found.record.revision++
}
export interface ExplorationRecord {
  id: string
  title: string
  /**
   * Its threads: chats, papers' and (v10.7.0) library sources'. A source is
   * in an exploration the way a paper is, by having a thread there
   * (identity `source:<id>`), so `explorationSourceIds` reads them off this.
   */
  threads: ThreadRecord[]
  activeThreadId: string
  /**
   * The dock's chat (v9.0.0): the chat last in, which every view's docked
   * assistant talks in. Absent or stale, the first chat (`store/chats`'s
   * `dockChatId`).
   */
  chatId?: string
  revision: number
}
export interface ExplorationsState {
  activeId: string
  byId: Record<string, ExplorationRecord>
  /**
   * A full-page view (Skylab) stands in front of the workspace: Nova's panel
   * talks in the dock's chat even when the thread underneath is a chat shown
   * full screen, so its chat picker switches it (`store/chats`'s
   * `chatOnScreen`). Never saved: it's the shell's, set by `App`.
   */
  viewInFront?: boolean
}

/** Start an exploration with its permanent General thread.
 * @param id Optional stable saved-row id.
 * @returns Empty exploration.
 */
export function newExploration(id = nanoid()): ExplorationRecord {
  const threadId = nanoid()
  return {
    id,
    title: 'Untitled exploration',
    activeThreadId: threadId,
    chatId: threadId,
    revision: 0,
    threads: [
      // Named from its first question, like every chat since v8.31.0. An
      // exploration saved before keeps its `General`.
      {
        id: threadId,
        title: NEW_CHAT_TITLE,
        identity: null,
        data: { chat: [], layout: DEFAULT_LAYOUT },
      },
    ],
  }
}

/** What a library source's thread is known by (2026-12-22): its identity,
 *  the ref the Reader's routes read a source by. */
const SOURCE_PREFIX = 'source:'

/**
 * The identity of a library source's thread: `source:<id>`, the ref the
 * Reader's routes read it by. Until v10.7.0 it was the thread's id too, a
 * source then having one thread, in its own space; a space's thread keeps
 * that id, and one added to an exploration since has an id of its own
 * (`newSourceThread`), since two explorations can hold the same source.
 *
 * @param sourceId The source's id.
 * @returns `source:<id>`.
 */
export function sourceIdentity(sourceId: string): string {
  return `${SOURCE_PREFIX}${sourceId}`
}

/**
 * Whether a thread id is a library source's thread, by id alone: `source:<id>`
 * (a space's, from before v10.7.0) or `source:<id>#…`.
 *
 * @param threadId The thread's id.
 * @param sourceId The source's id.
 * @returns True when it is that source's.
 */
export function isSourceThreadId(threadId: string, sourceId: string): boolean {
  const identity = sourceIdentity(sourceId)
  return threadId === identity || threadId.startsWith(`${identity}#`)
}

/**
 * A library source's thread in an exploration (v10.7.0), when it holds it.
 *
 * @param record The exploration.
 * @param sourceId The source's id.
 * @returns The thread, or undefined.
 */
export function sourceThreadOf(
  record: ExplorationRecord | undefined,
  sourceId: string,
): ThreadRecord | undefined {
  return record?.threads.find((thread) => thread.identity === sourceIdentity(sourceId))
}

/**
 * The library source a thread is about, when it is a source's thread
 * rather than a paper's or a chat.
 *
 * @param thread The thread.
 * @returns The source's id, or null.
 */
export function threadSourceId(thread: Pick<ThreadRecord, 'identity'> | undefined): string | null {
  const identity = thread?.identity
  return identity?.startsWith(SOURCE_PREFIX) ? identity.slice(SOURCE_PREFIX.length) : null
}

/**
 * The library sources an exploration holds (v10.7.0): one per source
 * thread, in thread order (the order they were added).
 *
 * @param record The exploration.
 * @returns Their ids.
 */
export function explorationSourceIds(record: ExplorationRecord | undefined): string[] {
  return (record?.threads ?? []).flatMap((thread) => {
    const sourceId = threadSourceId(thread)
    return sourceId ? [sourceId] : []
  })
}

/**
 * A library source's new thread in an exploration: the one its card home,
 * its Reader and its Knowledge Graph work on (2026-12-22), as a paper
 * thread is the paper's. It's never the exploration's active thread (a
 * chat or a paper is): the source's home stands in front of the shell.
 *
 * @param source The source: its id and title.
 * @param id The thread's id: its own by default, `source:<id>#…`, so two
 *   explorations' never collide; a space's from before keeps `source:<id>`.
 * @returns The thread, on its home.
 */
export function newSourceThread(
  source: { id: string; title: string },
  id = `${sourceIdentity(source.id)}#${nanoid(8)}`,
): ThreadRecord {
  return {
    id,
    title: source.title,
    identity: sourceIdentity(source.id),
    data: { chat: [], layout: DEFAULT_LAYOUT },
    tool: 'cards',
    readerView: 'pdf',
  }
}

/**
 * Read a library source's space from before v10.7.0 as an ordinary
 * exploration holding that source. A space was marked `library:
 * {sourceId}` and, since 2026-12-22, held the source's thread; one saved
 * before then gets the thread now, titled as the space was (after the
 * source). The mark goes either way: the exploration is listed in the rail
 * like any other (the server cleared its `source_id` column).
 *
 * @param record An exploration as saved.
 * @returns It, as an exploration holding its source.
 */
export function withSourceThread(record: ExplorationRecord): ExplorationRecord {
  const { library, ...rest } = record as ExplorationRecord & {
    library?: { sourceId?: unknown; sourceIds?: unknown }
  }
  if (!library) return record
  const ids = [
    ...(typeof library.sourceId === 'string' ? [library.sourceId] : []),
    ...(Array.isArray(library.sourceIds)
      ? library.sourceIds.filter((each): each is string => typeof each === 'string')
      : []),
  ]
  const missing = [...new Set(ids)].filter(
    (sourceId) => !rest.threads.some((thread) => threadSourceId(thread) === sourceId),
  )
  return {
    ...rest,
    threads: [
      ...rest.threads,
      // The id a space's thread had (`source:<id>`): one space held each source.
      ...missing.map((sourceId) =>
        newSourceThread({ id: sourceId, title: rest.title }, sourceIdentity(sourceId)),
      ),
    ],
  }
}

/**
 * Take a library source's thread out of an exploration, keeping a chat in
 * it: one that held nothing else gets a fresh `New chat`.
 *
 * @param record The exploration (draft).
 * @param sourceId The source's id.
 * @returns True when it held the source.
 */
function dropSourceThread(record: ExplorationRecord, sourceId: string): boolean {
  const id = sourceThreadOf(record, sourceId)?.id
  if (!id) return false
  record.threads = record.threads.filter((thread) => thread.id !== id)
  if (!record.threads.length) {
    const fresh = newExploration().threads[0]
    record.threads.push(fresh)
    record.chatId = fresh.id
  }
  if (record.activeThreadId === id) record.activeThreadId = record.threads[0].id
  if (record.chatId === id) delete record.chatId
  record.revision++
  return true
}

/** What a new General chat is called until its first question names it
 *  (v8.31.0; `shell/useExplorations` titles it). */
export const NEW_CHAT_TITLE = 'New chat'

/** What the first chat was called before v8.31.0. An old exploration's
 *  `General` is named from its conversation after its next exchange (v9.3.0,
 *  Patrick): not on opening, which would rewrite a save nobody touched. */
export const LEGACY_CHAT_TITLE = 'General'

/**
 * Whether a General chat still wears the placeholder title, numbered or not,
 * so its first question should name it.
 *
 * @param thread The thread.
 * @returns True for a General chat titled `New chat` or `New chat (n)`.
 */
export function awaitsTitle(thread: Pick<ThreadRecord, 'title' | 'identity'>): boolean {
  return !thread.identity && /^New chat( \(\d+\))?$/.test(thread.title)
}

/**
 * Whether a chat still wears the pre-v8.31.0 `General` title.
 *
 * @param thread The thread.
 * @returns True for a General chat titled `General`.
 */
export function legacyTitled(thread: Pick<ThreadRecord, 'title' | 'identity'>): boolean {
  return !thread.identity && thread.title === LEGACY_CHAT_TITLE
}

/**
 * A title no other thread in the exploration wears (v8.31.0). Chats are named
 * by title wherever they are referenced — the `@` list, a sent
 * `@thread[Title]`, the sibling index — so two General chats called alike
 * would be one chat to all of them. A clash gets the next free ` (n)`.
 *
 * @param threads The exploration's threads.
 * @param title The title wanted.
 * @param exceptId The thread being named, whose own title doesn't clash.
 * @returns The title, or it numbered.
 */
export function uniqueTitle(threads: ThreadRecord[], title: string, exceptId?: string): string {
  const taken = new Set(
    threads.filter((thread) => thread.id !== exceptId).map((thread) => thread.title),
  )
  if (!taken.has(title)) return title
  let count = 2
  while (taken.has(`${title} (${count})`)) count++
  return `${title} (${count})`
}

/** The surface a thread shows, or null for General (which has no cards).
 * @param thread The thread, if any.
 * @returns Its current tool.
 */
export function threadTool(thread: ThreadRecord | undefined): ThreadTool | null {
  if (!thread?.identity) return null
  return thread.tool ?? 'graph'
}

export const explorationOpened = createAction<ExplorationRecord>('explorations/opened')
/** An exploration held in memory without becoming the active one: a library
 *  source's space, whose home is shown in front of another (2026-12-22). */
export const explorationLoaded = createAction<ExplorationRecord>('explorations/loaded')

/** A Skylab file or folder was renamed or moved (v9.21.0): the questions
 *  asked beside it, or beside anything under it, follow it. */
export const skylabPathMoved = createAction<{ from: string; to: string }>(
  'explorations/skylabPathMoved',
)

/**
 * Point the Skylab tags in some chat turns at a moved file's new path, in
 * place (immer drafts): where each was asked, and where it was sent from.
 *
 * @param turns The turns.
 * @param from Where the file or folder was.
 * @param to Where it is now.
 */
export function retagSkylab(
  turns: {
    tag?: { tool?: string; path?: string }
    placedFrom?: { tool?: string; path?: string } | 'general'
  }[],
  from: string,
  to: string,
): void {
  for (const turn of turns) {
    for (const tag of [turn.tag, turn.placedFrom]) {
      if (!tag || tag === 'general' || tag.tool !== 'skylab' || !tag.path) continue
      if (tag.path === from) tag.path = to
      else if (tag.path.startsWith(`${from}/`)) tag.path = `${to}${tag.path.slice(from.length)}`
    }
  }
}
export const threadActivated = createAction<{
  explorationId: string
  thread: ThreadRecord
  outgoingId: string
  outgoing: WorkspaceState
  requestId?: string
}>('explorations/threadActivated')
/**
 * The key of the chat the store starts with, before any exploration opens:
 * the first exploration's General chat, and its conversation in
 * `store/transcript`. Minted per page load, never a fixed word. Thread ids
 * are saved, so a fixed boot key was saved too, by whichever exploration
 * started in that chat; reopened after a reload, its turns met the new boot
 * conversation already holding the key and were never seeded, and the next
 * autosave wrote that empty conversation over them (v9.59.1).
 */
export const FIRST_CHAT_KEY = nanoid()

const first = newExploration()
first.threads[0].id = FIRST_CHAT_KEY
first.activeThreadId = FIRST_CHAT_KEY
first.chatId = FIRST_CHAT_KEY
const initialState: ExplorationsState = { activeId: first.id, byId: { [first.id]: first } }
const slice = createSlice({
  name: 'explorations',
  initialState,
  reducers: {
    /** A full-page view (Skylab) opened in front of the workspace, or closed.
     * @param state Exploration state.
     * @param action Whether one stands in front now.
     */
    viewInFrontSet(state, action: PayloadAction<boolean>) {
      state.viewInFront = action.payload
    },
    /** Add library sources to an exploration (v10.7.0, the Library modal
     * picking for it): a thread each, after its others, for one it doesn't
     * hold yet. The thread is never made active (its home stands in front).
     * @param state Exploration state.
     * @param action The exploration (the active one when absent) and the
     *        sources, id and title.
     */
    sourcesAdded(
      state,
      action: PayloadAction<{ explorationId?: string; sources: { id: string; title: string }[] }>,
    ) {
      const record = state.byId[action.payload.explorationId ?? state.activeId]
      if (!record) return
      for (const source of action.payload.sources) {
        if (sourceThreadOf(record, source.id)) continue
        record.threads.push(newSourceThread(source))
        record.revision++
      }
    },
    /** Take a library source out of one exploration (v10.7.0, its row's
     * ⋮ → Remove, or the Library's ✕ when picking): the source stays in the
     * library.
     * @param state Exploration state.
     * @param action The exploration and the source.
     */
    sourceLeft(state, action: PayloadAction<{ explorationId: string; sourceId: string }>) {
      const record = state.byId[action.payload.explorationId]
      if (record) dropSourceThread(record, action.payload.sourceId)
    },
    /** A source removed from the library (v10.7.0) leaves every exploration
     * in memory holding it; the server takes it out of the saved ones.
     * @param state Exploration state.
     * @param action The source's id.
     */
    librarySourceForgotten(state, action: PayloadAction<string>) {
      for (const record of Object.values(state.byId)) dropSourceThread(record, action.payload)
    },
    /** Remove a thread. A General chat goes only while another thread
     * remains (since 2026-12-18 a paper is enough: an exploration can hold
     * no chats). Deleting an exploration's only thread adds its replacement
     * first (`deleteThread`).
     * @param state Exploration state.
     * @param action Thread id to remove.
     */
    threadRemoved(state, action: PayloadAction<string>) {
      for (const record of Object.values(state.byId)) {
        const thread = record.threads.find((item) => item.id === action.payload)
        if (!thread) continue
        if (record.threads.length < 2) continue
        record.threads = record.threads.filter((item) => item.id !== thread.id)
        // The dock falls back to the first chat (`dockChatId`).
        if (record.chatId === thread.id) delete record.chatId
        record.revision++
      }
    },
    /** Drop a chat used only to find a paper, once the paper opens
     * (2026-12-18, `chats.searchOnly`), even the exploration's last: unlike
     * `threadRemoved`, nothing takes its place, and the dock offers Start
     * chatting until a chat is started. Never the thread on screen.
     * @param state Exploration state.
     * @param action The chat's id.
     */
    searchChatDropped(state, action: PayloadAction<string>) {
      for (const record of Object.values(state.byId)) {
        const thread = record.threads.find((item) => item.id === action.payload)
        if (!thread || thread.identity || record.activeThreadId === thread.id) continue
        record.threads = record.threads.filter((item) => item.id !== thread.id)
        if (record.chatId === thread.id) delete record.chatId
        record.revision++
      }
    },
    /** Start another General chat in the active exploration (v8.31.0), after
     * the General chats already there, so they stay together at the top of
     * the rail. Titled `New chat` until its first question names it.
     * @param state Exploration state.
     * @param action The new thread's id (made by `prepare`).
     */
    generalChatAdded: {
      reducer(state, action: PayloadAction<string>) {
        const record = state.byId[state.activeId]
        if (!record) return
        let after = -1
        record.threads.forEach((thread, index) => {
          if (!thread.identity) after = index
        })
        record.threads.splice(after + 1, 0, {
          id: action.payload,
          title: uniqueTitle(record.threads, NEW_CHAT_TITLE),
          identity: null,
          data: { chat: [], layout: DEFAULT_LAYOUT },
        })
        record.revision++
      },
      prepare: () => ({ payload: nanoid() }),
    },
    /** Put another chat in the dock (v9.0.0): the docked panel's chat picker,
     * which switches conversations without leaving the view. Only a chat of
     * the active exploration can be docked.
     * @param state Exploration state.
     * @param action The chat's id.
     */
    dockChatSet(state, action: PayloadAction<string>) {
      const record = state.byId[state.activeId]
      const chat = record?.threads.find((item) => item.id === action.payload)
      if (!chat || chat.identity || record.chatId === chat.id) return
      record.chatId = chat.id
      record.revision++
    },
    /** Mark an intentional view edit for autosave.
     * @param state Exploration state.
     */
    threadEdited(state) {
      const record = state.byId[state.activeId]
      if (record) record.revision++
    },
    /** Rename without triggering model-generated title churn.
     * @param state Exploration state.
     * @param action Target and new title.
     */
    explorationRenamed(state, action: PayloadAction<{ id: string; title: string }>) {
      const record = state.byId[action.payload.id]
      if (record) {
        record.title = action.payload.title
        record.revision++
      }
    },
    /** Remove local ownership so a pending save cannot resurrect a deletion.
     * @param state Exploration state.
     * @param action Removed id.
     */
    explorationRemoved(state, action: PayloadAction<string>) {
      delete state.byId[action.payload]
    },
    /** Persist a thread's title: a reader's rename, or (v8.31.0) a new
     * General chat named from its first question, which may land after the
     * reader has moved to another exploration. Kept unique (`uniqueTitle`).
     * @param state Exploration state.
     * @param action Thread and title.
     */
    threadRenamed(state, action: PayloadAction<{ id: string; title: string }>) {
      for (const record of Object.values(state.byId)) {
        const thread = record.threads.find((item) => item.id === action.payload.id)
        if (!thread) continue
        thread.title = uniqueTitle(record.threads, action.payload.title, thread.id)
        record.revision++
      }
    },
    /** Switch the active thread between its card home and its tools.
     * @param state Exploration state.
     * @param action The tool to show.
     */
    threadToolSet(state, action: PayloadAction<ThreadTool>) {
      const record = state.byId[state.activeId]
      const thread = record?.threads.find((item) => item.id === record.activeThreadId)
      if (thread?.identity && thread.tool !== action.payload) {
        thread.tool = action.payload
        // A way back lasts only while the thread stays where it was set for.
        if (thread.returnTo && thread.returnTo.from !== action.payload) delete thread.returnTo
        record.revision++
      }
    },
    /** Set or clear a chat's choices (`ChatChoices`): null or absent is the
     * default. Saved with the exploration.
     * @param state Exploration state.
     * @param action The chat, and the choices to change.
     */
    chatChoicesSet(
      state,
      action: PayloadAction<{
        id: string
        choices: { [Key in keyof ChatChoices]?: ChatChoices[Key] | null }
      }>,
    ) {
      const found = findThread(state, action.payload.id)
      if (!found) return
      const choices: ChatChoices = { ...found.thread.choices }
      for (const [key, value] of Object.entries(action.payload.choices) as [
        keyof ChatChoices,
        unknown,
      ][]) {
        if (value === null || value === undefined) delete choices[key]
        else (choices as Record<string, unknown>)[key] = value
      }
      if (Object.keys(choices).length) found.thread.choices = choices
      else delete found.thread.choices
      found.record.revision++
    },
    /** Switch a given thread between its card home and its tools, active or
     * not: a library source's thread, shown in front of the shell.
     * @param state Exploration state.
     * @param action The thread and the tool to show.
     */
    threadToolSetFor(state, action: PayloadAction<{ id: string; tool: ThreadTool }>) {
      const found = findThread(state, action.payload.id)
      const thread = found?.thread
      if (!found || !thread?.identity || thread.tool === action.payload.tool) return
      thread.tool = action.payload.tool
      if (thread.returnTo && thread.returnTo.from !== action.payload.tool) delete thread.returnTo
      found.record.revision++
    },
    /** Offer a way back to a tool from the one about to open (v8.44.0).
     * @param state Exploration state.
     * @param action The thread, and the way back (null to drop it).
     */
    threadReturnSet(
      state,
      action: PayloadAction<{
        id: string
        returnTo: ReturnTo | null
      }>,
    ) {
      for (const record of Object.values(state.byId)) {
        const thread = record.threads.find((item) => item.id === action.payload.id)
        if (!thread) continue
        if (action.payload.returnTo) thread.returnTo = action.payload.returnTo
        else delete thread.returnTo
      }
    },
    /** Remember where the reader was in the Reader (v8.44.0), or forget it,
     * so the Reader opens at the top (v10.27.0, the paper a lesson was read
     * from).
     * @param state Exploration state.
     * @param action The thread and its place, or null.
     */
    threadReaderPlaceSet(state, action: PayloadAction<{ id: string; place: ReaderPlace | null }>) {
      for (const record of Object.values(state.byId)) {
        const thread = record.threads.find((item) => item.id === action.payload.id)
        if (thread) {
          if (action.payload.place) thread.readerPlace = action.payload.place
          else delete thread.readerPlace
          record.revision++
        }
      }
    },
    /** Rest a paper thread on its card home, whether or not it is active.
     * @param state Exploration state.
     * @param action The thread's id.
     */
    threadCardsShown(state, action: PayloadAction<string>) {
      for (const record of Object.values(state.byId)) {
        const thread = record.threads.find((item) => item.id === action.payload)
        if (thread?.identity && thread.tool !== 'cards') {
          thread.tool = 'cards'
          delete thread.returnTo
          record.revision++
        }
      }
    },
    /** The Reader's Text/PDF switch, remembered on the thread (v8.40.0).
     * @param state Exploration state.
     * @param action The thread and its view.
     */
    threadReaderViewSet(state, action: PayloadAction<{ id: string; view: ReaderView }>) {
      for (const record of Object.values(state.byId)) {
        const thread = record.threads.find((item) => item.id === action.payload.id)
        if (thread) {
          thread.readerView = action.payload.view
          record.revision++
        }
      }
    },
    /** Keep the seed's hydrated details for the card home's header.
     * @param state Exploration state.
     * @param action Thread and its paper.
     */
    threadPaperSet(state, action: PayloadAction<{ id: string; paper: PaperDetails }>) {
      for (const record of Object.values(state.byId)) {
        const thread = record.threads.find((item) => item.id === action.payload.id)
        if (thread) {
          thread.paper = action.payload.paper
          record.revision++
        }
      }
    },
    /** Move a paper thread onto another data source **in place** (v8.28.1):
     * switching the provider used to open a twin thread for the same paper,
     * leaving its chats and course behind. The thread keeps its id, title,
     * chats and course; what is provider-specific moves — its identity, its
     * seed reference, the card header's details, and the course's root paper
     * id (lessons resolve the PDF by it, under the thread's provider).
     * @param state Exploration state.
     * @param action The thread and where it now lives.
     */
    threadRebased(
      state,
      action: PayloadAction<{
        threadId: string
        identity: string
        provider: Provider
        graphRef: NonNullable<SessionData['graph_ref']>
        paper?: PaperDetails
      }>,
    ) {
      const found = findThread(state, action.payload.threadId)
      if (!found?.thread.identity) return
      const { thread, record } = found
      thread.identity = action.payload.identity
      thread.data = {
        ...thread.data,
        provider: action.payload.provider,
        graph_ref: action.payload.graphRef,
      }
      if (action.payload.paper) thread.paper = action.payload.paper
      const knowledge = thread.knowledge
      const root = isCurrentMap(knowledge) ? knowledge.nodes[knowledge.rootId] : undefined
      if (root?.paper) root.paper = { ...root.paper, id: action.payload.graphRef.seed.id }
      record.revision++
    },
    /** Keep a graph that finished building after the reader left its thread.
     * @param state Exploration state.
     * @param action The thread, and its workspace with the graph in it.
     */
    threadGraphKept(state, action: PayloadAction<{ threadId: string; workspace: WorkspaceState }>) {
      const found = findThread(state, action.payload.threadId)
      if (!found) return
      found.thread.workspace = action.payload.workspace
      found.record.revision++
    },
    /** Start a thread's course (its first open of the knowledge network).
     * A course saved in an older shape is replaced.
     * @param state Exploration state.
     * @param action The thread and its one-node map.
     */
    knowledgeStarted(state, action: PayloadAction<{ threadId: string; map: KnowledgeMap }>) {
      const found = findThread(state, action.payload.threadId)
      if (!found || isCurrentMap(found.thread.knowledge)) return
      found.thread.knowledge = action.payload.map
      found.record.revision++
    },
    /** Attach an item's prerequisites, as the tutor listed them; with
     * `again`, replace its breakdown with this fresh one (v8.23.0).
     * @param state Exploration state.
     * @param action The thread, the expanded item, its children, and whether it is a redo.
     */
    knowledgeExpanded(
      state,
      action: PayloadAction<{
        threadId: string
        nodeId: string
        children: KnowledgeChild[]
        again?: boolean
        /** Contents were asked for, and the document had none (2026-12-28). */
        noContents?: boolean
      }>,
    ) {
      const { threadId, nodeId, children, again, noContents } = action.payload
      updateKnowledge(state, threadId, (map) => {
        const next = again
          ? withBreakdownAgain(map, nodeId, children)
          : withChildren(map, nodeId, children)
        // The paper's breakdown says how it was made (the switch, 2026-12-28).
        if (nodeId !== map.rootId || next === map) return next
        return { ...next, by: 'concepts', ...(noContents && { hasContents: false }) }
      })
    },
    /** Save the levels the ranker gave a course's concepts (2026-12-30).
     * @param state Exploration state.
     * @param action The thread, and level by concept id.
     */
    knowledgeRanked(
      state,
      action: PayloadAction<{ threadId: string; levels: Record<string, number> }>,
    ) {
      const { threadId, levels } = action.payload
      updateKnowledge(state, threadId, (map) => withLevels(map, levels))
    },
    /** Lay out a document's contents under it (2026-12-27, its first
     * breakdown by contents): the whole tree at once (`withContents`).
     * @param state Exploration state.
     * @param action The thread, the item (the paper), its parts, and whether it is a redo.
     */
    knowledgeContents(
      state,
      action: PayloadAction<{
        threadId: string
        nodeId: string
        parts: ContentsPart[]
        again?: boolean
      }>,
    ) {
      const { threadId, nodeId, parts, again } = action.payload
      updateKnowledge(state, threadId, (map) => {
        const next = withContents(map, nodeId, parts, again)
        return nodeId === map.rootId ? { ...next, by: 'contents', hasContents: true } : next
      })
    },
    /** Switch the paper's breakdown the other way (2026-12-28, the graph
     * controls' Concepts | Contents): the one kept from before, or the
     * breakdown just made that way (`withSwitched`).
     * @param state Exploration state.
     * @param action The thread, the way, and the new breakdown if none was kept.
     */
    knowledgeSwitched(
      state,
      action: PayloadAction<{ threadId: string; by: BreakdownBy; found?: Breakdown }>,
    ) {
      const { threadId, by, found } = action.payload
      updateKnowledge(state, threadId, (map) => withSwitched(map, by, found))
    },
    /** Hang one prerequisite under an item: the concept behind a passage
     * highlighted in its lesson (v8.25.0, the lesson's Expand).
     * @param state Exploration state.
     * @param action The thread, the item, and the concept with why it is needed.
     */
    knowledgePrerequisiteAdded(
      state,
      action: PayloadAction<{ threadId: string; nodeId: string; child: KnowledgeChild }>,
    ) {
      const { threadId, nodeId, child } = action.payload
      updateKnowledge(state, threadId, (map) => withPrerequisite(map, nodeId, child))
    },
    /** Undo a Hide (v9.78.0, the selection bar's Unhide): what it took comes
     * back as it was, and nothing else changes.
     * @param state Exploration state.
     * @param action The thread, and what the Hide took (`hiddenBetween`).
     */
    knowledgeUnhidden(state, action: PayloadAction<{ threadId: string; batch: HiddenBatch }>) {
      const { threadId, batch } = action.payload
      updateKnowledge(state, threadId, (map) => withUnhidden(map, batch))
    },
    /** Change a hidden selection behind the scenes (v9.78.0): check it off,
     * or synthesize it, and keep it hidden (`withHiddenChange`).
     * @param state Exploration state.
     * @param action The thread, what the Hide took, the hidden picks, and the change.
     */
    knowledgeHiddenChanged(
      state,
      action: PayloadAction<{
        threadId: string
        batch: HiddenBatch
        nodeIds: string[]
        change: HiddenChange
      }>,
    ) {
      const { threadId, batch, nodeIds, change } = action.payload
      updateKnowledge(state, threadId, (map) => withHiddenChange(map, batch, nodeIds, change).map)
    },
    /** Bring back an item's deleted prerequisites from its remembered breakdown (v8.23.0).
     * @param state Exploration state.
     * @param action The thread and the item.
     */
    knowledgeRestored(state, action: PayloadAction<{ threadId: string; nodeId: string }>) {
      const { threadId, nodeId } = action.payload
      updateKnowledge(state, threadId, (map) => withRestored(map, nodeId))
    },
    /** Add a synthesis: several concepts synthesized toward an item (v8.23.0).
     * @param state Exploration state.
     * @param action The thread, and the synthesis's name, reason, concepts and target.
     */
    knowledgeSynthesized(
      state,
      action: PayloadAction<{
        threadId: string
        name: string
        why: string
        members: string[]
        toward: string
      }>,
    ) {
      const { threadId, ...synthesis } = action.payload
      updateKnowledge(state, threadId, (map) => withSynthesis(map, synthesis))
    },
    /** Delete items, never the paper, with what only they needed and the
     * syntheses they leave short (v8.23.0).
     * @param state Exploration state.
     * @param action The thread and the items.
     */
    knowledgeDeleted(state, action: PayloadAction<{ threadId: string; nodeIds: string[] }>) {
      const { threadId, nodeIds } = action.payload
      updateKnowledge(state, threadId, (map) => withoutItems(map, nodeIds))
    },
    /** Delete an item for good (v8.26.0): deleted as above, and forgotten,
     * so no restore brings it back.
     * @param state Exploration state.
     * @param action The thread and the item.
     */
    knowledgeForgotten(state, action: PayloadAction<{ threadId: string; nodeId: string }>) {
      const { threadId, nodeId } = action.payload
      updateKnowledge(state, threadId, (map) => withForgotten(map, nodeId))
    },
    /** Keep a finished lesson, so reopening it costs nothing; also how a
     * lesson's rewritten "How it fits in" section lands (v8.23.0). A new
     * lesson lands with its images (v8.24.0) and the library passages it
     * built on (v9.76.0); a rewrite of its closing section keeps both.
     * @param state Exploration state.
     * @param action The thread, the item, the lesson's Markdown, the items its
     *   closing section was written for, its images, its grounding, and its
     *   one-line summary (v9.79.0).
     */
    knowledgeLessonWritten(
      state,
      action: PayloadAction<{
        threadId: string
        nodeId: string
        text: string
        fitFor?: string[]
        images?: AnswerFigure[]
        grounding?: LessonGrounding
        summary?: string
      }>,
    ) {
      const { threadId, nodeId, text, fitFor, images, grounding, summary } = action.payload
      const written = {
        lesson: text,
        ...(fitFor && { fitFor }),
        ...(images && { images }),
        ...(grounding && { grounding }),
        ...(summary && { summary }),
        freshLesson: undefined,
      }
      updateKnowledge(state, threadId, (map) => {
        if (map.nodes[nodeId])
          return { ...map, nodes: { ...map.nodes, [nodeId]: { ...map.nodes[nodeId], ...written } } }
        // One that finished while hidden (v9.78.0) lands on its archived
        // copy, so it comes back with its lesson.
        const archived = map.archive?.[nodeId]
        return archived
          ? { ...map, archive: { ...map.archive, [nodeId]: { ...archived, ...written } } }
          : map
      })
    },
    /** Keep an item's interactive visual (v10.1.0): the version the reader
     * last had on screen, so "Show me" brings it back without asking Nova.
     * @param state Exploration state.
     * @param action The thread, the item, and the visual's module.
     */
    knowledgeVisualKept(
      state,
      action: PayloadAction<{ threadId: string; nodeId: string; source: string }>,
    ) {
      const { threadId, nodeId, source } = action.payload
      updateKnowledge(state, threadId, (map) =>
        map.nodes[nodeId]
          ? { ...map, nodes: { ...map.nodes, [nodeId]: { ...map.nodes[nodeId], visual: source } } }
          : map,
      )
    },
    /** The conversation about an item's visual changed (v10.9.0): keep it on the node.
     * @param state Exploration state.
     * @param action The thread, the item and the conversation with its last versions.
     */
    knowledgeVisualChat(
      state,
      action: PayloadAction<{ threadId: string; nodeId: string; chat: VisualChat }>,
    ) {
      const { threadId, nodeId, chat } = action.payload
      updateKnowledge(state, threadId, (map) =>
        map.nodes[nodeId]
          ? {
              ...map,
              nodes: { ...map.nodes, [nodeId]: { ...map.nodes[nodeId], visualChat: chat } },
            }
          : map,
      )
    },
    /** Check an item off as known, or un-check it.
     * @param state Exploration state.
     * @param action The thread and the item.
     */
    knowledgeKnownToggled(state, action: PayloadAction<{ threadId: string; nodeId: string }>) {
      const { threadId, nodeId } = action.payload
      updateKnowledge(state, threadId, (map) => ({
        ...map,
        known: map.known.includes(nodeId)
          ? map.known.filter((other) => other !== nodeId)
          : [...map.known, nodeId],
      }))
    },
    /** Mark several items known, or not known, at once (the selection, v8.17.0).
     * @param state Exploration state.
     * @param action The thread, the items, and whether they are known.
     */
    knowledgeKnownSet(
      state,
      action: PayloadAction<{ threadId: string; nodeIds: string[]; known: boolean }>,
    ) {
      const { threadId, nodeIds, known } = action.payload
      updateKnowledge(state, threadId, (map) => withKnown(map, nodeIds, known))
    },
    /** Clear lessons to be written again (v8.24.0, "Rewrite this lesson";
     * several at once since v9.83.0, the selection bar's Rewrite): each one's
     * text, images, grounding and what its closing section was written for
     * go, and it is marked `freshLesson`, so it is written past the server's
     * cache. An item with no lesson is left as it is.
     * @param state Exploration state.
     * @param action The thread and the items.
     */
    knowledgeLessonCleared(
      state,
      action: PayloadAction<{ threadId: string; nodeIds: readonly string[] }>,
    ) {
      const { threadId, nodeIds } = action.payload
      updateKnowledge(state, threadId, (map) => {
        const nodes = { ...map.nodes }
        let changed = false
        for (const nodeId of nodeIds) {
          const node = nodes[nodeId]
          if (!node?.lesson) continue
          nodes[nodeId] = { ...withoutLesson(node), freshLesson: true }
          changed = true
        }
        return changed ? { ...map, nodes } : map
      })
    },
    /** Choose who writes a section's lesson (v10.38.0): the one it has, by the
     * other, makes way. Not marked fresh, unlike a rewrite, so going back to
     * one already written is the server's cached copy and no call.
     * @param state Exploration state.
     * @param action The thread, the section and its writer.
     */
    knowledgeWriterChosen(
      state,
      action: PayloadAction<{ threadId: string; nodeId: string; writer: LessonWriter }>,
    ) {
      const { threadId, nodeId, writer } = action.payload
      updateKnowledge(state, threadId, (map) => {
        const node = map.nodes[nodeId]
        if (!node) return map
        return { ...map, nodes: { ...map.nodes, [nodeId]: { ...withoutLesson(node), writer } } }
      })
    },
    /** Open an item's lesson (marking it visited), or close the panel with null.
     * @param state Exploration state.
     * @param action The thread and the item, or null.
     */
    knowledgeOpened(state, action: PayloadAction<{ threadId: string; nodeId: string | null }>) {
      const { threadId, nodeId } = action.payload
      updateKnowledge(state, threadId, (map) => {
        const node = nodeId ? map.nodes[nodeId] : undefined
        if (nodeId && !node) return map
        return {
          ...map,
          openId: nodeId,
          nodes:
            node && !node.visited
              ? { ...map.nodes, [node.id]: { ...node, visited: true } }
              : map.nodes,
        }
      })
    },
    /** Store a chat's summary only for the revision the summarizer actually read.
     * @param state Exploration state.
     * @param action Summary with its chat and revision.
     */
    threadSummarized(
      state,
      action: PayloadAction<{
        explorationId: string
        id: string
        summary: string
        through: number
      }>,
    ) {
      const { explorationId, id, summary, through } = action.payload
      const record = state.byId[explorationId]
      const thread = record?.threads.find((item) => item.id === id)
      if (!thread) return
      thread.summary = summary
      thread.summarizedThrough = through
      record.revision++
    },
  },
  extraReducers: (builder) =>
    builder
      .addCase(explorationOpened, (state, action) => {
        state.byId[action.payload.id] = action.payload
        state.activeId = action.payload.id
      })
      .addCase(explorationLoaded, (state, action) => {
        state.byId[action.payload.id] ??= action.payload
      })
      // The saved rows are rewritten by the server; these are the copies
      // held here, which would otherwise save the old paths back.
      .addCase(skylabPathMoved, (state, action) => {
        for (const record of Object.values(state.byId))
          for (const thread of record.threads)
            retagSkylab(thread.data.chat, action.payload.from, action.payload.to)
      })
      .addCase(threadActivated, (state, action) => {
        const record = state.byId[action.payload.explorationId]
        if (!record) return
        const outgoing = record.threads.find((item) => item.id === action.payload.outgoingId)
        if (outgoing) outgoing.workspace = action.payload.outgoing
        // A way back to another thread is for this visit: opened from the
        // rail later, it would lead somewhere the reader hadn't come from.
        if (outgoing?.returnTo?.threadId && outgoing.id !== action.payload.thread.id)
          delete outgoing.returnTo
        if (!record.threads.some((item) => item.id === action.payload.thread.id))
          record.threads.push(action.payload.thread)
        record.activeThreadId = action.payload.thread.id
        // Opening a chat makes it the dock's (v9.0.0); opening a paper keeps
        // the chat you were last in.
        if (!action.payload.thread.identity) record.chatId = action.payload.thread.id
        record.revision++
        state.activeId = record.id
      })
      .addMatcher(
        (action) => action.type === 'transcript/chatCleared',
        (state, action) => {
          // A cleared chat drops its summary. Every clear names its chat.
          const key = (action as { meta?: { key?: string } }).meta?.key
          for (const record of Object.values(state.byId)) {
            const thread = record.threads.find((item) => item.id === key)
            if (!thread) continue
            delete thread.summary
            delete thread.summarizedThrough
            record.revision++
          }
        },
      ),
})
export const {
  sourcesAdded,
  sourceLeft,
  librarySourceForgotten,
  threadRemoved,
  searchChatDropped,
  generalChatAdded,
  dockChatSet,
  viewInFrontSet,
  threadEdited,
  explorationRenamed,
  explorationRemoved,
  threadRenamed,
  threadSummarized,
  threadToolSet,
  chatChoicesSet,
  threadToolSetFor,
  threadCardsShown,
  threadPaperSet,
  threadReaderViewSet,
  threadReaderPlaceSet,
  threadReturnSet,
  threadRebased,
  threadGraphKept,
  knowledgeStarted,
  knowledgeExpanded,
  knowledgeRanked,
  knowledgeContents,
  knowledgeSwitched,
  knowledgeSynthesized,
  knowledgeDeleted,
  knowledgeForgotten,
  knowledgeRestored,
  knowledgeUnhidden,
  knowledgeHiddenChanged,
  knowledgePrerequisiteAdded,
  knowledgeLessonWritten,
  knowledgeVisualKept,
  knowledgeVisualChat,
  knowledgeLessonCleared,
  knowledgeWriterChosen,
  knowledgeKnownToggled,
  knowledgeKnownSet,
  knowledgeOpened,
} = slice.actions
export default slice.reducer
