/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The transcript slice: the reader's conversations — their turns, lectures
 * included — **several at once**, keyed by chat (`store/chats`). Since
 * v9.0.0 only chats hold turns; a paper thread's entry only holds the papers
 * its graph found while it wasn't on screen (`pendingDiscoveries`).
 *
 * **`activeKey` is the thread on screen**, a chat or a paper, as it has
 * always been: what the graph's parking and a stale load's check compare
 * against. The conversation on screen is `selectConversation`: the active
 * chat, or beside a paper, the dock's chat.
 *
 * This slice is why the old `onStateChange`/`teacherStateRef` plumbing died:
 * the transcript used to live in Teacher.tsx with a live duplicate hoisted
 * into Curious Astronaut purely so Save could read it. Now there is exactly one copy,
 * owned by neither component.
 *
 * **Why it holds more than one conversation.** Until v7.16.0 it held exactly
 * one, and switching exploration therefore had to *abort* whatever was
 * streaming — otherwise the running answer would have carried on writing into
 * the conversation you had just moved to. That made switching mid-answer
 * destroy the answer. Conversations are now keyed, so a stream writes into the
 * exploration that started it whether or not that one is on screen, and you
 * can leave an answer running and come back to it.
 *
 * **How a stream addresses its own conversation.** Every action takes an
 * optional key as its *second* argument, carried in `meta.key`; omitted, it
 * targets whichever conversation is active. That default is deliberate — the
 * many dispatches that are plainly about what the reader is looking at
 * (clearing the chat, spotlighting a citation) stay unchanged and unkeyed,
 * while the streaming paths capture their key once at stream start and pass it
 * every time. Only code that can outlive the switch has to think about it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createSlice, nanoid } from '@reduxjs/toolkit'
import type { PayloadAction } from '@reduxjs/toolkit'
import type {
  AnswerFigure,
  AnswerVisual,
  Beat,
  ChatMsg,
  ChosenFigure,
  GraphEdge,
  GraphNode,
  PaperRef,
  PdfPlace,
  ProvenanceEvent,
  RetrieveEvent,
  SkylabOffer,
  SourceRef,
  TraceEvent,
  TurnScope,
  TurnTag,
} from '../api'
import { chatOnScreen } from './chats'
import {
  explorationOpened,
  FIRST_CHAT_KEY,
  generalChatAdded,
  threadActivated,
  type ExplorationsState,
  type ThreadRecord,
  retagSkylab,
  skylabPathMoved,
} from './explorations'
import { workspaceCleared } from './workspace'

/** One conversation: a thread's, or since v8.25.0 one of its tools' (`store/chats`). */
export interface Conversation {
  /**
   * Every turn, lectures included.
   *
   * There used to be a `lecture` slot beside this — one lecture per
   * exploration, plus `lectureSources` for its `[Sn]` markers and
   * `lectureShown` for whether it was on screen — because a lecture came from
   * a button rather than from a message and so had nowhere in the
   * conversation to live. Since v7.21.0 a lecture *is* a turn (`ChatMsg.beats`),
   * which is what let the slot and the whole show/hide/clear machine around it
   * go. One consequence worth knowing: several lectures can now coexist here,
   * where the slot could only ever hold the latest.
   */
  chat: ChatMsg[]
  /**
   * Ids of the streams still running in this conversation.
   *
   * A list rather than a flag because a conversation can have an answer and
   * several lectures in flight at once. It is what lets the rail show which
   * explorations are still working while you read a different one, and what
   * tells the autosave that a background conversation has settled and is worth
   * writing.
   */
  running: string[]
  /**
   * Papers this conversation's agent found while it was **not** on screen.
   *
   * A discovery belongs to the graph of the exploration that found it, and the
   * workspace only ever holds the active exploration's graph — so merging a
   * background find straight in would drop other people's papers onto the map
   * you are reading. They wait here and are applied when the exploration is
   * next opened. (A find made while the conversation *is* active goes straight
   * to the workspace, as it always did.)
   */
  pendingDiscoveries: { nodes: GraphNode[]; edges: GraphEdge[] }
  /**
   * The researcher model this conversation's chat bar picked (v8.33.0), as
   * `"provider:model"`, sent with every question asked here; absent, the
   * model Settings configures. For this sitting only: it isn't saved.
   */
  model?: string
}

export interface TranscriptState {
  byKey: Record<string, Conversation>
  /** Which conversation the teacher panel is showing. */
  activeKey: string
}

/**
 * A fresh, empty conversation.
 *
 * @returns A conversation with no turns and nothing running.
 */
export function emptyConversation(): Conversation {
  return {
    chat: [],
    running: [],
    pendingDiscoveries: { nodes: [], edges: [] },
  }
}

/**
 * Mint a key for a new exploration's conversation.
 *
 * @returns A fresh, unique conversation key.
 */
export const newConversationKey = (): string => nanoid()

const initialState: TranscriptState = {
  byKey: { [FIRST_CHAT_KEY]: emptyConversation() },
  activeKey: FIRST_CHAT_KEY,
}

/** A stable empty conversation, for selectors reading a key that has gone. */
const NO_CONVERSATION: Conversation = emptyConversation()

/**
 * The conversation an action is addressed to.
 *
 * @param state The slice state.
 * @param key   The explicit key from `meta`, or undefined for "the active one".
 * @returns The conversation, or undefined when the key names one that has been
 *   dropped — a late event from a stream whose exploration the reader deleted,
 *   which must land nowhere rather than resurrect it.
 */
function target(state: TranscriptState, key: string | undefined): Conversation | undefined {
  return state.byKey[key ?? state.activeKey]
}

/** Actions carry an optional target key in `meta`. */
type Keyed = { key?: string }

/** A keyed action stamped with when it was dispatched (`Date.now()`). */
/** What a Reader question carries beyond its words (v8.45.0+). */
export interface TurnExtras {
  places?: PdfPlace[]
  figures?: string[]
  labels?: string[]
  /** Where the question was asked (v9.0.0); absent for General. */
  tag?: TurnTag
  /** Where it was typed, when the router placed it elsewhere (v9.0.0). */
  placedFrom?: TurnTag | 'general'
  /** A direct paper search's query rather than a question. */
  searched?: boolean
  /** Typed in the bar, with no passage attached (`ChatMsg.typed`). */
  typed?: boolean
  /** A figure card's ✦ (v10.11.0, `ChatMsg.chosenFigure`). */
  chosenFigure?: ChosenFigure
}

type Timed = Keyed & { at: number; quick?: boolean } & TurnExtras

/**
 * Build the `prepare` half of a keyed action: payload first, key second.
 *
 * @returns A prepare callback stamping the payload and `meta.key`.
 */
function keyed<Payload>() {
  return (payload: Payload, key?: string) => ({ payload, meta: { key } })
}

/**
 * The in-flight assistant message — streams always write to the last turn.
 *
 * @param conversation The conversation being written to.
 * @returns The last chat turn, or undefined on an empty chat.
 */
const lastMsg = (conversation: Conversation) => conversation.chat[conversation.chat.length - 1]

/**
 * Hold a thread's conversation, as saved, unless this sitting already does:
 * a chat's turns, or for a paper (v9.0.0) an empty one, where the papers its
 * graph found while away wait.
 *
 * @param state The slice state (mutated via immer).
 * @param thread The thread.
 */
function seedThread(state: TranscriptState, thread: ThreadRecord): void {
  state.byKey[thread.id] ??= {
    ...emptyConversation(),
    chat: thread.identity ? [] : thread.data.chat,
    // The model it was left on, saved with it (2026-12-24, `ChatChoices`).
    ...(thread.choices?.model && { model: thread.choices.model }),
  }
}

const transcriptSlice = createSlice({
  name: 'transcript',
  initialState,
  reducers: {
    /**
     * Begin a new exploration's conversation and show it.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the new conversation's key.
     */
    conversationStarted(state, action: PayloadAction<string>) {
      state.byKey[action.payload] = emptyConversation()
      state.activeKey = action.payload
    },
    /**
     * Show a conversation this sitting already holds, without touching it.
     *
     * This is what makes returning to a background exploration instant *and*
     * correct: its chat is whatever its stream has written since you left, not
     * the older copy on disk, so a re-read from the server would go backwards.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the key to show.
     */
    conversationActivated(state, action: PayloadAction<string>) {
      if (state.byKey[action.payload]) state.activeKey = action.payload
    },
    /**
     * Make sure a conversation exists, without showing it or touching one that
     * does: a Knowledge Graph chat (v8.25.0) is never the active key, and a
     * stream must have somewhere to write.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the key.
     */
    conversationEnsured(state, action: PayloadAction<string>) {
      state.byKey[action.payload] ??= emptyConversation()
    },
    /**
     * Forget a conversation entirely (its exploration was deleted).
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the key to drop.
     */
    conversationDropped(state, action: PayloadAction<string>) {
      delete state.byKey[action.payload]
    },
    /**
     * Take the pending discoveries a background stream accumulated, now that
     * its exploration is being opened.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the key whose buffer is being drained.
     */
    pendingDiscoveriesDrained(state, action: PayloadAction<string>) {
      const conversation = state.byKey[action.payload]
      if (conversation) conversation.pendingDiscoveries = { nodes: [], edges: [] }
    },
    /**
     * A stream starts in a conversation — the rail's "still working" mark, and
     * the autosave's signal that this conversation has not settled.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the stream id, and the conversation in `meta`.
     */
    streamStarted: {
      reducer(state, action: PayloadAction<string, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (conversation && !conversation.running.includes(action.payload)) {
          conversation.running.push(action.payload)
        }
      },
      prepare: keyed<string>(),
    },
    /**
     * A stream ends — finished, errored or aborted, all the same here.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the stream id, and the conversation in `meta`.
     */
    streamEnded: {
      reducer(state, action: PayloadAction<string, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (conversation) {
          conversation.running = conversation.running.filter((id) => id !== action.payload)
        }
      },
      prepare: keyed<string>(),
    },
    /**
     * Pick the researcher model for a conversation (v8.33.0, the chat bar's
     * picker), or null to go back to the one Settings configures.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the `"provider:model"` or null, and the
     *   conversation in `meta`.
     */
    conversationModelSet: {
      reducer(state, action: PayloadAction<string | null, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        if (action.payload) conversation.model = action.payload
        else delete conversation.model
      },
      prepare: keyed<string | null>(),
    },
    /**
     * A paper the agent found. Merged into the workspace when this
     * conversation is the active one (the workspace slice handles that); held
     * here when it is not, so a background find can't land on the graph the
     * reader is currently looking at.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the nodes and edges, and the conversation in `meta`.
     */
    backgroundDiscovery: {
      reducer(
        state,
        action: PayloadAction<{ nodes: GraphNode[]; edges: GraphEdge[] }, string, Keyed>,
      ) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        conversation.pendingDiscoveries.nodes.push(...action.payload.nodes)
        conversation.pendingDiscoveries.edges.push(...action.payload.edges)
      },
      prepare: keyed<{ nodes: GraphNode[]; edges: GraphEdge[] }>(),
    },
    /**
     * Settle any step still claiming to be in progress on the last turn.
     *
     * Dispatched when a run ends, however it ended. A trace chip's spinner is
     * driven by `pending`, which only the *finished* trace clears — so a run
     * that dies mid-step (a tool erroring out, the stream cut) leaves chips
     * spinning for a request that no longer exists, under a header that has
     * already gone back to saying "2 steps". The save settles these too, but
     * that is far too late for the reader watching the panel.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the conversation in `meta`.
     */
    tracesSettled: {
      reducer(state, action: PayloadAction<undefined, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (!msg?.trace) return
        for (const step of msg.trace) {
          if (step.pending) {
            step.pending = false
            step.ok = false
          }
        }
      },
      prepare: (key?: string) => ({ payload: undefined, meta: { key } }),
    },
    /**
     * An answer ended without producing any prose.
     *
     * Recorded on the turn rather than in component state, because the
     * commonest cause is a run the reader *left* — closed the tab, or moved on
     * and the stream died with the page. They come back to a turn that shows a
     * trace and then simply stops, and a message that lived in the panel's
     * `error` state would be long gone.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the reason, and the conversation in `meta`.
     */
    answerFailed: {
      reducer(state, action: PayloadAction<string, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        // Only an answer that produced nothing: a partial answer is real work
        // and reads as an answer, not as a failure.
        if (msg && msg.role === 'assistant' && !msg.text) msg.failed = action.payload
      },
      prepare: keyed<string>(),
    },
    /**
     * Drop a failed exchange so it can be asked again.
     *
     * Removes the failed assistant turn *and* the question that produced it,
     * so the retry re-runs through the ordinary `turnStarted` path and the
     * transcript ends up with one exchange rather than a graveyard of
     * attempts. ⚡ Quick response (v8.30.0) drops a *working* exchange the
     * same way, once its run is stopped, before asking it again with no tools.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the failed turn's index, and the conversation in `meta`.
     */
    failedTurnDropped: {
      reducer(state, action: PayloadAction<number, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const index = action.payload
        const msg = conversation.chat[index]
        if (!msg || msg.role !== 'assistant') return
        // The user turn immediately before it goes too.
        const from = index > 0 && conversation.chat[index - 1].role === 'user' ? index - 1 : index
        conversation.chat.splice(from, index - from + 1)
      },
      prepare: keyed<number>(),
    },
    /**
     * Cut the chat at a question: it and everything after it go, so an edited
     * question is asked again from that point (Patrick, 2026-10-30, as
     * ChatGPT does). The later exchanges answered a question that no longer
     * stands, so they are dropped rather than kept beside the new answer.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the question's index, and the conversation in `meta`.
     */
    turnsDroppedFrom: {
      reducer(state, action: PayloadAction<number, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation || conversation.chat[action.payload]?.role !== 'user') return
        conversation.chat.splice(action.payload)
      },
      prepare: keyed<number>(),
    },
    /**
     * A question begins: the user turn plus the empty assistant turn the
     * answer streams into.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the question, and the conversation in `meta`.
     */
    /** Mark the last assistant turn complete only after a successful stream.
     * @param state The transcript state.
     * @param action The owning conversation key.
     */
    turnContextSet: {
      reducer(
        state,
        action: PayloadAction<NonNullable<ChatMsg['borrowedThreads']>, string, Keyed>,
      ) {
        const conversation = target(state, action.meta.key)
        const msg = conversation && lastMsg(conversation)
        if (msg) msg.borrowedThreads = action.payload
      },
      prepare: keyed<NonNullable<ChatMsg['borrowedThreads']>>(),
    },
    turnCompleted: {
      reducer(state, action: PayloadAction<undefined, string, Timed>) {
        const conversation = target(state, action.meta.key)
        const msg = conversation && lastMsg(conversation)
        if (!msg) return
        msg.unfinished = false
        // The answer's clock stops: what it shows from now on (v8.33.0).
        if (msg.startedAt !== undefined) {
          msg.respondedIn = action.meta.at - msg.startedAt
          delete msg.startedAt
        }
      },
      prepare: (key?: string) => ({ payload: undefined, meta: { key, at: Date.now() } }),
    },
    turnStarted: {
      reducer(state, action: PayloadAction<string, string, Timed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const { places, figures, labels, tag, placedFrom, searched, typed, chosenFigure } =
          action.meta
        conversation.chat.push({
          role: 'user',
          text: action.payload,
          ...(tag && { tag }),
          ...(placedFrom && { placedFrom }),
          ...(searched && { searched }),
          ...(typed && { typed }),
          ...(places && { places }),
          ...(figures && { boxedFigures: figures }),
          ...(labels?.length && { labels }),
          ...(chosenFigure && { chosenFigure }),
        })
        // The answer's clock starts with its turn (v8.33.0, `ResponseTimer`).
        conversation.chat.push({
          role: 'assistant',
          text: '',
          unfinished: true,
          startedAt: action.meta.at,
          ...(action.meta.quick && { quickResponse: true }),
        })
      },
      // Quick response replaces the exchange, but continues its original clock.
      prepare: (
        question: string,
        key?: string,
        startedAt?: number,
        quick = false,
        extras: TurnExtras = {},
      ) => ({
        payload: question,
        meta: { key, at: startedAt ?? Date.now(), quick, ...extras },
      }),
    },
    /**
     * A streamed answer token lands on the in-flight turn.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the token, and the conversation in `meta`.
     */
    tokenAppended: {
      reducer(state, action: PayloadAction<string, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.text += action.payload
      },
      prepare: keyed<string>(),
    },
    /**
     * Replace the in-flight turn's text outright.
     *
     * `tokenAppended`'s counterpart, for a path whose later text *supersedes*
     * its earlier text rather than continuing it: direct search paints the
     * local cache's hits the moment they resolve, then swaps in the scout's
     * full list when it lands. Appending would show the same papers twice.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the replacement, and the conversation in `meta`.
     */
    answerSet: {
      reducer(state, action: PayloadAction<string, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.text = action.payload
      },
      prepare: keyed<string>(),
    },
    /**
     * A researcher trace chip (read/expand/search) lands on the turn.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the trace event, and the conversation in `meta`.
     */
    traceAdded: {
      reducer(state, action: PayloadAction<TraceEvent, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (!msg) return
        const trace = msg.trace ?? []
        // A scout announces itself before it starts (a `pending` trace) so a run
        // several provider calls deep isn't a silent gap, then reports back when
        // it lands. Those are one step, so the finished trace REPLACES its
        // pending twin rather than appending beside it — otherwise every scouted
        // search leaves two chips saying the same thing.
        const incoming = action.payload
        const twin = trace.findIndex((event) => event.pending && event.action === incoming.action)
        if (!incoming.pending && twin !== -1) {
          msg.trace = trace.map((event, index) => (index === twin ? incoming : event))
          return
        }
        msg.trace = [...trace, incoming]
      },
      prepare: keyed<TraceEvent>(),
    },
    /**
     * An inline answer figure lands on the turn.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the figure, and the conversation in `meta`.
     */
    figureAdded: {
      reducer(state, action: PayloadAction<AnswerFigure, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.figures = [...(msg.figures ?? []), action.payload]
      },
      prepare: keyed<AnswerFigure>(),
    },
    /**
     * An interactive visual Nova asked for (v10.11.0) lands on the turn.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the visual, and the conversation in `meta`.
     */
    visualAdded: {
      reducer(state, action: PayloadAction<AnswerVisual, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.visuals = [...(msg.visuals ?? []), action.payload]
      },
      prepare: keyed<AnswerVisual>(),
    },
    /**
     * What the reader settled on for an answer's visual (v10.11.0): the
     * version on screen, or the conversation about it, kept on the turn
     * that holds it, found by the visual's id in whichever conversation.
     *
     * @param state  The slice state (mutated via immer).
     * @param action The visual's id and what to keep.
     */
    visualKept(
      state,
      action: PayloadAction<{ id: string; kept?: string; chat?: AnswerVisual['chat'] }>,
    ) {
      const { id, kept, chat } = action.payload
      for (const conversation of Object.values(state.byKey)) {
        for (const msg of conversation.chat) {
          const visual = msg.visuals?.find((item) => item.id === id)
          if (!visual) continue
          if (kept !== undefined) visual.kept = kept
          if (chat !== undefined) visual.chat = chat
          return
        }
      }
    },
    /**
     * The library-retrieval summary (graph-free chat) lands on the turn.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the summary, and the conversation in `meta`.
     */
    retrieveSet: {
      reducer(state, action: PayloadAction<RetrieveEvent, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.retrieve = action.payload
      },
      prepare: keyed<RetrieveEvent>(),
    },
    /**
     * The answer's grounding set (cited node ids) lands on the turn.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the cited ids, and the conversation in `meta`.
     */
    citedSet: {
      reducer(state, action: PayloadAction<string[], string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.cited = action.payload
      },
      prepare: keyed<string[]>(),
    },
    /**
     * The Knowledge Graph's concepts the answer drew on (v9.71.0) land on
     * the turn, for a click to light them again.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the concept ids, and the conversation in `meta`.
     */
    conceptsSet: {
      reducer(state, action: PayloadAction<string[], string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.concepts = action.payload
      },
      prepare: keyed<string[]>(),
    },
    /**
     * Attach the resolved `[n]` → node-id map once the answer finishes
     * streaming (see `useConversation.ask`). Written to the last turn, like the
     * other per-answer fields.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the map, and the conversation in `meta`.
     */
    graphRefsSet: {
      reducer(state, action: PayloadAction<Record<string, string>, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.graphRefs = action.payload
      },
      prepare: keyed<Record<string, string>>(),
    },
    /**
     * Attach the library index resolving this answer's `[Sn]` markers. Unlike
     * `graphRefsSet`, it arrives *before* the prose (the backend resolves it as
     * soon as retrieval settles), so markers render as real titles while the
     * answer is still streaming.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the map, and the conversation in `meta`.
     */
    sourceRefsSet: {
      reducer(state, action: PayloadAction<Record<string, SourceRef>, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.sourceRefs = action.payload
      },
      prepare: keyed<Record<string, SourceRef>>(),
    },
    /**
     * One beat of a lecture, landing on the in-flight chat turn.
     *
     * Beats used to have a second home: a `lecture` slot on the conversation,
     * written by the Lecture button, holding exactly one lecture. This reducer
     * arrived in v7.20.0 for lectures asked for *in words*, and in v7.21.0 it
     * became the only path — two typed requests are two replies, and a slot
     * that holds one would have deleted an answer the reader can still scroll
     * to.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the beat, and the conversation in `meta`.
     */
    chatBeatAdded: {
      reducer(state, action: PayloadAction<Beat, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) (msg.beats ??= []).push(action.payload)
      },
      prepare: keyed<Beat>(),
    },
    /**
     * Record which graph the in-flight turn is being answered over.
     *
     * Dispatched at turn start by every path that has a graph, so the turn
     * carries its own answer to "what was this about?" once the reader has
     * moved on to another graph. See `ChatMsg.graph` for why the transcript
     * needs that at all.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the graph's identity, and the conversation in
     *     `meta`.
     */
    turnGraphSet: {
      reducer(state, action: PayloadAction<NonNullable<ChatMsg['graph']>, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.graph = action.payload
      },
      prepare: keyed<NonNullable<ChatMsg['graph']>>(),
    },
    /**
     * Record which assistant the router chose for the in-flight turn, so the
     * transcript can say so and offer the other one.
     *
     * Dispatched when a *model* made the choice, and on a correction of one
     * (v9.72.0), so the reader can switch back at any point. A question that
     * was never routed (a retry, a graph-free chat) leaves this unset, which
     * keeps the "answered as a lecture / answer as a question instead" line
     * off turns where there was never a choice between the two.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the chosen target, and the conversation in `meta`.
     */
    turnRouted: {
      reducer(state, action: PayloadAction<'lecture' | 'answer', string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.routedTo = action.payload
      },
      prepare: keyed<'lecture' | 'answer'>(),
    },
    /**
     * Record the in-flight turn's resolved scope — which rung of the
     * priority list decided it and what the message asked for — so the
     * transcript can say what the turn was about, and a correction or retry
     * can ask for the same thing again.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the scope, and the conversation in `meta`.
     */
    turnScopeStamped: {
      reducer(state, action: PayloadAction<TurnScope, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.scope = action.payload
      },
      prepare: keyed<TurnScope>(),
    },
    /**
     * What actually grounded the finished answer — searched or not, what came
     * back, what it ended up citing. Observed server-side, so it lands with
     * the other end-of-answer fields.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the counts, and the conversation in `meta`.
     */
    provenanceSet: {
      reducer(state, action: PayloadAction<ProvenanceEvent, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.provenance = action.payload
      },
      prepare: keyed<ProvenanceEvent>(),
    },
    /**
     * The papers this answer's `[n]` markers name, resolved to title + URL —
     * the fallback that keeps a citation readable when there's no graph to
     * resolve it against.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the map, and the conversation in `meta`.
     */
    paperRefsSet: {
      reducer(state, action: PayloadAction<Record<string, PaperRef>, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg) msg.paperRefs = action.payload
      },
      prepare: keyed<Record<string, PaperRef>>(),
    },
    /**
     * Nova's offer to continue in Skylab (the hand-off, 2026-12-27), on the
     * answer being written.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the offer, and the conversation in `meta`.
     */
    skylabOfferSet: {
      reducer(state, action: PayloadAction<SkylabOffer, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (!conversation) return
        const msg = lastMsg(conversation)
        if (msg?.role === 'assistant') msg.skylabOffer = action.payload
      },
      prepare: keyed<SkylabOffer>(),
    },
    /**
     * Clear the conversation — every turn, lectures included, since a lecture
     * is a turn.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the conversation in `meta`.
     */
    chatCleared: {
      reducer(state, action: PayloadAction<undefined, string, Keyed>) {
        const conversation = target(state, action.meta.key)
        if (conversation) conversation.chat = []
      },
      prepare: (key?: string) => ({ payload: undefined, meta: { key } }),
    },
  },
  extraReducers: (builder) => {
    builder
      // Navigation selects a thread without disturbing streams owned by siblings.
      .addCase(explorationOpened, (state, action) => {
        for (const thread of action.payload.threads) seedThread(state, thread)
        state.activeKey = action.payload.activeThreadId
      })
      .addCase(threadActivated, (state, action) => {
        const thread = action.payload.thread
        seedThread(state, thread)
        state.activeKey = thread.id
      })
      // A chat has its conversation from the start (v9.3.0), not from when
      // it's first opened: one started in the dock beside a paper (its ＋, or
      // the last chat's delete) is never opened, and a question asked in it
      // would otherwise land nowhere.
      // A Skylab file moved (v9.21.0): the open chats' questions follow it.
      .addCase(skylabPathMoved, (state, action) => {
        for (const conversation of Object.values(state.byKey))
          retagSkylab(conversation.chat, action.payload.from, action.payload.to)
      })
      .addCase(generalChatAdded, (state, action) => {
        state.byKey[action.payload] ??= emptyConversation()
      })
      .addCase(workspaceCleared, (state, action) => {
        const key = action.payload?.conversationKey ?? newConversationKey()
        state.byKey[key] = emptyConversation()
        state.activeKey = key
      })
  },
})

export const {
  answerFailed,
  tracesSettled,
  failedTurnDropped,
  turnsDroppedFrom,
  conversationStarted,
  conversationActivated,
  conversationEnsured,
  conversationDropped,
  pendingDiscoveriesDrained,
  streamStarted,
  streamEnded,
  backgroundDiscovery,
  turnStarted,
  turnCompleted,
  turnContextSet,
  tokenAppended,
  answerSet,
  traceAdded,
  figureAdded,
  visualAdded,
  visualKept,
  retrieveSet,
  citedSet,
  conceptsSet,
  graphRefsSet,
  sourceRefsSet,
  chatBeatAdded,
  turnGraphSet,
  turnRouted,
  turnScopeStamped,
  provenanceSet,
  paperRefsSet,
  skylabOfferSet,
  chatCleared,
  conversationModelSet,
} = transcriptSlice.actions
export default transcriptSlice.reducer

/**
 * The key of the conversation on screen (v9.0.0): the active chat, or beside
 * a paper, the dock's chat (`store/chats`'s `chatOnScreen`).
 *
 * @param state The root state.
 * @returns The chat's key.
 */
export const selectChatKey = (state: {
  transcript: TranscriptState
  explorations: ExplorationsState
}): string => {
  const record = state.explorations.byId[state.explorations.activeId]
  return record ? chatOnScreen(record, state.explorations.viewInFront) : state.transcript.activeKey
}

/**
 * The conversation on screen. Everything the teacher panel renders reads
 * through here, so a background stream writing to another key changes nothing
 * the reader is looking at.
 *
 * @param state The root state.
 * @returns The active conversation, or a stable empty one if it has gone.
 */
export const selectConversation = (state: {
  transcript: TranscriptState
  explorations: ExplorationsState
}): Conversation => state.transcript.byKey[selectChatKey(state)] ?? NO_CONVERSATION

/**
 * The active conversation, for the autosave.
 *
 * @param state The root state.
 * @returns The active conversation.
 */
export const selectTranscript = selectConversation

/**
 * Which explorations still have a stream running, by conversation key — what
 * the rail marks as still working.
 *
 * @param state The root state.
 * @returns The keys of conversations with at least one live stream.
 */
export const selectRunningKeys = (state: { transcript: TranscriptState }): string[] =>
  Object.entries(state.transcript.byKey)
    .filter(([, conversation]) => conversation.running.length > 0)
    .map(([key]) => key)
