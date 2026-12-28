/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Saved sessions & workspaces (Phase 4): persist the current graph + teacher
 * transcript, then reopen it later without a Semantic Scholar rebuild.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { request } from './fetch'
import type { GraphNode, GraphEdge, Provider } from './graph'
import type { PdfPlace } from './reader'
import type {
  AnswerFigure,
  AnswerVisual,
  Beat,
  ChosenFigure,
  PaperRef,
  ProvenanceEvent,
  RetrieveEvent,
  SkylabOffer,
  SourceRef,
  TraceEvent,
} from './agents'

/**
 * One chat turn in the teacher transcript. Hoisted here (shared by
 * Teacher.tsx and the saved-session payload) so a restored session rehydrates
 * the exact messages — text, the papers an answer cited, and the agent's
 * trace steps.
 */
/** A tool a question can be asked from, beside a paper (v9.0.0). */
export type TurnTool = 'graph' | 'knowledge' | 'reader'

/** Where a question can be about: a paper's tool, several papers at once
 *  (`across`, v9.0.0 stage 4c: a bridge question, which no one view shows),
 *  or a note or notebook in Skylab (`skylab`, v9.21.0: a file, not a paper). */
export type TagTool = TurnTool | 'across' | 'skylab' | 'library'

/** One paper a tag names, as it was titled when the tag was stamped. */
export interface TagPaper {
  threadId: string
  title: string
}

/**
 * Where a question was asked (v9.0.0): a paper and the tool beside it. A
 * question with no tag was asked in a chat with no view open: General.
 * `title` is the paper's title when the tag was stamped, for a paper since
 * deleted; a live paper's label reads its current title (`store/chats`).
 * An `across` tag names every paper in `papers`, the first of them in
 * `threadId` and `title`.
 */
export interface TurnTag {
  /** The paper's thread; '' for a Skylab tag, which names a file instead,
   *  and for a library tag, which names a source. */
  threadId: string
  title: string
  tool: TagTool
  /** A bridge question's papers, two or more (`across` only). */
  papers?: TagPaper[]
  /** The note or notebook a Skylab question was asked beside, by its
   *  workspace-relative path (`skylab` only, v9.21.0). */
  path?: string
  /** The notebook cell in focus when it was asked, by id: what its answer's
   *  "Replace cell" changes (`skylab` only, v9.21.0). */
  cellId?: string
  /** The library source a question was asked beside, on its home or in its
   *  Reader (`library` only, v9.31.0). */
  sourceId?: string
  /** Asked in the source's Knowledge Graph, over its course (`library`
   *  only, 2026-12-22); absent for its home and Reader. */
  sourceTool?: 'knowledge'
  /**
   * The keys the paper is known by, provider-free where it can be
   * (v10.12.0, `store/chats`'s `paperKeys`): its `provider:id` identity,
   * `arxiv:<id>` and `doi:<doi>`. A paper's tag finds its thread by id, and
   * by these once that thread is gone: the paper deleted and opened again,
   * or opened from another provider, is found by the same tag. Absent on
   * tags from before, which find only their own thread.
   */
  paperKeys?: string[]
}

export interface ChatMsg {
  /**
   * Where this question was asked (v9.0.0): a paper and its tool, or absent
   * for General. A chat crosses papers, so each question says which view it
   * was asked from; the bubble shows it, and clicking it goes there. User
   * turns only.
   */
  tag?: TurnTag
  /**
   * Where the question was typed, when the router decided it was about
   * somewhere else (v9.0.0, stage 4b): the view on screen then, or
   * `'general'` for a chat. The bubble offers to ask it there instead.
   * Absent when it was asked where it was typed. User turns only.
   */
  placedFrom?: TurnTag | 'general'
  /**
   * The question was a direct paper search (the `@` list's search row), not
   * a question for Nova: what it holds is the query. Editing it searches
   * again rather than asking. User turns only.
   */
  searched?: boolean
  /**
   * The reader typed it, in the bar, with no passage attached (or edited
   * it with ✎). A button's message (a lecture, Explain, a passage quoted
   * from a highlight) is never marked. Until v9.59.0 this was the one kind
   * of question the ✎ edits; now every question is, and the stamp only
   * records where the words came from. User turns only.
   */
  typed?: boolean
  /**
   * The figure card the reader pressed ✦ on (v10.12.0), its picture sent
   * with the question: shown on the turn, and sent again on a retry. User
   * turns only.
   */
  chosenFigure?: ChosenFigure
  /** Answer requested via Quick response; available before its first token. */
  quickResponse?: boolean
  /** Explicitly attached sibling discussions, with stable navigation ids. */
  borrowedThreads?: BorrowedThread[]
  role: 'user' | 'assistant'
  text: string
  /**
   * Where the passage a user turn asks about sits in the paper's PDF, when
   * it was highlighted in the Reader's PDF view (v8.45.0): what its answer
   * lights there, and what a retry sends again. User turns only.
   */
  places?: PdfPlace[]
  /**
   * Figures boxed in the Reader's text view (v8.48.0), by their images'
   * sources: sent with the question so the model sees them, and again on a
   * retry. User turns only; not `figures`, an answer's own.
   */
  boxedFigures?: string[]
  /**
   * The labels the passage covers (v8.48.0): "Figure 1", "Table 2", "(6)".
   * Both of the Reader's views know them, so an answer lights a passage
   * asked in one view in the other too. User turns only.
   */
  labels?: string[]
  /** Ids of the papers this answer cited (assistant turns only). */
  cited?: string[]
  /** The Knowledge Graph's concepts it drew on, by node id (v9.71.0;
   *  assistant turns asked beside a course only): clicking the answer
   *  lights them again. */
  concepts?: string[]
  /**
   * Map from an inline `[n]` reference marker (the key, stringified) to the
   * node id it points at — the position `n` had in the numbered grounding list
   * for THIS answer. Lets the renderer make each `[n]` clickable (glowing that
   * one paper). Only referenced-and-resolvable indices are kept, so it stays
   * small and survives a saved-session reload. Assistant/researcher turns only.
   */
  graphRefs?: Record<string, string>
  /**
   * Map from an inline `[Sn]` library-citation index (the key, stringified) to
   * the source it names. Resolved server-side and streamed *before* the prose
   * — unlike `graphRefs`, which the frontend resolves itself from the numbered
   * grounding list it already holds; only the backend knows which of the
   * user's sources a given turn retrieved. Page-free on purpose: the page
   * lives in the marker (`[S2, p.460]`), so this map is complete up front.
   */
  sourceRefs?: Record<string, SourceRef>
  /**
   * What grounded this answer — whether the library was searched, what it
   * returned, what the prose cites. Absent on turns from before v6.7.0 and on
   * user turns; the transcript then shows no grounding line at all.
   */
  provenance?: ProvenanceEvent
  /**
   * `[n]` index → the paper it names, with title and URL. Only needed when
   * the frontend can't resolve the marker itself (graph-free turns, where
   * `graphRefs` is empty because no numbered list was ever held). Absent on turns
   * from before v6.7.0.
   */
  paperRefs?: Record<string, PaperRef>
  /**
   * Nova's offer to continue in Skylab (the hand-off, 2026-12-27): the
   * "Continue in Skylab" button under the answer, with the folder the
   * question was about. Saved, so the button is still there after a reload.
   */
  skylabOffer?: SkylabOffer
  /**
   * This answer IS a lecture — its beats, in order, rendered where the prose
   * would be (behind the turn's own caret). Absent on every researcher turn
   * and on turns saved before v7.20.0.
   *
   * Beats live on the turn because a lecture is a *reply*: it belongs in the
   * conversation, where the reader can scroll back to it, ask a follow-up
   * underneath it, and keep the one before it. They lived in a `lecture` slot
   * on the conversation until v7.21.0 — one per exploration, written by a
   * button — which is why a save from that era carries one and
   * `restoredLectureTurn` folds it in here.
   */
  beats?: Beat[]
  /**
   * The graph this turn was answered over — the seed that anchored it and how
   * many papers were in scope when it ran.
   *
   * Recorded because **a conversation outlives the graph it was written
   * against**: since v7.10.0 loading a graph keeps the transcript, so one
   * conversation can hold turns grounded in several different graphs. The app
   * already degrades correctly there — an `[n]` whose paper is no longer
   * loaded greys out, and a bubble stops being clickable when none of its
   * papers are — but that is a purely negative signal. It says *this points
   * nowhere any more* and never *this was about the DQN graph*, so a turn a
   * reader scrolls back to goes quietly inert without explaining itself.
   * This is the positive half.
   *
   * Frontend-authored, hence camelCase, and deliberately **not** part of
   * `provenance`: that is the backend's record of what it observed itself
   * doing, and which graph was on screen is not something the agent knows.
   *
   * Absent on turns saved before v7.21.0, and on the graph-free library chat
   * — where there is no graph to name.
   */
  graph?: {
    seedId: string
    seedTitle: string
    /** Papers in scope for this turn — the resolved scope's size, stored per
     *  turn rather than the graph's node count because the scope is the
     *  turn's own (see `scope/resolve.ts`). */
    nodes: number
    /**
     * The backend `seedId` belongs to. Stored because the line this feeds is
     * **clickable** — it re-opens that graph — and a node id means nothing
     * outside its own provider's id space, so seeding with whichever provider
     * happens to be selected now would resolve to nothing. Absent on the
     * first turns stamped before this was added.
     */
    provider?: Provider
  }
  /**
   * Which assistant the router picked for this turn, when a router picked at
   * all. Persisted, because the transcript's offer of the *other* one has to
   * survive a reload — a misroute is most annoying on the answer you come
   * back to. Absent on turns whose destination was never in doubt (a
   * correction the reader made themselves).
   */
  routedTo?: 'lecture' | 'answer'
  /**
   * Where this turn's scope came from and what it asked for (v7.24.0) —
   * the snapshot `send` resolved once and handed to whichever agent
   * answered. `source` is the rung of the priority list that decided it
   * (message / selection / visible); `kind`, `years` and `ids` are the
   * message's request when there was one, kept so a correction or retry
   * can ask for the same thing again against the graph as it stands then.
   * Persisted so the transcript's "Scoped to …" line survives a reload.
   * Absent on turns before this, and graph-free.
   */
  scope?: TurnScope
  /** The agent steps that produced this answer (assistant turns only). */
  trace?: TraceEvent[]
  /**
   * Why this answer never arrived — an assistant turn that ended without
   * producing any prose.
   *
   * Persisted, because the reason it is most often seen is a run the reader
   * *left*: they closed the tab or deleted the exploration mid-answer, and
   * came back to a turn that shows a trace and then simply stops. Without a
   * durable marker the transcript gives no account of itself at all.
   */
  failed?: string
  /** True until the stream ends successfully; partial prose stays out of history. */
  unfinished?: boolean
  /** When this answer's turn started (`Date.now()`), while it runs: its
   *  response timer counts from here (v8.33.0, `teacher/ResponseTimer`). */
  startedAt?: number
  /** How long this answer took, in ms, once it completed: the timer's
   *  "responded in". Saved with the turn, so it survives a reload. */
  respondedIn?: number
  /** Figures the agent pulled into this answer (assistant turns only). */
  figures?: AnswerFigure[]
  /** Interactive visuals Nova had drawn from a figure (v10.12.0), under the
   *  prose, each with the version kept and its conversation. Assistant turns only. */
  visuals?: AnswerVisual[]
  /** Library-retrieval summary — set only on the graph-free library-chat path
   *  (which retrieves passages instead of running the agent). */
  retrieve?: RetrieveEvent
}

/** The seed a session was explored from (enough to re-open without a rebuild). */
export interface SessionSeed {
  id: string
  arxiv_id?: string | null
  title: string
}

/**
 * What it takes to put an exploration's graph back, without storing the graph.
 *
 * The `seed_ref` is the exact reference the graph was loaded with (arXiv id,
 * pasted URL or S2 paperId) — the same string `Refresh` keys on — so a reopen
 * rebuilds under the identical cache key rather than a merely equivalent one.
 */
export interface SessionGraphRef {
  seed: SessionSeed
  seed_ref: string
  /** How big the graph was when saved — a list-view hint, not a guarantee. */
  n_nodes?: number
}

/**
 * The payload of a saved exploration: the **conversation**, plus a reference
 * to whichever graph was open while it was held.
 *
 * The graph itself is deliberately not stored (Patrick, 2026-08-29). A reopen
 * rebuilds it from `graph_ref` — instantly while the 1-day snapshot cache is
 * warm, from the provider when it is not, which costs rate-limited calls and
 * can come back a slightly different graph as citation data moves.
 *
 * `discovered_nodes`/`discovered_edges` are the exception, and are stored:
 * the papers the *agent* pulled in mid-conversation exist in no cache and no
 * rebuild reproduces them, because they are a product of the conversation
 * rather than of the seed. They are merged back over the rebuilt graph.
 */
/** A turn's resolved scope, as stamped on the assistant message. */
export interface TurnScope {
  source: 'message' | 'selection' | 'visible'
  /** How many papers were in scope. */
  nodes: number
  /** The message's request, when the message chose the scope. */
  kind?: 'screen' | 'references' | 'citations' | 'seed' | 'named' | 'graph'
  years?: { from: number | null; to: number | null }
  /** For a `named` request, the ids the resolver found. */
  ids?: string[]
}

export interface SessionData {
  viewFilters?: import('../store/workspace').WorkspaceState['viewFilters']
  selectedNodeIds?: string[]
  /** Versioned exploration container; each child data uses the existing session shape. */
  exploration?: {
    version: 1
    summary?: string
    activeThreadId: string
    /** The dock's chat: the chat last in (v9.0.0, `store/chats`). */
    chatId?: string
    /** A library source's space (v9.31.0–v10.6): read once, as the
     *  exploration holding that source (`store/explorations`'
     *  `withSourceThread`), and never written again. */
    library?: { sourceId?: string; sourceIds?: string[] }
    threads: import('../store/explorations').ThreadRecord[]
  }
  /**
   * Present only on **legacy** saves (before 2026-08-29), which stored the
   * whole graph inline. New saves carry `graph_ref` instead; a graphless
   * exploration carries neither.
   */
  seed?: SessionSeed
  /** How to rebuild the graph. Absent on legacy saves and graphless ones. */
  graph_ref?: SessionGraphRef
  layout: 'force' | 'timeline'
  /**
   * The academic-data backend this graph was built from — restored so a later
   * Refresh / re-seed rebuilds under the same provider. Absent on pre-v5.0.0
   * saves (they default to 's2' on restore).
   */
  provider?: Provider
  /**
   * Legacy: the full graph as it stood. Only on saves predating the reference
   * shape — when present, restore uses it directly and skips the rebuild, so
   * an old save keeps the exact papers it was saved with.
   */
  nodes?: GraphNode[]
  edges?: GraphEdge[]
  /** Papers the agent found mid-conversation — stored, never rebuildable. */
  discovered_nodes?: GraphNode[]
  discovered_edges?: GraphEdge[]
  /** Every turn, lectures included — a lecture's beats ride on the turn that
   *  holds them (`ChatMsg.beats`). */
  chat: ChatMsg[]
  /**
   * Legacy (v7.17.0–v7.20.0): the exploration's one lecture, held in a slot
   * beside the conversation because a button rather than a message produced
   * it. **Read on restore, never written** since v7.21.0 — `restoredLectureTurn`
   * folds it into `chat` as a turn, so a save from that era keeps its lecture.
   */
  lecture?: Beat[]
  /**
   * The library index for the `[Sn]` markers a slot lecture's beats cite.
   * Absent on saves predating structured library citations — those beats'
   * markers (if any) degrade to raw text on restore.
   *
   * **Two shapes live under this one key.** A v6-era save wrote a map of
   * *mode* → marker index, alongside the per-mode `lectures` cache below; a
   * v7.17.0-era save writes the marker index directly. Which one a given save
   * holds is told by whether `lecture` or `lectures` is present, so
   * `restoredLectureTurn` narrows it there rather than guessing per read. The
   * union is deliberate: renaming the field for the new shape would have left
   * every existing save's sources unreadable.
   */
  lectureSources?: Record<string, SourceRef> | Partial<Record<string, Record<string, SourceRef>>>
  /**
   * Legacy (v6-era): the per-mode lecture cache, from when four mode buttons
   * each had their own lecture. A restore folds ONE of them into the
   * transcript — see `restoredLectureTurn`.
   */
  lectures?: Partial<Record<string, Beat[]>>
  /** Legacy (v6-era): which cached lecture was on screen when saved. */
  activeMode?: string | null
  /**
   * Legacy (ancient): a single un-attributed lecture's beats, from saves made
   * before per-mode caching. New saves omit it; restore falls back to it.
   */
  beats?: Beat[]
  /**
   * Legacy field from the retired lecture backfill — old saves carry it;
   * new saves omit it and restore ignores it.
   */
  hist_trace?: unknown[]
}

/** A lightweight saved-session row for the list view (no graph/chat payload). */
export interface SavedSessionMeta {
  id: string
  name: string
  seed_id: string | null
  seed_title: string | null
  n_nodes: number
  /** Unix epoch seconds. */
  created_at: number
  updated_at: number
}

/** A full saved session, as returned by `GET /api/sessions/<id>`. */
export interface SavedSession extends SavedSessionMeta {
  data: SessionData
}

/**
 * The body POSTed to save a workspace. An `id` overwrites that session in
 * place; omit it to create a new one.
 */
export interface SaveSessionBody extends SessionData {
  id?: string
  name: string
}

/**
 * List the user's saved sessions (metadata only).
 *
 * Never throws — failures degrade to an empty list so the drawer still opens.
 *
 * @returns The saved sessions' metadata rows, newest first.
 */
export async function listSessions(): Promise<SavedSessionMeta[]> {
  try {
    const res = await request('/api/sessions')
    if (!res.ok) return []
    return ((await res.json()) as { sessions: SavedSessionMeta[] }).sessions ?? []
  } catch {
    return []
  }
}

/**
 * Fetch the full saved session (graph + transcript) to restore into the
 * explorer.
 *
 * @param id The saved session's id.
 * @returns The full session payload (graph + transcript).
 * @throws With the server's error message when the session doesn't exist or
 *         can't be loaded.
 */
export async function getSession(id: string): Promise<SavedSession> {
  const res = await request(`/api/sessions/${encodeURIComponent(id)}`)
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error((data as { error?: string }).error || `Failed to load session (${res.status})`)
  }
  return (await res.json()) as SavedSession
}

/** A chat a question carried along: its id and label, and (v9.32.0) for a
 *  chat in another space, the space a click goes to. */
export interface BorrowedThread {
  id: string
  title: string
  /** The space it's in, when not the asking chat's own. */
  space?: ChatSpace
}

/** The exploration a chat lives in (a library source's space too, until
 *  v10.7.0 made those explorations). */
export interface ChatSpace {
  /** The exploration's id. */
  id: string
  name: string
}

/** One saved chat in some space, as `GET /api/sessions/chats` lists it. */
export interface SpaceChat {
  space: ChatSpace
  chatId: string
  title: string
  summary: string | null
}

/**
 * Every chat talked in, in every space (v9.32.0): what a chat's `@` offers
 * from the other explorations and library sources. Never throws: a failure
 * offers none.
 *
 * @returns The chats, the most recently updated space first.
 */
export async function fetchSpaceChats(): Promise<SpaceChat[]> {
  try {
    const res = await request('/api/sessions/chats')
    if (!res.ok) return []
    const { chats } = (await res.json()) as {
      chats: {
        space_id: string
        space_name: string
        chat_id: string
        title: string
        summary: string | null
      }[]
    }
    return chats.map((row) => ({
      space: { id: row.space_id, name: row.space_name },
      chatId: row.chat_id,
      title: row.title,
      summary: row.summary,
    }))
  } catch {
    return []
  }
}

/**
 * One saved chat's turns (v9.32.0), for a mention of it from another space.
 *
 * @param spaceId The space it's in.
 * @param chatId The chat's id.
 * @returns Its turns, or empty when it's gone or can't be read.
 */
export async function fetchSpaceChat(spaceId: string, chatId: string): Promise<ChatMsg[]> {
  try {
    const res = await request(
      `/api/sessions/${encodeURIComponent(spaceId)}/chats/${encodeURIComponent(chatId)}`,
    )
    if (!res.ok) return []
    return ((await res.json()) as { chat: ChatMsg[] }).chat
  } catch {
    return []
  }
}

/**
 * Save the current workspace. A body with an `id` overwrites that saved
 * session; without one, a new session is created.
 *
 * @param body    The workspace payload to store (see {@link SaveSessionBody}).
 * @param options `keepalive` lets the request survive the page unloading.
 * @returns The stored metadata row (with the new/updated id and timestamps).
 * @throws With the server's error message when the save fails.
 */
export async function saveSession(
  body: SaveSessionBody,
  options: { keepalive?: boolean } = {},
): Promise<SavedSessionMeta> {
  const res = await request('/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    // The tab is going away. A normal fetch is cancelled with the page, so
    // the last save — the one that matters most — simply never lands;
    // `keepalive` lets the request outlive the document. Its 64KB body cap is
    // why this is not the default: an ordinary save carries whatever the
    // conversation has grown to, while the unload path would rather send a
    // large exploration on a best-effort basis than not send it at all.
    keepalive: options.keepalive,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error || `Save failed (${res.status})`)
  return data as SavedSessionMeta
}

/**
 * Delete a saved session.
 *
 * Never throws — returns false on any failure.
 *
 * @param id The saved session's id.
 * @returns True when the session existed and is now gone.
 */
export async function deleteSession(id: string): Promise<boolean> {
  try {
    const res = await request(`/api/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!res.ok) return false
    return ((await res.json()) as { deleted: boolean }).deleted
  } catch {
    return false
  }
}

/**
 * Rename a saved session, leaving its snapshot alone.
 *
 * Never throws — returns false on any failure, like `deleteSession`. The
 * sidebar renames optimistically and reverts on false, so a dead backend
 * costs a flicker rather than an error dialog over a list.
 *
 * @param id   The saved session's id.
 * @param name The new name; blank falls back to "Untitled exploration".
 * @returns True when the session existed and is now renamed.
 */
export async function renameSession(id: string, name: string): Promise<boolean> {
  try {
    const res = await request(`/api/sessions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    })
    if (!res.ok) return false
    return ((await res.json()) as { renamed: boolean }).renamed
  } catch {
    return false
  }
}

/**
 * Ask the server to name an exploration after the conversation held in it.
 *
 * Never throws, and a null title is a normal answer, not a failure — the
 * model may be unreachable (no key, provider down) or the conversation may
 * not say enough yet. The caller always has a free fallback in the reader's
 * own first message, and an exploration must never fail to save because a
 * nicety was unavailable.
 *
 * @param turns The conversation's opening turns, oldest first, as plain text.
 * @returns The generated title, or null when one can't be written.
 */
export async function titleForConversation(turns: string[]): Promise<string | null> {
  try {
    const res = await request('/api/sessions/title', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ turns }),
    })
    if (!res.ok) return null
    return ((await res.json()) as { title: string | null }).title ?? null
  } catch {
    return null
  }
}
