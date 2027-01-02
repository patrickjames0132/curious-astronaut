/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The workspace slice: the loaded graph, the agent's discoveries, the layout
 * choice, and the load/restore/save thunks — the cross-cutting core that the
 * canvas renders, the teacher grounds in, and Save serializes.
 *
 * Serializability rule: this slice holds the RAW GraphResponse and discovery
 * arrays (plain JSON). The mutable sim dataset (`Base`) is derived FROM this
 * state canvas-side and never enters the store — react-force-graph mutates
 * its objects, the exact opposite of what Redux state may be.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { paperKeys, tagReopening, tagThread, titlerTurns } from './chats'
import { requestSkylabClose, requestSkylabOpen } from '../skylab/openRequest'
import {
  requestSourceClose,
  requestSourceKnowledge,
  requestSourceOpen,
  requestSourceReader,
} from '../library/sourceRequest'
import { createAsyncThunk, createSelector, createSlice, nanoid } from '@reduxjs/toolkit'
import type { PayloadAction } from '@reduxjs/toolkit'
import {
  fetchGraphStream,
  fetchPaperDetail,
  saveSession,
  titleForConversation,
  type Beat,
  type ChatMsg,
  type ExpandHop,
  type BuildProgress,
  type GraphEdge,
  type GraphNode,
  type GraphResponse,
  type SessionData,
  type SourceRef,
  type Provider,
  type SaveSessionBody,
  type SavedSessionMeta,
  type TurnTag,
} from '../api'
import { withoutHop } from '../graph/expansions'
import { chatTurns, searchOnly } from './chats'
import { cleanNode, countRels, foldRetiredEdgeTypes, foldRetiredNodeRels } from '../graph/model'
import type { VNode } from '../graph/model'
import { requestDraft } from '../teacher/composerDraft'
import { markBusy } from '../tools/busy'
import {
  awaitsTitle,
  explorationOpened,
  dockChatSet,
  generalChatAdded,
  searchChatDropped,
  NEW_CHAT_TITLE,
  threadActivated,
  threadRenamed,
  threadTool,
  threadCardsShown,
  threadPaperSet,
  threadGraphKept,
  threadRebased,
  threadToolSet,
  type ThreadTool,
  threadSourceId,
} from './explorations'
import { resolveScope } from '../scope/resolve'
import type { ResolvedScope } from '../scope/resolve'
import type { ExplorationsState, ThreadRecord } from './explorations'
import { DEFAULT_LAYOUT } from './layout'
import type { GraphLayout } from './layout'
import type { Conversation, TranscriptState } from './transcript'

export interface WorkspaceState {
  viewFilters?: {
    enabled: string[]
    yearLo: number
    yearHi: number
    citeLo: number
    citeHi: number
    relCaps: Record<string, number>
    /** The "Links between papers" switch (v8.18.0); absent on older saves. */
    links?: boolean
    /** The Surveys chip (true = surveys ringed orange); absent on saves from
     *  before it existed, which start unringed like a fresh graph. */
    surveys?: boolean
  }
  graph: GraphResponse | null
  /**
   * The exact reference this graph was loaded with (arXiv id, pasted URL, or
   * S2 paperId) — kept so "Refresh" can bust the *same* cache key the server
   * stored the snapshot under (an "Explore in a thread" re-seed keys by paperId, a
   * search by arXiv id). Null with no graph.
   */
  seedRef: string | null
  /** Papers the agent pulled in mid-conversation (deduped against the graph). */
  discoveredNodes: GraphNode[]
  discoveredEdges: GraphEdge[]
  /**
   * Ids of the nodes PASSING THE VIEW FILTERS (relation chips, year range,
   * citation window, per-chip caps) — published by GraphExplorer's filter,
   * independent of the viewport, of a collapsed panel, and of what else the
   * canvas draws on top. This is the **default scope**, the last rung of the
   * priority list in `scope/resolve.ts`: what the agents reason over when the
   * message and the selection say nothing. Deliberately the *eligible* set
   * rather than the *drawn* set — the canvas also draws selected and
   * message-scoped papers the filters would hide, and those must not leak
   * back into the default. Empty until the first render.
   */
  visibleNodeIds: string[]
  /**
   * Ids SELECTED on the canvas as the teacher's scope — the middle rung of
   * `scope/resolve.ts`'s list: when non-empty it is the scope, whatever the
   * filters say (a selected paper a later slider change would hide stays in
   * scope, and the canvas keeps drawing it, marked). Two things write it:
   * the reader's hand (alt-drag marquee / shift-click), and a message that
   * chose its own scope ("what do the references say?") — `send` makes that
   * scope the selection, and it *stays* after the turn, like one made by
   * hand (Patrick's call, 2026-09-15: a scope set by a request changes the
   * scope permanently rather than reverting to the previous pick). Empty
   * means "no pick". Saved with the thread, like the filters.
   */
  selectedNodeIds: string[]
  layout: GraphLayout
  /**
   * The academic-data backend graphs are built from — the header dropdown's
   * choice. An app-wide setting (persists across Home, unlike the graph
   * itself); `loadGraph` sends it on every build, and it's carried into a
   * saved session so a restore's Refresh rebuilds under the same provider.
   */
  provider: Provider
  /**
   * The provider `graph` was built under (v8.28.1), when known. It differs
   * from `provider` only after a switch made while the graph was out of
   * view: the graph is kept, and `openTool` rebuilds it on open only if the
   * two still differ — switching away and back costs nothing.
   */
  graphProvider?: Provider
  /**
   * Bumps on Home and session restore — the shell keys the teacher panel on it,
   * so a bump remounts the panel. A graph *load* deliberately doesn't bump:
   * the conversation survives a re-seed, and remounting would rebuild its
   * scroll container at the top (see the `loadGraph` reducer).
   */
  epoch: number
  loadRequestId?: string
  /**
   * The request id of an in-flight `openPaper` — the seed lookup that creates
   * a paper thread before any graph exists. Set while the lookup runs (the
   * shell shows "Opening paper…"); anything that replaces the workspace in the
   * meantime drops it, which is how a late lookup knows it was superseded.
   */
  openRequestId?: string
  /**
   * A paper the Citation Graph should select and centre once it's showing
   * (v8.43.0): the Reader's citation card asks for it with "Show in
   * Citation Graph". The graph clears it when it has acted, found or not.
   */
  focusRequest?: string
  loading: boolean
  /**
   * The current graph-build stage while `loading`, streamed from the SSE build
   * endpoint — drives the determinate "Building graph…" bar. Null before the
   * first frame (and on a cache hit, which streams none), so the overlay falls
   * back to a bare spinner until/unless a stage arrives.
   */
  buildProgress: BuildProgress | null
  /** The shared error surface (graph loads + seed search). */
  error: string | null
}

const initialState: WorkspaceState = {
  graph: null,
  seedRef: null,
  discoveredNodes: [],
  discoveredEdges: [],
  visibleNodeIds: [],
  selectedNodeIds: [],
  layout: DEFAULT_LAYOUT,
  provider: 's2',
  epoch: 0,
  loading: false,
  buildProgress: null,
  error: null,
}

/** A graph build in flight. */
interface GraphBuild {
  /** Its request, so its card's ✕ can stop it (2026-12-28). */
  controller: AbortController
  /** The thread it is for, when that thread already exists: a build outlives
   *  the reader leaving it (2026-12-31). None for a paper opened from another
   *  paper's graph, whose thread the finished build makes. */
  threadId?: string
  /** Its latest stage, for a reader who comes back to it. */
  progress: BuildProgress | null
  /** Takes it off the rail (`tools/busy`). */
  release: () => void
}

/** The graph builds in flight, by request id, oldest first. */
const BUILDS = new Map<string, GraphBuild>()

/**
 * The newest build in flight for a thread; an older one's graph is moot.
 *
 * @param threadId The thread.
 * @returns Its request id, or undefined when none is running.
 */
function buildFor(threadId: string): string | undefined {
  return [...BUILDS].filter(([, build]) => build.threadId === threadId).pop()?.[0]
}

/** Take a build off the books.
 * @param requestId Its request id.
 */
function endBuild(requestId: string): void {
  BUILDS.get(requestId)?.release()
  BUILDS.delete(requestId)
}

/**
 * Load (or re-seed) the graph for an arXiv id, pasted URL, or provider node id.
 * The build uses the workspace's currently-selected `provider` (the header
 * dropdown) unless the caller names one, so a re-seed and a Refresh stay on
 * the same backend.
 *
 * @param seed     The paper reference to build the neighborhood around.
 * @param refresh  Bypass the server's day-cached snapshot for this seed and
 *                 rebuild from the provider (the "Refresh" action) — useful when
 *                 the provider's data for a paper has visibly changed.
 * @param provider Build under this backend instead of the selected one. Graph
 *                 identity includes the provider; explicit Explore actions
 *                 resume or create the matching thread.
 * @param rebase   The active thread to move onto `provider` in place (a
 *                 provider switch, v8.28.1) instead of resuming or creating
 *                 the thread that matches the new identity. A twin that
 *                 already holds that identity still wins.
 */
export const loadGraph = createAsyncThunk<
  GraphResponse,
  { seed: string; refresh?: boolean; provider?: Provider; rebase?: string },
  {
    state: {
      workspace: WorkspaceState
      explorations?: ExplorationsState
      transcript?: TranscriptState
    }
  }
>(
  'workspace/loadGraph',
  async ({ seed, refresh = false, provider, rebase }, { dispatch, getState, requestId }) => {
    const before = getState()
    const backend = provider ?? before.workspace.provider
    const owner = before.explorations?.byId[before.explorations.activeId]
    // Where the reader was when the build began: the graph (or a fresh
    // exploration with no paper yet), or one of the thread's other cards.
    const toolAtStart = threadTool(
      owner?.threads.find((thread) => thread.id === owner.activeThreadId),
    )
    const known = owner?.threads.find(
      (thread) =>
        thread.identity === `${backend}:${seed}` ||
        (thread.data.graph_ref?.seed_ref === seed && thread.data.provider === backend),
    )
    const targetId = rebase ?? known?.id
    let graph: GraphResponse
    // The reader left, and this is still the build its thread is waiting for.
    let wanted = false
    if (!refresh && !rebase && known?.workspace?.graph) graph = known.workspace.graph
    else {
      const build: GraphBuild = {
        controller: new AbortController(),
        threadId: targetId,
        progress: null,
        release: targetId ? markBusy(`graph:${targetId}:${requestId}`) : () => undefined,
      }
      BUILDS.set(requestId, build)
      try {
        graph = await fetchGraphStream(
          seed,
          backend,
          refresh,
          (progress) => {
            build.progress = progress
            // Not onto the workspace of whatever the reader went on to.
            if (getState().workspace.loadRequestId === requestId)
              dispatch(buildProgressSet(progress))
          },
          build.controller.signal,
        )
        wanted = targetId !== undefined && buildFor(targetId) === requestId
      } finally {
        endBuild(requestId)
      }
    }
    if (owner) {
      // Resolve aliases before creating: an arXiv URL and a provider id may name the same seed.
      const current = getState()
      const showing = current.explorations?.byId[current.explorations.activeId]
      const identity = `${backend}:${graph.seed.id}`
      if (
        !current.explorations ||
        showing?.id !== owner.id ||
        (current.transcript?.activeKey !== before.transcript?.activeKey &&
          showing.activeThreadId !== targetId) ||
        current.workspace.loadRequestId !== requestId
      ) {
        // The reader moved on. A paper already here keeps its graph for when
        // they come back; it never takes them back to it.
        const threads = current.explorations?.byId[owner.id]?.threads ?? []
        const target =
          threads.find((thread) => thread.identity === identity) ??
          threads.find((thread) => thread.id === targetId)
        if (wanted && target && target.id !== showing?.activeThreadId) {
          const moved = target.id === rebase
          if (moved) {
            dispatch(
              threadRebased({
                threadId: target.id,
                identity,
                provider: backend,
                graphRef: { seed: graph.seed, seed_ref: seed, n_nodes: graph.nodes.length },
              }),
            )
            if (target.paper) refreshPaper(target.id, graph.seed.id, backend, dispatch)
          }
          dispatch(
            threadGraphKept({
              threadId: target.id,
              workspace: {
                ...workspaceForThread(target, 0),
                // The old provider's ids mean nothing on the new graph.
                ...(moved && { discoveredNodes: [], discoveredEdges: [], selectedNodeIds: [] }),
                graph,
                seedRef: seed,
                visibleNodeIds: [],
                provider: backend,
                graphProvider: backend,
              },
            }),
          )
        }
        throw new Error('Graph load superseded by exploration navigation')
      }
      const record = showing
      // A card-home thread was keyed by the paper lookup's id, not the graph
      // build's; if the two ever disagree, the thread the seed already
      // belongs to still owns the graph rather than spawning a twin.
      const existing =
        record.threads.find((thread) => thread.identity === identity) ??
        (known && record.threads.find((thread) => thread.id === known.id))
      // A provider switch moves the thread the reader is in, rather than
      // landing them in a new one beside it (see `threadRebased`).
      // The thread may already carry the new identity (its card lookup moved
      // it before the graph was opened); it is still this build that leaves
      // the old provider's ids behind.
      const rebased =
        rebase === record.activeThreadId && (!existing || existing.id === rebase)
          ? record.threads.find((thread) => thread.id === rebase && thread.identity)
          : undefined
      if (rebased) {
        // The old provider's ids mean nothing on the new graph: the agent's
        // finds and the selection go, and the canvas remounts.
        dispatch(workspaceSlice.actions.rebaseCleared())
        dispatch(
          threadRebased({
            threadId: rebased.id,
            identity,
            provider: backend,
            graphRef: { seed: graph.seed, seed_ref: seed, n_nodes: graph.nodes.length },
          }),
        )
        if (rebased.paper) refreshPaper(rebased.id, graph.seed.id, backend, dispatch)
      }
      const thread: ThreadRecord = existing ||
        rebased || {
          id: nanoid(),
          title: graph.seed.title,
          identity,
          origin: record.activeThreadId,
          tool: 'graph',
          data: {
            chat: [],
            layout: DEFAULT_LAYOUT,
            provider: backend,
            graph_ref: { seed: graph.seed, seed_ref: seed, n_nodes: graph.nodes.length },
          },
        }
      const pending = current.transcript?.byKey[thread.id]?.pendingDiscoveries
      if (thread.id !== record.activeThreadId)
        dispatch(
          threadActivated({
            explorationId: owner.id,
            thread,
            outgoingId: record.activeThreadId,
            outgoing: current.workspace,
            requestId,
          }),
        )
      if (pending?.nodes.length) {
        dispatch(discoveryMerged(pending))
        dispatch({ type: 'transcript/pendingDiscoveriesDrained', payload: thread.id })
      }
      // A graph load asked for from the graph (or from a fresh exploration)
      // lands there, so a thread it activates that rests on its cards
      // switches to the graph tool with it. But a reader who went on to
      // another card while it built, or a rebuild run while they were on one
      // (a settings change), stays where they are (Patrick, 2026-12-14): the
      // graph is waiting on its card.
      const toolAtEnd = threadTool(record.threads.find((item) => item.id === record.activeThreadId))
      if (toolAtEnd === toolAtStart && (toolAtStart === 'graph' || toolAtStart === null))
        dispatch(threadToolSet('graph'))
    }
    return graph
  },
)

/**
 * Fetch a moved thread's card details again, which are the provider's too.
 * In the background; a miss keeps the old ones rather than failing the switch.
 *
 * @param threadId The thread.
 * @param paperId The paper, under its new provider.
 * @param provider That provider.
 * @param dispatch The store's dispatch.
 */
function refreshPaper(
  threadId: string,
  paperId: string,
  provider: Provider,
  dispatch: (action: ReturnType<typeof threadPaperSet>) => unknown,
): void {
  void fetchPaperDetail(paperId, provider)
    .then((paper) => dispatch(threadPaperSet({ id: threadId, paper })))
    .catch(() => undefined)
}

/**
 * Pick a thread's running build back up as it comes on screen, its bar where
 * it has got to (2026-12-31), rather than starting a second one.
 *
 * @param threadId The thread now on screen.
 * @returns The thunk, which says whether one was running.
 */
export function resumeGraphBuild(threadId: string) {
  return (
    dispatch: (action: ReturnType<typeof workspaceSlice.actions.graphBuildResumed>) => unknown,
  ): boolean => {
    const requestId = buildFor(threadId)
    if (!requestId) return false
    const progress = BUILDS.get(requestId)?.progress ?? null
    dispatch(workspaceSlice.actions.graphBuildResumed({ requestId, progress }))
    return true
  }
}

/** The state the thread-navigation thunks read. */
type NavigationState = {
  workspace: WorkspaceState
  explorations: ExplorationsState
  transcript: TranscriptState
}

/**
 * Open a paper as a thread on its **card home**, without building its graph.
 *
 * A thread is keyed by provider + resolved seed id, and only the graph build
 * used to resolve the id — so before v8.13.0 a thread could not exist without
 * its graph. One `/api/paper` lookup resolves it instead (and supplies the
 * card home's header), so the graph waits until its card is opened. A seed
 * that already has a thread here just resumes it, on whatever tool it last
 * showed.
 *
 * @param seed     The paper reference: arXiv id, pasted URL, or provider id.
 * @param provider Look it up under this backend instead of the selected one.
 */
export const openPaper = createAsyncThunk<
  void,
  { seed: string; provider?: Provider },
  { state: NavigationState }
>('workspace/openPaper', async ({ seed, provider }, { dispatch, getState, requestId }) => {
  const before = getState()
  const backend = provider ?? before.workspace.provider
  const owner = before.explorations.byId[before.explorations.activeId]
  const findThread = (identity: string) =>
    owner.threads.find(
      (thread) =>
        thread.identity === identity ||
        (thread.data.graph_ref?.seed_ref === seed && thread.data.provider === backend),
    )
  const known = findThread(`${backend}:${seed}`)
  if (known) {
    await dispatch(activateThread(known.id))
    return
  }
  const paper = await fetchPaperDetail(seed, backend)
  const current = getState()
  if (
    current.explorations.activeId !== owner.id ||
    current.transcript.activeKey !== before.transcript.activeKey ||
    current.workspace.openRequestId !== requestId
  )
    throw new Error('Paper open superseded by navigation')
  const record = current.explorations.byId[owner.id]
  const identity = `${backend}:${paper.id}`
  // The paper may already be here under another provider's id: a thread
  // sharing a key with it (its arXiv id, its DOI) is the same paper, so it
  // opens rather than a twin beside it (v10.12.0, `paperKeys`).
  const keys = new Set(paperKeys({ identity, paper }))
  const existing =
    record.threads.find((thread) => thread.identity === identity) ??
    record.threads.find((thread) => paperKeys(thread).some((key) => keys.has(key)))
  if (existing) {
    await dispatch(activateThread(existing.id))
    return
  }
  const thread: ThreadRecord = {
    id: nanoid(),
    title: paper.title,
    identity,
    origin: record.activeThreadId,
    tool: 'cards',
    paper,
    data: {
      chat: [],
      layout: DEFAULT_LAYOUT,
      provider: backend,
      graph_ref: {
        seed: { id: paper.id, arxiv_id: paper.arxiv_id, title: paper.title },
        seed_ref: seed,
      },
    },
  }
  dispatch(
    threadActivated({
      explorationId: owner.id,
      thread,
      outgoingId: record.activeThreadId,
      outgoing: current.workspace,
    }),
  )
})

/**
 * Open a paper from wherever the reader is: into its graph when they are
 * already using the graph tool (wandering the map should stay on the map),
 * onto its card home from General, the chat, or another card home.
 *
 * Opened from a chat full screen that was only ever used to find it (the
 * landing chat, the rail's Papers ＋; `chats.searchOnly`), that chat goes
 * once the paper is on screen (Patrick, 2026-12-18): it was a search box,
 * not a conversation, and every paper left a `New chat` behind.
 *
 * @param seed     The paper reference.
 * @param provider The backend the reference belongs to, if not the selected one.
 */
export const seedPaper = createAsyncThunk<
  void,
  { seed: string; provider?: Provider },
  { state: NavigationState }
>('workspace/seedPaper', async (arg, { dispatch, getState }) => {
  const state = getState()
  const record = state.explorations.byId[state.explorations.activeId]
  const active = record?.threads.find((thread) => thread.id === record.activeThreadId)
  // The paper of the thread already on screen (v9.91.0): opening it again
  // went nowhere, as `[1]` did in the Knowledge Graph's chat, its course's
  // paper. Its cards, then, where any other paper's lands.
  const here = [
    active?.paper?.id,
    active?.data.graph_ref?.seed.id,
    active?.data.graph_ref?.seed_ref,
  ]
  if (active && here.includes(arg.seed) && threadTool(active) !== 'graph') {
    await dispatch(openTool('cards'))
    return
  }
  if (state.workspace.graph && threadTool(active) === 'graph') await dispatch(loadGraph(arg))
  else await dispatch(openPaper(arg))
  if (!active || active.identity) return
  const after = getState()
  const now = after.explorations.byId[record.id]
  const shown = now?.threads.find((thread) => thread.id === now.activeThreadId)
  const left = now?.threads.find((thread) => thread.id === active.id)
  // Only once the paper is on screen: a failed or superseded open stays in
  // the chat, its search still there to try again.
  if (!shown?.identity || !left || !searchOnly(after.transcript, left)) return
  dispatch(searchChatDropped(left.id))
  dispatch({ type: 'transcript/conversationDropped', payload: left.id })
})

/**
 * Show one of the active paper thread's surfaces — its cards, or a tool. The
 * graph tool builds the graph on first open; going back to the cards keeps
 * it in memory, so returning to the graph costs nothing.
 *
 * @param tool The surface to show.
 */
export const openTool = createAsyncThunk<void, ThreadTool, { state: NavigationState }>(
  'workspace/openTool',
  async (tool, { dispatch, getState }) => {
    dispatch(threadToolSet(tool))
    const { workspace, explorations } = getState()
    // Built under a provider the reader has since switched away from.
    const stale =
      workspace.graph !== null &&
      workspace.graphProvider !== undefined &&
      workspace.graphProvider !== workspace.provider
    if (
      tool === 'graph' &&
      (!workspace.graph || stale) &&
      workspace.seedRef &&
      !workspace.loading
    ) {
      // After a provider switch the thread may still be keyed by the old
      // provider (its lookup in flight, or failed): build onto it in place
      // rather than opening a twin.
      const record = explorations.byId[explorations.activeId]
      const active = record?.threads.find((thread) => thread.id === record.activeThreadId)
      const moved = active?.identity && !active.identity.startsWith(`${workspace.provider}:`)
      await dispatch(
        loadGraph({
          seed: workspace.seedRef,
          provider: workspace.provider,
          rebase: moved || stale ? active?.id : undefined,
        }),
      )
    }
  },
)

/**
 * Show a paper that cites this one in its Citation Graph, selected and
 * centred, building the graph first when it isn't yet. Criticisms quotes a
 * paper's most-cited citers, and the graph keeps only a cut of them (on
 * Attention, 6 of a card's 13), so a citer it lacks is added, with the
 * citation edge to the seed it has by construction, the way an expansion
 * adds a paper. Matched by id or arXiv id, so a citer already drawn under a
 * provider's other id isn't drawn twice.
 *
 * @param paper The citing paper, as a graph node (`rels: ['citation']`).
 */
export const showCiterInGraph = createAsyncThunk<void, GraphNode, { state: NavigationState }>(
  'workspace/showCiterInGraph',
  async (paper, { dispatch, getState }) => {
    await dispatch(openTool('graph'))
    const { graph, discoveredNodes } = getState().workspace
    if (!graph) return // the build failed; its own error shows
    const known = [...graph.nodes, ...discoveredNodes].find(
      (node) => node.id === paper.id || (!!paper.arxiv_id && node.arxiv_id === paper.arxiv_id),
    )
    if (!known) {
      dispatch(
        discoveryMerged({
          nodes: [paper],
          edges: [{ source: paper.id, target: graph.seed.id, type: 'citation' }],
        }),
      )
    }
    dispatch(graphFocusRequested(known?.id ?? paper.id))
  },
)

/** Delete a graph thread after moving its active canvas back to General.
 * @param threadId Thread to delete.
 */
export const deleteThread = createAsyncThunk<
  void,
  string,
  {
    state: {
      workspace: WorkspaceState
      explorations: ExplorationsState
      transcript: TranscriptState
    }
  }
>('workspace/deleteThread', async (threadId, { dispatch, getState }) => {
  const state = getState()
  const record = state.explorations.byId[state.explorations.activeId]
  const thread = record.threads.find((item) => item.id === threadId)
  if (!thread) return
  // An exploration can hold no chats (2026-12-18): beside a paper, the last
  // chat goes for good, and the dock offers Start chatting. Only an
  // exploration that is nothing but this chat starts it over (v9.3.0): a
  // fresh `New chat` takes its place, as there'd be nothing to show. A new
  // thread, not the old one emptied, so the titler names it from its first
  // question again (it tries each thread id once).
  const generals = record.threads.filter((item) => !item.identity)
  const others = record.threads.filter((item) => item.id !== threadId)
  const replacement = others.length === 0 ? dispatch(generalChatAdded()).payload : null
  if (record.activeThreadId === threadId) {
    // Another chat first, else the first paper.
    const next = replacement ?? (generals.find((item) => item.id !== threadId) ?? others[0]).id
    await dispatch(activateThread(next))
  }
  dispatch({ type: 'explorations/threadRemoved', payload: threadId })
  dispatch({ type: 'transcript/conversationDropped', payload: threadId })
  // Added beside the old chat, it may have been numbered (`New chat (2)`).
  if (replacement) dispatch(threadRenamed({ id: replacement, title: NEW_CHAT_TITLE }))
})

/** Start another chat and open it (v8.31.0): the rail's Chats ＋, or its
 * Papers ＋ (`forPaper`), which also types `@` into the bar, ready to search.
 * Chats keep their transcripts, which is the point — a search's results can
 * stay up while the reader talks about something else.
 *
 * **An empty chat is reused** rather than joined by another: one the reader
 * opened with either ＋ and walked away from would otherwise pile up as
 * `New chat`s. Either way it is a chat, in the Chats group; what is typed in
 * it (the `@` included, or deleted) never moves it.
 * @param forPaper Open it ready to search for a paper.
 */
export const newGeneralChat = createAsyncThunk<
  void,
  { forPaper?: boolean } | undefined,
  { state: NavigationState }
>('workspace/newGeneralChat', async (options, { dispatch, getState }) => {
  const state = getState()
  const record = state.explorations.byId[state.explorations.activeId]
  const empty = record?.threads.find(
    (thread) =>
      awaitsTitle(thread) &&
      !thread.data.chat.length &&
      !state.transcript.byKey[thread.id]?.chat.length,
  )
  const threadId = empty?.id ?? dispatch(generalChatAdded()).payload
  if (options?.forPaper) requestDraft('@', threadId)
  await dispatch(activateThread(threadId))
})

/** Start another chat in the dock (v9.0.0), from the docked panel's chat
 * picker: the view stays, and its assistant talks in the new chat. An empty
 * chat is reused, as the rail's ＋ does.
 */
export const newDockChat = createAsyncThunk<void, void, { state: NavigationState }>(
  'workspace/newDockChat',
  async (_, { dispatch, getState }) => {
    const state = getState()
    const record = state.explorations.byId[state.explorations.activeId]
    const empty = record?.threads.find(
      (thread) =>
        awaitsTitle(thread) &&
        !thread.data.chat.length &&
        !state.transcript.byKey[thread.id]?.chat.length,
    )
    dispatch(dockChatSet(empty?.id ?? dispatch(generalChatAdded()).payload))
  },
)

/**
 * Name a chat again from every question it holds (v8.31.0), as an
 * exploration's ↻ Re-summarize does: its first-exchange title goes stale as
 * the conversation wanders. The questions go without their `@` attachment
 * lines; a null title leaves the name alone. Chats only: a paper thread's
 * natural name is its paper's. Shared by the rail's ⋮ and (v9.31.0) the
 * dock's ↻.
 *
 * @param chatId The chat.
 * @returns Whether it was renamed.
 */
export const resummarizeChat = createAsyncThunk<boolean, string, { state: NavigationState }>(
  'workspace/resummarizeChat',
  async (chatId, { dispatch, getState }) => {
    const state = getState()
    const thread = Object.values(state.explorations.byId)
      .flatMap((record) => record.threads)
      .find((each) => each.id === chatId)
    if (!thread || thread.identity) return false
    const record = Object.values(state.explorations.byId).find((each) =>
      each.threads.includes(thread),
    )
    // Each question saying what it was about, a lecture's that it asked for one.
    const questions = titlerTurns(chatTurns(state.transcript, thread), record, true)
    if (!questions.length) return false
    const title = await titleForConversation(questions)
    if (!title) return false
    dispatch(threadRenamed({ id: chatId, title }))
    return true
  },
)

/** Open a thread the way the rail does: a paper thread comes back on the
 * tool it was left on, and a second click, on the thread already on screen,
 * goes up to its cards (Patrick, 2026-10-30). From v8.16.0 until then every
 * rail click landed on the cards. Opening a paper *for* a tool (the panel's
 * "Explore in a thread", a citation's graph icon) goes through
 * `seedPaper`/`openPaper` instead and keeps landing on that tool.
 * @param threadId The thread to show.
 */
export const openThread = createAsyncThunk<void, string, { state: NavigationState }>(
  'workspace/openThread',
  async (threadId, { dispatch, getState }) => {
    const { explorations } = getState()
    if (explorations.byId[explorations.activeId]?.activeThreadId === threadId)
      dispatch(threadCardsShown(threadId))
    else await dispatch(activateThread(threadId))
  },
)

/** Open a paper thread on its cards, wherever it was left. Setting the tool
 * first means a thread that rested on its graph never rebuilds it here.
 * @param threadId The thread to show.
 */
const openThreadOnCards = createAsyncThunk<void, string, { state: NavigationState }>(
  'workspace/openThreadOnCards',
  async (threadId, { dispatch }) => {
    dispatch(threadCardsShown(threadId))
    await dispatch(activateThread(threadId))
  },
)

/** Open the chat an attached chip or a `Context from` link names, as the rail
 * does (v9.0.0: a chat is a thread of its own; until then a paper thread's
 * tool could be one).
 * @param key The chat's key, its thread's id (`store/chats`).
 */
export const openChat = createAsyncThunk<void, string, { state: NavigationState }>(
  'workspace/openChat',
  async (key, { dispatch }) => {
    await dispatch(openThread(key))
  },
)

/** Go where a question was asked (v9.0.0): its tag's paper, on the tool it was
 * asked beside; or for General, the chat it is in, full screen. A question
 * about several papers (stage 4c) has no one view: its tag goes to its first
 * paper's cards, and each title in it to that paper's. A tag whose paper has
 * since been deleted goes nowhere. Any tag that goes somewhere outside Skylab
 * closes Skylab, even onto the view behind it.
 * @param target The question's tag, and the chat it is in.
 * @param target.tag Where it was asked; absent for General.
 * @param target.chatId The chat holding it.
 */
export const openTag = createAsyncThunk<
  void,
  { tag?: TurnTag; chatId: string },
  { state: NavigationState }
>('workspace/openTag', async ({ tag, chatId }, { dispatch, getState }) => {
  if (!tag) {
    // Out of the library's viewer too, when the chat is behind it (v9.63.0).
    requestSourceClose()
    requestSkylabClose()
    await dispatch(activateThread(chatId))
    return
  }
  // A Skylab question (v9.21.0) names a file, not a paper: the shell opens
  // Skylab there.
  if (tag.tool === 'skylab') {
    if (tag.path) requestSkylabOpen(tag.path)
    return
  }
  // A library question (v9.31.0) names a source: the shell opens it, on its
  // Knowledge Graph when it was asked there, else where it was left. Taken
  // out of this exploration since, it's added back (App's `showSource`;
  // v10.12.0, Patrick: the tag says so, and a click brings it back); gone
  // from the library, the shell finds nothing to open.
  if (tag.tool === 'library') {
    if (tag.sourceId) requestSkylabClose()
    if (tag.sourceId && tag.sourceTool === 'knowledge') requestSourceKnowledge(tag.sourceId)
    else if (tag.sourceId) requestSourceOpen(tag.sourceId)
    return
  }
  // Where it was asked, found again (v10.12.0, `tagThread`): the paper's
  // thread, or another of the same paper. Gone, the paper is opened here
  // again by the id its tag stamped (`tagReopening`); a tag from before
  // keys names no paper, and goes nowhere.
  if (!tagThread(getState().explorations.byId[getState().explorations.activeId], tag)) {
    const reopening = tagReopening(tag)
    if (!reopening) return
    await dispatch(openPaper(reopening))
  }
  const { explorations } = getState()
  const record = explorations.byId[explorations.activeId]
  const paper = tagThread(record, tag)
  if (!paper) return
  // Out of the library's viewer, even onto the paper already behind it.
  requestSourceClose()
  // Out of Skylab too (2026-12-27, Patrick: the tag should show the view it
  // names). The shell closes Skylab when the thread or tool changes, but a
  // tag naming the view already behind Skylab changes neither.
  requestSkylabClose()
  if (tag.tool === 'across') {
    if (record.activeThreadId !== paper.id || threadTool(paper) !== 'cards')
      await dispatch(openThreadOnCards(paper.id))
    return
  }
  if (record.activeThreadId !== paper.id) await dispatch(openThreadOnCards(paper.id))
  if (threadTool(paper) !== tag.tool || record.activeThreadId !== paper.id)
    await dispatch(openTool(tag.tool))
})

/** Go back to another thread's tool (2027-01-01): a lesson whose figure
 * opened a library source's Reader, or another paper's. A source is the
 * shell's to show; a paper comes out from behind any source open over it.
 * @param target Where to.
 * @param target.threadId The thread.
 * @param target.tool Its tool.
 */
export const goBackTo = createAsyncThunk<
  void,
  { threadId: string; tool: ThreadTool },
  { state: NavigationState }
>('workspace/goBackTo', async ({ threadId, tool }, { dispatch, getState }) => {
  const record = () => {
    const { explorations } = getState()
    return explorations.byId[explorations.activeId]
  }
  const find = () => record()?.threads.find((each) => each.id === threadId)
  const thread = find()
  if (!thread) return
  const sourceId = threadSourceId(thread)
  if (sourceId) {
    if (tool === 'knowledge') requestSourceKnowledge(sourceId)
    else requestSourceReader(sourceId)
    return
  }
  requestSourceClose()
  if (record()?.activeThreadId !== threadId) await dispatch(activateThread(threadId))
  const now = find()
  if (now && threadTool(now) !== tool) await dispatch(openTool(tool))
})

/** Activate a sibling, rebuilding only when its graph is not in memory.
 * @param threadId The thread to show.
 */
export const activateThread = createAsyncThunk<
  void,
  string,
  {
    state: {
      workspace: WorkspaceState
      explorations: ExplorationsState
      transcript: TranscriptState
    }
  }
>('workspace/activateThread', async (threadId, { dispatch, getState }) => {
  const state = getState()
  const owner = state.explorations.byId[state.explorations.activeId]
  const thread = owner.threads.find((item) => item.id === threadId)
  if (!thread || threadId === owner.activeThreadId) return
  const pending = state.transcript.byKey[threadId]?.pendingDiscoveries
  dispatch(
    threadActivated({
      explorationId: owner.id,
      thread,
      outgoingId: owner.activeThreadId,
      outgoing: state.workspace,
    }),
  )
  if (pending?.nodes.length && getState().workspace.graph) {
    dispatch(discoveryMerged(pending))
    dispatch({ type: 'transcript/pendingDiscoveriesDrained', payload: threadId })
  }
  if (dispatch(resumeGraphBuild(threadId))) return
  // Only a thread resting on its graph rebuilds; one on its cards waits for
  // the reader to open the graph card.
  if (threadTool(thread) === 'graph' && !thread.workspace?.graph && thread.data.graph_ref) {
    await dispatch(
      loadGraph({ seed: thread.data.graph_ref.seed_ref, provider: thread.data.provider }),
    ).unwrap()
  }
})

/**
 * Move a paper thread whose graph isn't on screen (its cards, or its course)
 * onto another provider in place: look the paper up under the new backend,
 * then rebase the thread onto what came back (`threadRebased`). Nothing is
 * built; the graph follows when the reader opens it (`openTool`). A thread
 * that already holds the new identity is resumed instead.
 *
 * @param threadId The active paper thread.
 * @param seed     The paper reference, by arXiv id where there is one.
 * @param provider The backend to move it to.
 */
export const rebasePaper = createAsyncThunk<
  void,
  { threadId: string; seed: string; provider: Provider },
  { state: NavigationState }
>('workspace/rebasePaper', async ({ threadId, seed, provider }, { dispatch, getState }) => {
  const paper = await fetchPaperDetail(seed, provider)
  const state = getState()
  const record = state.explorations.byId[state.explorations.activeId]
  if (record?.activeThreadId !== threadId) return
  const identity = `${provider}:${paper.id}`
  const twin = record.threads.find((thread) => thread.identity === identity)
  if (twin) {
    await dispatch(activateThread(twin.id))
    return
  }
  dispatch(
    threadRebased({
      threadId,
      identity,
      provider,
      graphRef: {
        seed: { id: paper.id, arxiv_id: paper.arxiv_id, title: paper.title },
        seed_ref: seed,
      },
      paper,
    }),
  )
})

/**
 * Switch the academic-data backend, moving the open paper thread with it.
 *
 * **In place since v8.28.1.** A thread is keyed by provider + seed, so the
 * switch used to find no thread for the new identity and open a new one,
 * leaving the reader's chats and course behind in the old thread. Now the
 * thread the reader is in is rebuilt under the new provider and rebased onto
 * it (`loadGraph`'s `rebase`, `rebasePaper` on a card home), keeping its id,
 * title, chats and course. Only a graph **on screen** rebuilds right away;
 * on the cards or the course one paper lookup moves the thread, the loaded
 * graph is dropped, and it rebuilds under the new provider when opened
 * (Patrick: "the citation graph can update when clicked on or if the user is
 * already in view"). On General there is nothing to move: the choice just
 * applies to the next search.
 *
 * The rebuild goes by the seed's arXiv id when it has one — the one reference
 * both providers read natively. `seedRef` is whatever the current graph was
 * requested by, which after a search pick is a raw node id of the provider
 * being left (an S2 paperId, an OpenAlex `W…`); the backend translates those,
 * but at the cost of a round-trip to the old provider.
 *
 * @param provider The backend to switch to ('s2' / 'openalex').
 */
export const switchProvider = createAsyncThunk<void, Provider, { state: NavigationState }>(
  'workspace/switchProvider',
  async (provider, { dispatch, getState }) => {
    const state = getState()
    const { provider: current, seedRef, graph } = state.workspace
    if (provider === current) return
    const record = state.explorations.byId[state.explorations.activeId]
    const active = record?.threads.find((thread) => thread.id === record.activeThreadId)
    const seed = active?.paper?.arxiv_id || graph?.seed.arxiv_id || seedRef
    if (!active?.identity || !seed) {
      dispatch(providerSet(provider))
      return
    }
    if (graph && threadTool(active) === 'graph') {
      await dispatch(loadGraph({ seed, provider, rebase: active.id }))
      return
    }
    // Not looking at the graph: move the thread now, and leave the graph
    // where it is — `openTool` rebuilds it on open if the providers still
    // differ, so switching away and back again rebuilds nothing.
    dispatch(providerSet(provider))
    dispatch(seedRefSet(seed))
    await dispatch(rebasePaper({ threadId: active.id, seed, provider }))
  },
)

/** A saved chat turn or lecture beat as it may appear on disk: `graphRefs` /
 *  `graph_refs` on anything saved from v6.12.0 on, the older bare `refs` on
 *  everything before. */
type LegacyRefs = { refs?: Record<string, string> }

/**
 * Carry a saved chat turn's `[n]` → node-id map onto the current field name.
 * Saves predating the `refs` → `graphRefs` rename are still out there, and a
 * silently dropped map is the worst outcome: the turn restores looking fine,
 * with every citation reduced to inert text.
 *
 * @param message The saved chat turn.
 * @returns The turn with `graphRefs` populated from whichever key it carries.
 */
export function withGraphRefs<Message extends { graphRefs?: Record<string, string> }>(
  message: Message,
): Message {
  const legacy = (message as Message & LegacyRefs).refs
  return message.graphRefs || !legacy ? message : { ...message, graphRefs: legacy }
}

/**
 * The lecture-beat twin of `withGraphRefs`. Beats are wire objects, so their
 * field is snake_case (`graph_refs`) — the older saves carry `refs` there too.
 *
 * @param beat The saved lecture beat.
 * @returns The beat with `graph_refs` populated from whichever key it carries.
 */
function withBeatGraphRefs(beat: Beat): Beat {
  const legacy = (beat as Beat & LegacyRefs).refs
  return beat.graph_refs || !legacy ? beat : { ...beat, graph_refs: legacy }
}

/**
 * The order a pre-v7.17.0 save's cached lectures are preferred in, when the
 * save doesn't say which one was on screen. `history` first because it was
 * the default mode and the one most saves hold.
 */
const LEGACY_MODE_ORDER = ['history', 'intuition', 'evolution', 'frontier', 'bridge'] as const

/**
 * Fold a save's lecture into the transcript as a turn, whatever era the save
 * is from.
 *
 * **Why this is a fold and not a load.** Every save written before v7.21.0
 * holds its lecture in a slot *beside* the conversation, because that is where
 * a lecture lived when a button produced it. There is no slot any more — a
 * lecture is a turn — so a restore either converts the old shape or silently
 * throws the reader's lecture away. It converts.
 *
 * Three source shapes exist. A **v7.17.0-era** save carries a single `lecture`
 * array. A **v6-era** save carries a per-mode cache (`lectures`) plus the mode
 * that was on screen (`activeMode`) — up to four lectures where one turn is
 * wanted, so the shown one wins, falling back to the first played mode in
 * `LEGACY_MODE_ORDER`. An **ancient** save carries a flat `beats` array from
 * before per-mode caching existed. Dropping a v6 save's extra modes is the
 * honest trade: they narrate a scope the reader no longer has, and the
 * alternative is restoring four lectures nobody asked for.
 *
 * The turn has **no preceding user turn**, deliberately. A button lecture was
 * never asked for in words, and inventing a `/lecture summary` the reader never
 * typed would put words in their mouth — and claim a framing the save does not
 * record. It also carries no `routedTo`, so the transcript offers no reroute:
 * there was no guess to undo.
 *
 * @param data    The saved session payload.
 * @param migrate The per-beat transform to apply (graph-ref backfill).
 * @returns The turn to append, or null when the save holds no lecture.
 */
export function restoredLectureTurn(
  data: SessionData,
  migrate: (beat: Beat) => Beat = withBeatGraphRefs,
): ChatMsg | null {
  /**
   * The turn a set of beats and their `[Sn]` index become.
   *
   * @param beats      The saved lecture's beats, in order.
   * @param sourceRefs Its `[Sn]` marker index, empty when the save has none.
   * @returns The assistant turn to append.
   */
  const turn = (beats: Beat[], sourceRefs: Record<string, SourceRef>): ChatMsg => ({
    role: 'assistant',
    // Empty because a lecture's prose lives in its beats. `ChatMessage`
    // renders the beat list where an answer's text would go.
    text: '',
    beats: beats.map(migrate),
    sourceRefs,
  })
  if (data.lecture?.length) {
    // v7.17.0 shape: `lectureSources` is the marker index itself.
    return turn(data.lecture, (data.lectureSources ?? {}) as Record<string, SourceRef>)
  }
  const cache = data.lectures ?? {}
  const played = LEGACY_MODE_ORDER.filter((mode) => cache[mode]?.length)
  const mode = (data.activeMode && cache[data.activeMode]?.length && data.activeMode) || played[0]
  if (mode) {
    // v6-era shape: `lectureSources` is keyed by mode, so index into it with
    // the mode whose lecture we just chose.
    const byMode = (data.lectureSources ?? {}) as Partial<Record<string, Record<string, SourceRef>>>
    return turn(cache[mode] ?? [], byMode[mode] ?? {})
  }
  // Ancient: a flat, un-attributed beats array. Saves from before structured
  // library citations carry no source maps at all; their beats' `[Sn]` markers
  // (if any) degrade to raw text, as designed.
  return data.beats?.length ? turn(data.beats, {}) : null
}

/**
 * Save the current exploration. The store IS the source of truth.
 *
 * **A graphless exploration is a normal save.** This used to throw
 * `No graph to save yet.`, which — once the landing chat became the front
 * door — meant a long conversation held before any graph existed could not
 * be stored at all. That refusal was the data loss the autosave exists to
 * end, so it is gone.
 *
 * What goes on the wire is the *conversation* plus a `graph_ref`, not the
 * graph: reopening rebuilds it (see `activateThread` and
 * `shell/useExplorations`). The discovery arrays
 * are the deliberate exception — no rebuild can reproduce a paper the agent
 * found mid-chat, so those travel with the conversation that produced them.
 */
export const saveWorkspace = createAsyncThunk<
  SavedSessionMeta,
  { name: string; id?: string },
  { state: { workspace: WorkspaceState; transcript: TranscriptState } }
>('workspace/save', ({ name, id }, { getState }) =>
  saveSession(buildSaveBody(getState(), name, id)),
)

/**
 * Build the save body from a store snapshot — **synchronously, and from the
 * state you hand it**, not from whatever the store holds later.
 *
 * That distinction is the whole reason this is a separate function. Leaving
 * an exploration flushes a save and then immediately clears the workspace;
 * because the autosave has to await a name before it can POST, a body built
 * inside the request would be assembled *after* the clear and would write an
 * empty blob over the conversation being left. The caller snapshots first,
 * awaits second.
 *
 * @param state The two slices to save, read at the moment of the call.
 * @param name  The exploration's name.
 * @param id    The row to overwrite; omit to create one.
 * @returns The POST body for `saveSession`.
 */
/**
 * Settle anything still in flight on a turn before it is written to disk.
 *
 * **A saved turn is never mid-stream**, because nothing that reads a saved
 * blob can resume the request that was running when it was written. Leaving
 * an exploration flushes a save and then aborts its streams, so without this
 * a turn interrupted mid-answer is persisted with `pending: true` traces —
 * and reopening it shows a chip that says "Searching the web…", with a live
 * spinner, forever.
 *
 * The partial answer itself is kept: it is real work the reader may still
 * want. Only the *claim that something is still happening* is corrected — a
 * pending step becomes an unfinished one, which the transcript already
 * renders honestly ("Tried the web").
 *
 * @param chat The conversation as it stands in the store.
 * @returns The same turns, with no step left claiming to be in progress.
 */
export function settleInFlight(chat: ChatMsg[]): ChatMsg[] {
  const last = chat.length - 1
  return chat.map((turn, index) => {
    const settled = turn.trace?.some((step) => step.pending)
      ? {
          ...turn,
          trace: turn.trace.map((step) =>
            step.pending ? { ...step, pending: false, ok: false } : step,
          ),
        }
      : turn
    // **The commonest failure of all is recorded here**, not by the stream:
    // the reader closed the tab (or the exploration) mid-answer, so the client
    // never reached the end of the run to mark it. This save IS that moment —
    // the flush on `pagehide` — and a turn being written with a trace, no
    // prose, and nothing left to produce it has plainly not finished. Only the
    // last turn qualifies: an empty assistant turn earlier in the transcript
    // would already carry its own marker.
    if (
      index === last &&
      settled.role === 'assistant' &&
      !settled.text &&
      !settled.beats?.length &&
      !settled.failed
    ) {
      return { ...settled, failed: 'This answer stopped before it finished.' }
    }
    return settled
  })
}

export function buildSaveBody(
  state: { workspace: WorkspaceState; transcript: TranscriptState },
  name: string,
  id?: string,
): SaveSessionBody {
  const { workspace, transcript } = state
  // Read directly rather than through `selectConversation`: transcript.ts
  // imports this module's actions at slice-creation time, so a value import
  // back would close a cycle. The type import above is erased and safe.
  const conversation: Conversation | undefined = transcript.byKey[transcript.activeKey]
  const graph = workspace.graph
  return {
    id,
    name,
    // A graph on screen but no seedRef would be unrebuildable, so the
    // reference is what gates `graph_ref` — not the graph's presence.
    graph_ref:
      graph && workspace.seedRef
        ? { seed: graph.seed, seed_ref: workspace.seedRef, n_nodes: graph.nodes.length }
        : undefined,
    viewFilters: workspace.viewFilters,
    selectedNodeIds: workspace.selectedNodeIds,
    layout: workspace.layout,
    provider: workspace.provider,
    // cleanNode strips the researcher's per-conversation idx from discovered nodes.
    discovered_nodes: workspace.discoveredNodes.map((node) => cleanNode(node as VNode)),
    discovered_edges: workspace.discoveredEdges,
    // Lectures ride along inside the turns that hold them. The `lecture` /
    // `lectureSources` slot fields, and the older `lectures` per-mode cache
    // and `activeMode`, are **read on restore and never written** since
    // v7.21.0 — see `restoredLectureTurn`.
    chat: settleInFlight(conversation?.chat ?? []),
  }
}

/** Restore a thread's own workspace, including its retained discoveries.
 * @param thread Thread being displayed.
 * @param epoch Remount generation for local component state.
 * @returns Workspace belonging only to this thread.
 */
function workspaceForThread(thread: ThreadRecord, epoch: number): WorkspaceState {
  // A parked workspace was captured mid-navigation — often by the very
  // `openPaper` that is leaving it — so its in-flight markers belong to the
  // moment it was parked, never to its return.
  if (thread.workspace)
    return {
      ...thread.workspace,
      epoch,
      loading: false,
      loadRequestId: undefined,
      buildProgress: null,
      openRequestId: undefined,
      error: null,
    }
  const data = thread.data
  const graph =
    data.nodes?.length && data.seed
      ? {
          seed: { ...data.seed, arxiv_id: data.seed.arxiv_id ?? null },
          nodes: foldRetiredNodeRels(data.nodes),
          edges: foldRetiredEdgeTypes(data.edges ?? []),
          counts: countRels(data.nodes),
        }
      : null
  return {
    ...initialState,
    epoch,
    graph,
    seedRef: data.graph_ref?.seed_ref ?? data.seed?.id ?? null,
    discoveredNodes: data.discovered_nodes ?? [],
    discoveredEdges: data.discovered_edges ?? [],
    provider: data.provider ?? 's2',
    graphProvider: data.provider ?? 's2',
    layout: data.layout ?? DEFAULT_LAYOUT,
    viewFilters: data.viewFilters,
    selectedNodeIds: data.selectedNodeIds ?? [],
  }
}

const workspaceSlice = createSlice({
  name: 'workspace',
  initialState,
  reducers: {
    /** Keep each thread's declutter choices when its canvas is unmounted.
     * @param state Workspace state.
     * @param action Current filter values.
     */
    viewFiltersSet(state, action: PayloadAction<WorkspaceState['viewFilters']>) {
      state.viewFilters = action.payload
    },

    /**
     * Merge a discovery event, deduped against the graph and prior finds.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the discovered nodes and edges.
     */
    discoveryMerged(state, action: PayloadAction<{ nodes: GraphNode[]; edges: GraphEdge[] }>) {
      const knownIds = new Set([
        ...(state.graph?.nodes ?? []).map((node) => node.id),
        ...state.discoveredNodes.map((node) => node.id),
      ])
      for (const node of action.payload.nodes) {
        if (knownIds.has(node.id)) continue
        knownIds.add(node.id)
        state.discoveredNodes.push(node)
      }
      const edgeKey = (edge: GraphEdge) => `${edge.source}|${edge.target}|${edge.type}`
      const knownEdges = new Set(
        [...(state.graph?.edges ?? []), ...state.discoveredEdges].map(edgeKey),
      )
      for (const edge of action.payload.edges) {
        if (knownEdges.has(edgeKey(edge))) continue
        knownEdges.add(edgeKey(edge))
        state.discoveredEdges.push(edge)
      }
    },
    /**
     * Undo one of a paper's Expand hops (v8.18.0): reclicking its ✓ takes
     * away the edges it added and every discovered paper the graph can no
     * longer reach (see `graph/expansions.ts`'s `withoutHop`).
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the expanded paper and the hop.
     */
    expansionUndone(state, action: PayloadAction<{ nodeId: string; hop: ExpandHop }>) {
      if (!state.graph) return
      const { nodes, edges } = withoutHop(
        action.payload.nodeId,
        action.payload.hop,
        state.graph,
        state.discoveredNodes,
        state.discoveredEdges,
      )
      state.discoveredNodes = nodes
      state.discoveredEdges = edges
    },
    /**
     * Switch the graph layout (Force ↔ Timeline).
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the layout mode.
     */
    layoutSet(state, action: PayloadAction<GraphLayout>) {
      state.layout = action.payload
    },
    /**
     * Set the academic-data backend (the header dropdown). Prefer the
     * `switchProvider` thunk, which also re-seeds the current graph.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the provider.
     */
    providerSet(state, action: PayloadAction<Provider>) {
      state.provider = action.payload
    },
    /**
     * The reference a card-home thread now rests on, after a provider switch
     * moved it (`rebasePaper`), so a later graph build asks for the new one.
     * @param state Workspace state.
     * @param action The seed reference.
     */
    seedRefSet(state, action: PayloadAction<string>) {
      state.seedRef = action.payload
    },
    /**
     * Clear what a provider switch leaves meaningless (`loadGraph`'s
     * `rebase`): the agent's finds and the selection hold the old provider's
     * ids. The epoch bump remounts the canvas for the graph that follows.
     * @param state Workspace state.
     */
    rebaseCleared(state) {
      state.discoveredNodes = []
      state.discoveredEdges = []
      state.selectedNodeIds = []
      state.visibleNodeIds = []
      state.epoch += 1
    },
    /**
     * A build-stage frame from the SSE build stream (see `loadGraph`).
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the `{done, total, label}` stage.
     */
    buildProgressSet(state, action: PayloadAction<BuildProgress>) {
      state.buildProgress = action.payload
    },
    /** The thread on screen has a build running already (`resumeGraphBuild`).
     * @param state Workspace state.
     * @param action The build's request id, and the stage it has reached.
     */
    graphBuildResumed(
      state,
      action: PayloadAction<{ requestId: string; progress: BuildProgress | null }>,
    ) {
      state.loadRequestId = action.payload.requestId
      state.loading = true
      state.buildProgress = action.payload.progress
    },
    /** The build was stopped from its card (2026-12-28): no longer loading,
     * and its late answer or failure ignored (`loadRequestId`).
     * @param state Workspace state.
     */
    graphBuildCancelled(state) {
      state.loadRequestId = undefined
      state.loading = false
      state.buildProgress = null
      state.error = null
    },
    /**
     * GraphExplorer publishes the on-screen node ids here whenever its view
     * filter changes, so agent grounding tracks what's actually visible.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the visible node ids.
     */
    visibleNodesSet(state, action: PayloadAction<string[]>) {
      state.visibleNodeIds = action.payload
    },
    /**
     * Replace the hand-picked selection wholesale (a fresh marquee drag). The
     * ids come pre-filtered to what's visible, so grounding intersects cleanly.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the newly selected node ids.
     */
    nodeSelectionSet(state, action: PayloadAction<string[]>) {
      state.selectedNodeIds = [...new Set(action.payload)]
    },
    /**
     * Ask the Citation Graph to select and centre a paper (or drop the ask).
     *
     * @param state  The slice state (mutated via immer).
     * @param action The paper's node id, or null once the graph has acted.
     */
    graphFocusRequested(state, action: PayloadAction<string | null>) {
      state.focusRequest = action.payload ?? undefined
    },
    /**
     * Union more ids into the selection (a shift-held marquee drag adds a
     * cluster to what's already picked), deduped against the current set.
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the ids to add.
     */
    nodeSelectionAdded(state, action: PayloadAction<string[]>) {
      state.selectedNodeIds = [...new Set([...state.selectedNodeIds, ...action.payload])]
    },
    /**
     * Flip one node in/out of the selection (a shift-click on a single node).
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the node id to toggle.
     */
    nodeSelectionToggled(state, action: PayloadAction<string>) {
      const id = action.payload
      state.selectedNodeIds = state.selectedNodeIds.includes(id)
        ? state.selectedNodeIds.filter((other) => other !== id)
        : [...state.selectedNodeIds, id]
    },
    /**
     * Drop the whole hand-picked selection (the Clear button, or an alt-click
     * on empty canvas) — grounding falls back to the full visible set.
     *
     * @param state The slice state (mutated via immer).
     */
    nodeSelectionCleared(state) {
      state.selectedNodeIds = []
    },
    /**
     * New Exploration: back to the default no-graph state (the page-load
     * look). The epoch bump remounts the teacher panel for fresh run state.
     *
     * Carries the key of the conversation to open, so the transcript slice
     * can start a *new* one rather than wiping what is there — an exploration
     * left behind may still be streaming, and it stays in the rail.
     *
     * @param state   The slice state (mutated via immer).
     * @param _action Carries the new conversation's key, for the transcript
     *   slice — this reducer only needs to know that it happened.
     */
    workspaceCleared(state, _action: PayloadAction<{ conversationKey: string }>) {
      state.openRequestId = undefined
      state.graph = null
      state.seedRef = null
      state.discoveredNodes = []
      state.discoveredEdges = []
      state.visibleNodeIds = []
      state.selectedNodeIds = []
      state.layout = DEFAULT_LAYOUT
      state.error = null
      state.epoch += 1
    },
    /**
     * The shared search/graph error overlay (null clears it).
     *
     * @param state  The slice state (mutated via immer).
     * @param action Carries the message, or null to clear.
     */
    errorSet(state, action: PayloadAction<string | null>) {
      state.error = action.payload
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(explorationOpened, (state, action) => {
        const thread = action.payload.threads.find(
          (item) => item.id === action.payload.activeThreadId,
        )!
        return workspaceForThread(thread, state.epoch + 1)
      })
      .addCase(threadActivated, (state, action) => ({
        ...workspaceForThread(action.payload.thread, state.epoch + 1),
        loadRequestId: action.payload.requestId,
      }))
      .addCase(openPaper.pending, (state, action) => {
        state.openRequestId = action.meta.requestId
        state.error = null
      })
      .addCase(openPaper.fulfilled, (state, action) => {
        if (state.openRequestId === action.meta.requestId) state.openRequestId = undefined
      })
      .addCase(openPaper.rejected, (state, action) => {
        if (state.openRequestId !== action.meta.requestId) return
        state.openRequestId = undefined
        state.error = action.error.message ?? 'Could not open that paper'
      })
      .addCase(loadGraph.pending, (state, action) => {
        // A graph build started after a paper lookup is the newer choice.
        state.openRequestId = undefined
        state.loadRequestId = action.meta.requestId
        state.loading = true
        state.buildProgress = null
        state.error = null
      })
      .addCase(loadGraph.fulfilled, (state, action) => {
        if (state.loadRequestId !== action.meta.requestId) return
        state.loadRequestId = undefined
        state.graph = action.payload
        state.buildProgress = null
        // The reference actually requested — refresh must re-fetch with this
        // same string to bust the exact snapshot the server keyed.
        state.seedRef = action.meta.arg.seed

        // Cleared until GraphExplorer republishes this graph's visible set —
        // never carry the previous graph's ids into the new one's grounding.
        state.visibleNodeIds = []
        // Thread activation already restored its selection and remounted the
        // canvas. Refreshing this same graph keeps that thread's view intact.
        if (action.meta.arg.provider) state.provider = action.meta.arg.provider
        state.graphProvider = action.meta.arg.provider ?? state.provider
        state.loading = false
      })
      .addCase(loadGraph.rejected, (state, action) => {
        if (state.loadRequestId !== action.meta.requestId) return
        state.loadRequestId = undefined
        state.loading = false
        state.buildProgress = null
        state.error = action.error.message ?? 'Failed to load graph'
      })
  },
})

export const {
  discoveryMerged,
  expansionUndone,
  viewFiltersSet,
  layoutSet,
  providerSet,
  seedRefSet,
  buildProgressSet,
  graphBuildCancelled,
  visibleNodesSet,
  nodeSelectionSet,
  graphFocusRequested,
  nodeSelectionAdded,
  nodeSelectionToggled,
  nodeSelectionCleared,
  errorSet,
  workspaceCleared,
} = workspaceSlice.actions
export default workspaceSlice.reducer

// --- Selectors ---------------------------------------------------------------

type StateWithWorkspace = { workspace: WorkspaceState }

/**
 * The whole workspace slice (graph, discoveries, layout, load state).
 *
 * @param state The root state.
 * @returns The workspace slice.
 */
export const selectWorkspace = (state: StateWithWorkspace) => state.workspace

/** The full seed node (the stream bodies need every Node field, not the
 * GraphResponse's compact seed header). */
export const selectSeedNode = createSelector(
  (state: StateWithWorkspace) => state.workspace.graph,
  (graph) => graph?.nodes.find((node) => node.is_seed) ?? null,
)

/**
 * The **default scope** — the priority list of `scope/resolve.ts` with no
 * message in play: the hand-picked selection when there is one, else the
 * papers passing the view filters. What the teacher panel's readouts show,
 * and what `useConversation.send` resolves *from* when the router reads
 * nothing off the message. The v7.17.0 selectors this replaced
 * (`selectGroundingNodes`, `selectLectureNodes`) intersected the selection
 * with the visible set and kept hidden discoveries for the researcher only;
 * both rules are gone — the selection stands whatever the filters do, and a
 * discovery is in scope on the same terms as any other paper.
 */
export const selectScope = createSelector(
  (state: StateWithWorkspace) => state.workspace.graph,
  (state: StateWithWorkspace) => state.workspace.discoveredNodes,
  (state: StateWithWorkspace) => state.workspace.visibleNodeIds,
  (state: StateWithWorkspace) => state.workspace.selectedNodeIds,
  (graph, discovered, visibleNodeIds, selectedNodeIds): ResolvedScope =>
    resolveScope(null, graph, discovered, visibleNodeIds, selectedNodeIds),
)

/**
 * The hand-picked selection as a Set, for the canvas's selection ring and
 * dimming (and any count readout). Empty when nothing is picked.
 *
 * @param state The root state.
 * @returns The selected node ids as a Set.
 */
export const selectNodeSelectionSet = createSelector(
  (state: StateWithWorkspace) => state.workspace.selectedNodeIds,
  (selectedNodeIds) => new Set(selectedNodeIds),
)

/** Legend flags: any agent-discovered papers on the canvas (dashed ring),
 * incl. a restored session's; any from ungrounded topic search (pink). */
/**
 * Every paper id the workspace currently holds — the built graph plus whatever
 * the agent has pulled in since. What a transcript's `[n]` citation is checked
 * against before it renders as a live control: since a chat-seeded jump keeps
 * the conversation across a graph change, an older answer can cite papers that
 * are no longer anywhere on screen, and a chip that silently highlights nothing
 * is worse than one that says so.
 *
 * Deliberately the *loaded* set, not the *visible* one (`visibleNodeIds`): the
 * question is "does this paper exist here", not "is it past the year slider" —
 * keying on the filters would flicker chips grey and blue as a slider is
 * dragged.
 */
export const selectWorkspaceNodeIds = createSelector(
  (state: StateWithWorkspace) => state.workspace.graph,
  (state: StateWithWorkspace) => state.workspace.discoveredNodes,
  (graph, discovered) =>
    new Set([...(graph?.nodes ?? []).map((node) => node.id), ...discovered.map((node) => node.id)]),
)

/**
 * Every edge on the graph — the built snapshot's plus anything the agent has
 * discovered since.
 *
 * Sent with a lecture request, because edges are the only thing that can
 * answer "is this paper a neighbour **of the seed**". A node's `rels` records
 * what its relation *is*, never what it is *to*, so once `expand_node` could
 * grow the graph past its seed, a paper hanging off a reference was
 * indistinguishable from one the seed actually cites — and the history
 * lecture narrated both. See the backend's `_story_nodes`.
 *
 * Deliberately NOT filtered to the visible/selected set: the backend only
 * looks at edges touching the seed, and the node filter is applied to `nodes`
 * anyway. Filtering here would just be a second place to get it wrong.
 */
export const selectGraphEdges = createSelector(
  (state: StateWithWorkspace) => state.workspace.graph,
  (state: StateWithWorkspace) => state.workspace.discoveredEdges,
  (graph, discovered) => [...(graph?.edges ?? []), ...discovered],
)

/**
 * Stop the graph build on screen (2026-12-28, Patrick: every loading card
 * can be dismissed). Its request is aborted and the card goes; a graph
 * already on screen stays.
 *
 * @returns The thunk.
 */
export function cancelGraphBuild() {
  return (
    dispatch: (action: PayloadAction<undefined>) => void,
    getState: () => StateWithWorkspace,
  ): void => {
    const requestId = getState().workspace.loadRequestId
    if (requestId) {
      BUILDS.get(requestId)?.controller.abort()
      endBuild(requestId)
    }
    dispatch(graphBuildCancelled())
  }
}
