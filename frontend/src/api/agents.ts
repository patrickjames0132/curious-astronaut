/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The AI teacher: streaming lecture, and agentic Q&A with a graph or without.
 * Since v9.0.0 every one of them is the one assistant (`POST /api/assistant`)
 * asked from a different view: the functions here keep the shapes the panels
 * call and say which view they ask from. Each is a `text/event-stream` POST
 * decoded through the shared readSSE.
 *
 * (Named `agents` to match the backend's `routes/agents.py` and the `agents`
 * package behind it — every stream here is a workflow of the agents
 * orchestrator.)
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { request } from './fetch'
import { readSSE } from './sse'
import type { GraphNode, GraphEdge, Provider } from './graph'
import type { PdfPlace } from './reader'
import type { CellEvent, SkylabHome } from './skylab'
import type { KnowledgePaper } from './knowledge'
import type { VisualChat } from '../visuals/jobs'

/**
 * Where a question is asked from (v9.0.0), and what that view lends the
 * assistant. The backend reads the view to decide which workflows may run
 * and which tools the researcher gets (its screen → tools table,
 * `agents/orchestrators/assistant/views.py`): only `general` searches the
 * literature, only `citations` lectures over a graph, only `reader` gives a
 * guided read.
 */
export type AssistantView =
  | {
      kind: 'general'
      /** The bar's paper filters, which bound the researcher's paper search. */
      year_from?: number
      year_to?: number
      fields?: string[]
    }
  | {
      kind: 'citations'
      seed: GraphNode
      /** The graph in scope: what the reader has on screen. */
      nodes: GraphNode[]
      framing?: LectureFraming
      /** A lecture bridging the seed to this paper. */
      bridge?: GraphNode
    }
  | { kind: 'knowledge'; course: CourseContext }
  /** Several of the exploration's papers at once (v9.0.0, a bridge
   *  question): two or more, the first heading the context. */
  | { kind: 'papers'; papers: GraphNode[] }
  | {
      kind: 'reader'
      paper: string
      section?: string | null
      title?: string
      places?: PdfPlace[]
      figures?: string[]
      /** A guided read's student: the course's concepts checked off, and not. */
      known?: string[]
      learning?: string[]
    }
  | {
      /** A note or notebook in Skylab (v9.21.0): the file as it stands on
       *  screen, unsaved edits included; the server adds the paper its folder
       *  belongs to. */
      kind: 'skylab'
      file: string
      content: string
      /** The 0-based index of the notebook cell in focus. */
      focus?: number
      /** The notebook's kernel, for Nova to run its cells in (stage 5's
       *  spike); read only with `run_mode: 'autonomous'`. */
      kernel?: string
      run_mode?: SkylabRunMode
      /** An Autonomous answer's budget (stage 5): cell runs, tries per
       *  cell, minutes; the server clamps each and defaults what's missing. */
      budget?: { runs: number; attempts: number; minutes: number }
    }

/** Whether Nova may run a notebook's cells (Skylab stage 5): `ask` (it
 *  proposes, the reader runs) or `autonomous` (it runs what it needs). */
export type SkylabRunMode = 'ask' | 'autonomous'

/** One step of a cell Nova runs: the kernel's own events, and a `start`
 *  first. `cell` is 1-based, as the notebook was numbered for the model. */
export interface CellRunEvent {
  cell: number
  /** The cell's nbformat id, which the notebook finds it by; the number only
   *  when it's empty. */
  cell_id?: string
  event: CellEvent | { type: 'start' }
}

/** Nova changed the open notebook (Skylab stage 5): a cell's source written,
 *  or a cell added. `cell` is its number after the edit; an insert goes
 *  after `cell - 1`. */
export interface CellEditEvent {
  operation: 'write' | 'insert'
  cell: number
  /** The cell written or added, by its nbformat id (a new cell takes it). */
  cell_id?: string
  /** An insert's place: the id of the cell it follows, "" for first. */
  after_id?: string | null
  cell_type: 'code' | 'markdown'
  source: string
}

/** Nova's offer to continue in Skylab (the hand-off, 2026-12-27): the
 *  `skylab_offer` frame, drawn as a "Continue in Skylab" button under the
 *  answer. `home` isn't sent by the backend: the asking side keeps on it the
 *  home it sent the question with, so a click opens that folder. */
export interface SkylabOffer {
  /** An existing notebook's path below the folder, or a new one's name. */
  notebook: string
  /** What to ask in the notebook, as the reader's request to Nova. */
  task: string
  /** Whether `notebook` is already in the folder. */
  existing?: boolean
  home?: SkylabHome
}

/** What a question can set running: an answer, a lecture over the graph, or
 *  a guided read of the paper in the Reader. */
export type AssistantWorkflow = 'answer' | 'lecture' | 'guide'

/** One request to the assistant: the view, and what rides beside it. */
interface AssistantRequest {
  workflow?: AssistantWorkflow
  question?: string
  view: AssistantView
  provider?: Provider
  source_ids?: string[]
  history?: HistoryTurn[]
  thread_context?: ThreadContext[]
  quick?: boolean
  model?: string
  /** Where the question would continue in Skylab (2026-12-27). */
  skylab_home?: SkylabHome
}

/** The assistant's decision on a typed message (`POST /api/assistant/route`). */
interface AssistantRoute {
  workflow: AssistantWorkflow
  framing: LectureFraming
  scope: LectureScope
  year_from: number | null
  year_to: number | null
}

/**
 * Ask the assistant which workflow a message wants in the view it was typed
 * in. Never rejects: every failure is null, and the callers answer.
 *
 * @param message The message as typed.
 * @param kind The view it was typed in.
 * @param signal Aborts a superseded message's routing.
 * @returns The decision, or null on any failure.
 */
async function routeAssistant(
  message: string,
  kind: AssistantView['kind'],
  signal?: AbortSignal,
): Promise<AssistantRoute | null> {
  try {
    const res = await request('/api/assistant/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, view: { kind } }),
      signal,
    })
    return res.ok ? ((await res.json()) as AssistantRoute) : null
  } catch {
    return null
  }
}

/**
 * Post one request to the assistant.
 *
 * @param asked The view, the workflow and what rides beside them.
 * @param signal Aborts the stream.
 * @returns The response, an SSE stream when it's ok.
 */
async function postAssistant(asked: AssistantRequest, signal?: AbortSignal): Promise<Response> {
  return request('/api/assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(asked),
    signal,
  })
}

/** Every handler any of the assistant's workflows may call. */
type StreamHandlers = Partial<AskHandlers> &
  Partial<LectureHandlers> & {
    /** Nova ran a notebook cell: one step of it (Skylab stage 5). */
    onCellRun?: (run: CellRunEvent) => void
    /** Nova wrote or added a notebook cell (Skylab stage 5). */
    onCellEdit?: (edit: CellEditEvent) => void
  }

/**
 * Relay the assistant's stream to whichever handlers the caller gave. An
 * answer's frames and a lecture's never mix, so one relay serves both.
 *
 * @param res The assistant's response.
 * @param handlers The caller's handlers; a frame without one is dropped.
 */
async function relayAssistant(res: Response, handlers: StreamHandlers): Promise<void> {
  await readSSE(res, (event, data) => {
    if (event === 'token') handlers.onToken?.((data as { text: string }).text)
    else if (event === 'beat') handlers.onBeat?.(data as Beat)
    else if (event === 'trace') handlers.onTrace?.(data as TraceEvent)
    else if (event === 'discovery') handlers.onDiscovery?.(data as Discovery)
    else if (event === 'figure') handlers.onFigure?.(data as AnswerFigure)
    else if (event === 'visual') handlers.onVisual?.(data as AnswerVisual)
    else if (event === 'cited') {
      const cited = data as { node_ids: string[]; concepts?: string[] }
      handlers.onCited?.(cited.node_ids, cited.concepts ?? [])
    } else if (event === 'source_refs')
      handlers.onSourceRefs?.((data as { refs: Record<string, SourceRef> }).refs)
    else if (event === 'provenance') handlers.onProvenance?.(data as ProvenanceEvent)
    else if (event === 'paper_refs')
      handlers.onPaperRefs?.((data as { refs: Record<string, PaperRef> }).refs)
    else if (event === 'cell_run') handlers.onCellRun?.(data as CellRunEvent)
    else if (event === 'cell_edit') handlers.onCellEdit?.(data as CellEditEvent)
    else if (event === 'skylab_offer') handlers.onSkylabOffer?.(data as SkylabOffer)
    else if (event === 'done') handlers.onDone?.()
    else if (event === 'error') handlers.onError?.((data as { message: string }).message)
  })
}

/**
 * One beat of a lecture: a paragraph of narration bound to the graph nodes
 * it's about, so they light up in sync as the beat is revealed.
 */
export interface Beat {
  /** 3–6 word signpost shown above the paragraph. */
  heading: string
  /** The narration paragraph itself. */
  text: string
  /** Ids of the graph nodes to highlight while this beat is on screen. */
  node_ids: string[]
  /**
   * Map from an inline `[n]` marker in `text` (key, stringified) to the node
   * id it points at — resolved frontend-side against the lecture's fixed
   * numbered grounding list (lectures never discover, so the numbering can't
   * shift). Not sent by the backend; attached before the beat is stored so the
   * renderer can make each `[n]` clickable. Absent on older saved sessions.
   */
  graph_refs?: Record<string, string>
  /**
   * A real paper figure attached to this beat (proxied image + the paper's
   * caption + the figure's number in the lecture's pool). `title` names the
   * source paper when the lecture drew from several; null when every figure
   * is the seed's own (a solo lecture — the scope was the seed alone).
   * Absent on bridge lectures and older saved sessions.
   */
  figure?: {
    image: string
    caption: string
    number: number
    title?: string | null
    /** Its designation ("Figure 3"), the card's heading (v9.68.0). */
    label?: string | null
    /** Its paper's arXiv page, and the paper's node id (v9.68.0): the card
     *  leads to the paper's Reader at the figure, in a thread of its own
     *  when the exploration has none. */
    link?: string | null
    paper?: string | null
  } | null
  /**
   * A guided read's beat (v8.50.0) teaches a passage of the paper in the
   * Reader, not papers on a graph: the paper's exact words, lit in the Reader
   * as an answer's quotes are, and the labels it covers ("(3)", "Figure 2"),
   * lit whole in either view. Absent on a graph lecture's beat.
   */
  quote?: string | null
  labels?: string[]
}

/**
 * How the lecture frames whatever the reader has scoped: `summary` groups the
 * papers into their key themes, `history` tells them as a chronological arc.
 *
 * This is not the mode grid returning. A mode said *which papers* a lecture
 * was about, and overrode the reader's own scope to get them; framing says how
 * to tell the papers they already chose — the one thing a selection cannot
 * express, since the same set is a fair subject for either. `summary` is the
 * default: a chronological arc is a strong claim to make about an arbitrary
 * selection.
 */
export type LectureFraming = 'summary' | 'history'

/**
 * New papers (+ the edges connecting them) the researcher pulled in via its
 * expand_node tool — to be merged into the live graph. Since v7.3.0 only
 * growth that ATTACHES to a paper already drawn arrives: find_papers numbers
 * its hits without drawing them, and the reader promotes one by clicking its
 * citation.
 * (Lectures never emit these: a lecture narrates the visible graph as-is.)
 */
export interface Discovery {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

/**
 * Which papers a lecture is about, as far as the message says.
 *
 * `screen` is "the message doesn't say" — the reader's on-screen scope, which
 * is what every lecture was about before a message could name a set of its
 * own. `named` means the message pointed at specific papers, and a second
 * call ({@link resolveRoutedPapers}) turns it into ids given the graph;
 * `graph` is the whole graph asked for by name — the one way to reach past
 * every filter without clearing them.
 */
export type LectureScope = 'screen' | 'references' | 'citations' | 'seed' | 'named' | 'graph'

/**
 * Which assistant a typed message wants — the answer from {@link routeMessage}.
 *
 * `framing` and `scope` are only meaningful when `target` is `'lecture'`; on
 * an answer the backend returns `'summary'` and `'screen'` as fillers rather
 * than making the fields optional, so the caller never has to check two
 * things to read one.
 */
export interface MessageRoute {
  target: 'lecture' | 'answer'
  framing: LectureFraming
  scope: LectureScope
  /** A period the message limited the lecture to ("between 2016 and 2017",
   *  "the 2010s"), applied on top of `scope`. Null when none was given;
   *  either end alone is open-ended ("since 2020", "before 2000"). */
  year_from: number | null
  year_to: number | null
}

/** The fallback route, and the shape of every failure: answer the question. */
const ANSWER: MessageRoute = {
  target: 'answer',
  framing: 'summary',
  scope: 'screen',
  year_from: null,
  year_to: null,
}

/**
 * Ask the backend which assistant a message typed beside the Citation Graph
 * wants.
 *
 * Plain JSON, not SSE: this produces a *decision*, and the caller then
 * resolves a lecture's scope against the graph before streaming. Two round
 * trips, deliberately — see `POST /api/assistant/route`.
 *
 * **Never rejects.** A dead model, a network failure and an unroutable message
 * all come back as `answer`, because this call sits in front of every message
 * the reader sends: failing it would break asking questions in order to
 * protect a routing nicety. The backend takes the same position; this is the
 * client half, covering the case where the request never arrives.
 *
 * @param message The message as typed — untrimmed, mentions and all. The fast
 *                path anchors on how it opens.
 * @param signal  Abort signal, so a superseded message stops classifying.
 * @returns The route, falling back to `answer` on any failure.
 */
export async function routeMessage(message: string, signal?: AbortSignal): Promise<MessageRoute> {
  const decision = await routeAssistant(message, 'citations', signal)
  if (!decision) return ANSWER
  const { workflow, ...route } = decision
  return { ...route, target: workflow === 'lecture' ? 'lecture' : 'answer' }
}

/** One graph paper as the name resolver sees it: what a reader names it *by*. */
export interface RoutePaper {
  id: string
  title: string
  year: number | null
  authors?: string | null
}

/**
 * Ask the backend which of the graph's papers a lecture request named.
 *
 * The second half of routing, and a separate call on purpose: it carries the
 * graph's whole paper list, so it runs only after {@link routeMessage} has
 * answered `scope: 'named'` — never on the every-message classify.
 *
 * **Never rejects**, like its sibling: an empty list is both "nothing matched"
 * and every failure, because the caller already has to handle the first.
 *
 * @param message The message as typed.
 * @param papers  Every paper on the graph — a thin cut, no abstracts.
 * @param signal  Abort signal, so a superseded message stops resolving.
 * @returns The named papers' ids, in the order the message named them.
 */
export async function resolveRoutedPapers(
  message: string,
  papers: RoutePaper[],
  signal?: AbortSignal,
): Promise<string[]> {
  try {
    const res = await request('/api/assistant/route/papers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, papers }),
      signal,
    })
    if (!res.ok) return []
    const body = (await res.json()) as { ids?: unknown }
    return Array.isArray(body.ids)
      ? body.ids.filter((id): id is string => typeof id === 'string')
      : []
  } catch {
    return []
  }
}

/** What a message is about (v9.0.0, stage 4b): the view it was typed in,
 *  no view (General), another of the exploration's papers and its tool, or
 *  several papers at once (stage 4c). */
export interface PlaceRoute {
  place: 'here' | 'general' | 'paper' | 'papers'
  /** The paper's number in the list sent, from 1. */
  paper: number | null
  tool: 'graph' | 'knowledge' | 'reader' | null
  /** A bridge question's papers, by number, two or more (`papers` only). */
  papers?: number[]
}

/**
 * Ask what a message is about (`POST /api/assistant/route/place`). Never
 * rejects: any failure keeps the question where it was typed.
 *
 * @param message The message as typed.
 * @param papers The exploration's paper titles, numbered from 1 in order.
 * @param screen The open paper's number and view; nulls in a chat.
 * @param screen.paper The open paper's number, or null.
 * @param screen.tool The open view's tool, or null.
 * @param signal Aborts a superseded message's routing.
 * @returns The place, `here` on any failure.
 */
export async function routePlace(
  message: string,
  papers: string[],
  screen: { paper: number | null; tool: string | null },
  signal?: AbortSignal,
): Promise<PlaceRoute> {
  const here: PlaceRoute = { place: 'here', paper: null, tool: null, papers: [] }
  try {
    const res = await request('/api/assistant/route/place', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, papers, screen }),
      signal,
    })
    return res.ok ? ((await res.json()) as PlaceRoute) : here
  } catch {
    return here
  }
}

/** Where a message to the Reader Assistant goes (v8.50.0): a lecture on
 *  the paper, or an answer. */
export interface ReaderRoute {
  target: 'guide' | 'answer'
}

/**
 * Ask whether a message to the Reader Assistant wants a guided read
 * (v8.50.0; the assistant's route in the `reader` view since v9.0.0). Never
 * rejects: any failure answers, as {@link routeMessage} does for the graph's
 * chat.
 *
 * @param message The message as typed.
 * @param signal Aborts a superseded message's routing.
 * @returns The route, `answer` on any failure.
 */
export async function routeReaderMessage(
  message: string,
  signal?: AbortSignal,
): Promise<ReaderRoute> {
  const decision = await routeAssistant(message, 'reader', signal)
  return { target: decision?.workflow === 'guide' ? 'guide' : 'answer' }
}

/**
 * Stream a lecture on the paper open in the Reader (v8.50.0, the guided
 * read): beats in the paper's own order, each naming the passage it teaches.
 *
 * @param body What to read: the paper, the section in view, its title, and
 *        the student's Knowledge Graph check-offs.
 * @param body.paper The paper's arXiv id (or provider id).
 * @param body.section The section in view, or `page:<n>` in the PDF view.
 * @param body.title The paper's title, for a PDF.
 * @param body.known Concepts the student has checked off.
 * @param body.learning Concepts they haven't.
 * @param body.provider Who to ask for a non-arXiv paper's PDF.
 * @param handlers Beats as they arrive, the end, or an error.
 */
export async function streamGuideReader(
  body: {
    paper: string
    section: string | null
    title?: string
    known: string[]
    learning: string[]
    provider: Provider
  },
  handlers: LectureHandlers,
): Promise<void> {
  const { provider, ...view } = body
  const res = await postAssistant(
    { workflow: 'guide', provider, view: { kind: 'reader', ...view } },
    handlers.signal,
  )
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string }
    handlers.onError?.(data.error ?? 'The guided read couldn’t start.')
    return
  }
  await relayAssistant(res, handlers)
}

/** Callbacks for {@link streamLecture}. Optional ones may be omitted. */
export interface LectureHandlers {
  /** A new beat arrived — append it to the lecture panel. */
  onBeat: (beat: Beat) => void
  /** The library index for the lecture's `[Sn]` markers (before any beat).
   *  Intuition mode only — the other modes retrieve no passages. */
  onSourceRefs?: (refs: Record<string, SourceRef>) => void
  onDone?: () => void
  onError?: (message: string) => void
  /** Abort to cancel the stream (e.g. when the user closes the panel). */
  signal?: AbortSignal
}

/**
 * Stream a lecture over the reader's scoped graph. Beats arrive one at a
 * time; a lecture never expands the graph, so beats and the up-front library
 * index are the only payload frames.
 *
 * @param body     The seed, the scoped nodes, the framing, and optionally a
 *                 bridge target.
 *                 `nodes` IS the subject of the lecture — send what is on
 *                 screen, and the backend narrates exactly that. They are the
 *                 FULL graph-node shapes; the backend's typed boundary rejects
 *                 trimmed ones. (The `mode` and `edges` fields went in
 *                 v7.17.0: both existed so a mode could carve its own slice
 *                 out of the graph, overriding the reader's scope.)
 * @param handlers Event handlers; see {@link LectureHandlers}.
 */
export async function streamLecture(
  body: {
    seed: GraphNode
    nodes: GraphNode[]
    framing?: LectureFraming
    target?: GraphNode
  },
  handlers: LectureHandlers,
): Promise<void> {
  const { target, ...view } = body
  const res = await postAssistant(
    { workflow: 'lecture', view: { kind: 'citations', ...view, bridge: target } },
    handlers.signal,
  )
  await relayAssistant(res, handlers)
}

/**
 * A step the researcher took — reading a paper, expanding the graph to one not
 * yet shown, or searching for off-graph papers. Surfaced live in the chat as
 * the agent works.
 */
/**
 * A paper a step turned up, or an answer cited, as the folded-open lists name
 * it (v9.33.0) — the items behind a count like "6 new".
 */
export interface FoundPaper {
  /** What a click acts on: a spotlight on the graph, or a new thread. */
  node_id: string
  /** The `[n]` the model knows it by, when it is on the numbered list. */
  idx?: number | null
  title: string
  year?: number | null
  /** The paper's landing page; may be empty. */
  url?: string
}

/** A library source a step searched into, or an answer cited (v9.33.0). */
/** One passage a source search returned (v9.61.0): listed under its
 *  source in the chip, and lit in the source's Reader by its words. */
export interface FoundPassage {
  /** The 1-based page it sits on; null for a source without pages. */
  page?: number | null
  /** The chunk retrieval returned, word for word. */
  text: string
}

export interface FoundSource {
  /** The `[Sn]` index, resolved through the turn's `sourceRefs` to open it;
   *  null when the source isn't on the numbered library. */
  source?: number | null
  title: string
  /** How many of the step's passages came from it (0 on a cited source). */
  passages?: number
  /** The pages those passages sit on, ascending. */
  pages?: number[]
  /** The passages themselves, in page order (v9.61.0); absent on a cited
   *  source and on saves from before. */
  hits?: FoundPassage[]
}

/** A web page the web scout came back with (v9.33.0). */
export interface FoundPage {
  title: string
  url: string
}

/** A Knowledge Graph lesson an answer read whole (v9.71.0). */
export interface FoundLesson {
  /** The course node's id, which opens its lesson. */
  id: string
  title: string
}

export interface TraceEvent {
  action:
    | 'read'
    | 'expand'
    | 'search'
    | 'search_sources'
    | 'search_web'
    | 'figure'
    | 'run'
    | 'edit'
    | 'lesson'
  ok: boolean
  /** The course item whose lesson Nova read, by node id — lesson
   *  (v9.71.0): its chip opens that lesson in the Knowledge Graph. */
  concept?: string | null
  title?: string | null
  index?: number | null
  /** 'summary' | 'full' — read_paper. */
  detail?: string
  /** The paper's node id and page, on a read that worked (v9.41.0), so the
   *  chip's "full text" / "summary" opens it as its `[n]` would. */
  paper?: string | null
  url?: string | null
  /** 'references' | 'citations' — expand_node, citation hops only. */
  relation?: string | null
  /** New papers discovered / passages found. */
  found?: number | null
  /** Free-text query — find_papers (the scout's last one) / search_sources. */
  query?: string
  /** Which corpus a find_papers search ran against, so the chip can name it
   *  ("Searched OpenAlex"). On the event rather than read off the dropdown at
   *  render time: a turn replayed after the reader switched providers still
   *  names the one it actually used. Absent on sessions saved before v7.30.0;
   *  the chip then drops the name. */
  provider?: Provider
  /** What the researcher asked the web scout for, in its own words — not a
   *  query string, since the scout writes those itself and may write several.
   *  search_web only. */
  need?: string
  /**
   * This step has been *started*, not finished — a scout announcing itself
   * before a run that takes a visible while. The store replaces it with the
   * finished trace when that lands, so a pending chip fills in rather than
   * doubling up.
   */
  pending?: boolean
  /** Year filter — find_papers. */
  year_from?: number | null
  year_to?: number | null
  /** Figure number the agent showed — show_figure. */
  figure?: number | null
  /** The shown float's own designation ("Figure 12.4", "Table 2") for the
   *  chip text; null/absent on failures, label-less captions, and pre-v5.28
   *  sessions (the chip then falls back to the number in `figure`). */
  label?: string | null
  /**
   * Why a failed search never turned anything up — find_papers only, and
   * only when `ok` is false. Undefined on success, and on saved sessions
   * from before this field existed (renders as a generic "Tried" then).
   */
  reason?: 'empty_query' | 'steps_exhausted' | 'budget_exhausted' | 'error'
  /** The new papers behind `found` — search and expand (v9.33.0). Absent on
   *  older saves, whose chip then stays a plain count. */
  papers?: FoundPaper[]
  /** The sources the passages came from — search_sources (v9.33.0). */
  sources?: FoundSource[]
  /** The pages the scout came back with — search_web (v9.33.0). */
  pages?: FoundPage[]
  /** The notebook Nova ran a cell of — run (Skylab stage 5). */
  file?: string
  /** The cell it ran, 1-based as numbered for the model — run. */
  cell?: number
  /** The cell's nbformat id — run and edit: the chip opens the notebook at
   *  it wherever it has moved (absent on older saves, which use `cell`). */
  cell_id?: string
  /** It ran and raised, or was stopped at its time limit — run. */
  failed?: boolean
  /** A cell's source written, or a cell added — edit (Skylab stage 5). */
  operation?: 'write' | 'insert'
}

/**
 * A figure the researcher pulled into its answer (via show_figure): a same-origin
 * proxied image URL, the paper's own caption, and which paper/figure it is.
 */
/**
 * An interactive visual Nova asked the visualizer for (v10.11.0, its
 * `make_interactive` tool), rebuilt from a figure: one it showed, or one the
 * reader boxed. The answer draws it under its prose as a visual job
 * (`visuals/jobs.ts`); what the reader settles on is kept on it.
 */
/**
 * A figure card the reader pressed ✦ on (v10.11.0), sent with the question
 * from any chat: the server reads its image where it lives and sends the
 * model the picture, and its label and paper credit the visual.
 */
export interface ChosenFigure {
  /** The card's image address. */
  image: string
  label?: string | null
  title?: string | null
}

export interface AnswerVisual {
  /** Its own id: the job's key, and how the turn finds it to keep a version. */
  id: string
  /** The idea it shows, in a few words. */
  concept: string
  /** What Nova told the visualizer the figure shows and what to explore. */
  brief: string
  /** The figure it rebuilds, pinned (`/api/figures/<digest>`). */
  figure: string
  /** The figure's designation ("Figure 3"), for the credit. */
  label?: string | null
  /** The paper or source it is from, for the credit. */
  title?: string | null
  /** The version on screen, kept so a reload shows it at once. */
  kept?: string
  /** The conversation about it, with its last versions. */
  chat?: VisualChat
}

export interface AnswerFigure {
  /** Proxied image URL (`/api/figure_proxy?src=…`). */
  image: string
  caption: string
  /** The source paper's title. */
  title: string | null
  /** The paper's [n] index on the graph. */
  index?: number
  /** The figure's 1-based number in that paper. */
  figure?: number
  /**
   * The attachment's 1-based slot — pairs the figure with the `<<FIG n>>`
   * marker the agent places in its prose, so the image renders inline at
   * that point. Absent on pre-v1.22 saved sessions (those figures render
   * at the end of the bubble, the old behavior).
   */
  slot?: number
  /**
   * The float's own designation parsed off its caption ("Figure 12.4",
   * "Table 2") — the card heading, with `caption` holding the remaining
   * text. Null/absent when the caption carries no designation (and on
   * pre-v5.28 sessions); the card then numbers attachments by slot.
   */
  label?: string | null
  /**
   * Where the credit (`title`) and the label lead (v8.24.0, lesson images;
   * Nova's figures since v9.35.0): the web page an image came from, the
   * paper's page, or the reader's own book at the figure's page, which
   * `FigCard` opens in that source's Reader. Absent on saved turns from
   * before, whose credit stays plain text.
   */
  link?: string | null
  /**
   * The paper's node id, for a paper's figure (v9.41.0): the link opens its
   * Reader at the figure when this exploration has a thread for the paper.
   * A lesson's paper figures carry it too since v9.83.0, sometimes as the
   * paper's arXiv id, which opens the paper just the same.
   */
  paper?: string | null
  /**
   * The data provider `paper` is an id of (v9.68.0), so the paper opens under
   * it even after the reader switched; absent on figures from before.
   */
  provider?: Provider | null
  /**
   * The tutor's own words on what the image shows and what to notice in it
   * (v8.24.0, lesson images), shown under the caption.
   */
  description?: string
  /**
   * A lesson's lead image (v8.32.0): it shows the lesson's own subject, and
   * the panel opens the lesson with it, above the first paragraph, wherever
   * its marker landed. At most one per lesson.
   */
  lead?: boolean
}

/** Callbacks for {@link streamAsk}. Optional ones may be omitted. */
export interface AskHandlers {
  /** A chunk of answer prose arrived — append it to the streaming bubble. */
  onToken: (text: string) => void
  /** The final citation list: ids of the papers the answer drew from. */
  /** The papers the answer cites, and (v9.71.0) the Knowledge Graph's
   *  concepts it draws on, empty off the course. */
  onCited: (nodeIds: string[], concepts: string[]) => void
  /** An agent step (read/expand/search) to render as a trace chip. */
  onTrace?: (trace: TraceEvent) => void
  /** Papers the agent discovered, to merge into the live graph. */
  onDiscovery?: (discovery: Discovery) => void
  /** A figure the agent attached to its answer, to render inline. */
  onFigure?: (figure: AnswerFigure) => void
  /** An interactive visual Nova asked the visualizer for (v10.11.0). */
  onVisual?: (visual: AnswerVisual) => void
  /** The library index for this answer's `[Sn]` markers (before any prose). */
  onSourceRefs?: (refs: Record<string, SourceRef>) => void
  /** What grounded the answer, once it's finished. */
  onProvenance?: (provenance: ProvenanceEvent) => void
  /** The papers the finished prose cites, resolved to title + URL. */
  onPaperRefs?: (refs: Record<string, PaperRef>) => void
  /** Nova offers to continue in Skylab (2026-12-27). */
  onSkylabOffer?: (offer: SkylabOffer) => void
  onDone?: () => void
  onError?: (message: string) => void
  /** Abort to cancel the stream mid-answer. */
  signal?: AbortSignal
}

/**
 * Stream a grounded answer: agent trace steps, discoveries, prose tokens,
 * then the papers it drew from. (The old `discard` frame is gone — the
 * agent's pre-answer narration is never streamed, so there's nothing to
 * disavow.)
 *
 * @param body     The question, a session id for follow-up context, the seed,
 *                 the visible nodes (full graph-node shapes — the grounding
 *                 scope), the graph's provider (so the researcher's expand/
 *                 search/hydrate use the same backend), optional source_ids
 *                 scoping the researcher's library search to a subset of
 *                 uploaded sources, and an optional history for a retry after
 *                 a reload.
 *
 *                 There used to be a `lectures` field here carrying every
 *                 played lecture's beats as extra prompt context, because a
 *                 lecture lived outside the conversation. Since v7.21.0 a
 *                 lecture is a turn, so it reaches the agent as ordinary
 *                 history and the field is gone.
 * @param handlers Event handlers; see {@link AskHandlers}.
 */
/** One prior exchange, as the model expects to read it back. */
export interface HistoryTurn {
  role: 'user' | 'assistant'
  content: string
}

export async function streamAsk(
  body: {
    question: string
    /** A figure card the reader pressed ✦ on (v10.11.0): the server sends
     *  the model its picture. */
    figure?: ChosenFigure
    seed: GraphNode
    nodes: GraphNode[]
    provider: Provider
    source_ids?: string[]
    /**
     * The client's own copy of the conversation, sent only when retrying.
     * The server's per-session history is in memory and keyed by an id a
     * reload discards, so after one it holds nothing — this is what lets a
     * retry pick up where the failed answer left off instead of starting cold.
     * Ignored whenever the server has its own copy.
     */
    history?: HistoryTurn[]
    thread_context?: ThreadContext[]
    /** Where the question would continue in Skylab (2026-12-27). */
    skylab_home?: SkylabHome
    /** A quick response (v8.30.0): answer with no tools, now. */
    quick?: boolean
    /** The chat bar's researcher model pick, `"provider:model"` (v8.33.0);
     *  absent, the model Settings configures. */
    model?: string
  },
  handlers: AskHandlers,
): Promise<void> {
  const { seed, nodes, ...rest } = body
  const res = await postAssistant(
    { ...rest, view: { kind: 'citations', seed, nodes } },
    handlers.signal,
  )
  await relayAssistant(res, handlers)
}

/**
 * Stream an answer across several papers at once (v9.0.0, stage 4c: a
 * bridge question). The researcher reads them as numbered peers, and may
 * read and expand them; it searches nothing.
 *
 * @param body What the answer is asked with: the question, the papers, and
 *        what every answer carries (`streamAsk`'s).
 * @param handlers Event callbacks; `onDiscovery` is told of the papers an
 *        expand numbers past them.
 */
export async function streamAcross(
  body: Omit<Parameters<typeof streamAsk>[0], 'seed' | 'nodes'> & { papers: GraphNode[] },
  handlers: AskHandlers,
): Promise<void> {
  const { papers, ...rest } = body
  const res = await postAssistant({ ...rest, view: { kind: 'papers', papers } }, handlers.signal)
  await relayAssistant(res, handlers)
}

/**
 * One numbered library source an answer's `[Sn]` markers may point at,
 * resolved server-side (the model only ever writes the index).
 */
export interface SourceRef {
  /** The real source id — what a click opens (`/api/sources/<id>/pdf`). */
  source_id: string
  /** The source's stored title, rendered in place of the marker. */
  title: string
  /** It has a stored PDF, so the marker opens it at its page. Absent on
   *  saves from before the flag, which stay plain text. */
  pdf?: boolean
  /** The web page a URL source was added from, which its marker opens
   *  instead (a web page has no stored PDF). Absent for every other source,
   *  and on saves from before it; null when the backend sends none. */
  url?: string | null
}

/**
 * One paper an answer's `[n]` marker points at, resolved server-side.
 *
 * With a graph open the frontend resolves `[n]` itself against the numbered
 * list it holds, and a click spotlights the node. With no graph it holds
 * nothing — every paper arrived mid-answer and there is no canvas — so this
 * carries what a reader needs instead: the title, and somewhere to go.
 */
export interface PaperRef {
  node_id: string
  title: string
  /** The paper's landing page; may be empty. */
  url: string
  /**
   * The backend that minted `node_id` — a paper id resolves only there, so a
   * click that maps this paper must build under *this* provider and not
   * whatever the dropdown has since been switched to. Absent on sessions
   * saved before v6.14.0; the workspace's own provider stands in then.
   */
  provider?: Provider
}

/**
 * What actually grounded an answer — observed server-side, never the model's
 * own claim about where its knowledge came from. The transcript turns these
 * counts into one plain line; see `provenanceLine`.
 */
export interface ProvenanceEvent {
  /**
   * How the model classified the turn — the one self-reported field here,
   * carried so the claim can be checked against the counts beside it. A
   * `conversational` turn that produced a full answer is the model excusing
   * itself from the library search.
   */
  kind: 'conversational' | 'answered'
  /** Whether the student had a library to search at all. */
  had_library: boolean
  /** How many times the agent reached retrieval (0 = it never looked). */
  searches: number
  /** Passages retrieval handed back across those searches. */
  passages: number
  /** How many times it searched for papers (Semantic Scholar / OpenAlex).
   *  Separate from `searches`, which counts the student's own library. */
  paper_searches: number
  /** How many times it sent the web scout looking, and how many pages came
   *  back with a usable URL. Absent on sessions saved before v7.0.0. */
  web_searches?: number
  web_pages?: number
  /** The Knowledge Graph's lessons read whole (v9.71.0): by read_lesson,
   *  or handed over for the concepts the student selected. */
  lessons?: FoundLesson[]
  /** Distinct library sources the finished prose cites. */
  cited_sources: number
  /** Graph papers the finished prose cites. */
  cited_papers: number
  /** What those counts are counting (v9.33.0), for the grounding line to
   *  fold open to: cited papers and sources, and every web page found.
   *  Absent on older saves, whose line then stays a plain count. */
  papers?: FoundPaper[]
  sources?: FoundSource[]
  pages?: FoundPage[]
}

/**
 * Legacy: the librarian's one-shot retrieval summary, from before v6.7.0 made
 * retrieval a tool. Nothing emits it any more — kept so saved sessions from
 * that era still render their turns.
 */
export interface RetrieveEvent {
  action?: 'retrieval'
  found: number
  sources: string[]
}

/** Callbacks for {@link streamAskSources}. Optional ones may be omitted. */
export interface AskSourcesHandlers {
  /** A chunk of answer prose arrived. */
  onToken: (text: string) => void
  /** A tool step to render as a trace chip — a source search, or a library
   *  figure being shown (or failing to show). */
  onTrace?: (trace: TraceEvent) => void
  /** A figure the agent attached from an uploaded PDF. */
  onFigure?: (figure: AnswerFigure) => void
  /** An interactive visual Nova asked the visualizer for (v10.11.0). */
  onVisual?: (visual: AnswerVisual) => void
  /** The library index for this answer's `[Sn]` markers (before any prose). */
  onSourceRefs?: (refs: Record<string, SourceRef>) => void
  /** What grounded the answer, once it's finished. */
  onProvenance?: (provenance: ProvenanceEvent) => void
  /** The papers the finished prose cites, resolved to title + URL. */
  onPaperRefs?: (refs: Record<string, PaperRef>) => void
  /** Nova offers to continue in Skylab (2026-12-27). */
  onSkylabOffer?: (offer: SkylabOffer) => void
  onDone?: () => void
  onError?: (message: string) => void
  signal?: AbortSignal
}

/**
 * Stream an answer grounded purely in the user's local library — no graph.
 * A single retrieve event, then prose tokens — interleaved with figure
 * traces/attachments when the agent pulls a figure from an uploaded PDF.
 *
 * @param body     The question, a session id for follow-up context, the
 *                 provider its paper search should run against (there is no
 *                 graph to inherit one from, so the dropdown's choice has to
 *                 ride on the request), and optional source_ids to scope
 *                 retrieval to a subset of sources.
 * @param handlers Event handlers; see {@link AskSourcesHandlers}.
 */
export async function streamAskSources(
  body: {
    question: string
    /** A figure card the reader pressed ✦ on (v10.11.0): the server sends
     *  the model its picture. */
    figure?: ChosenFigure
    provider: Provider
    source_ids?: string[]
    /** See `streamAsk` — the client's copy, for a retry after a reload. */
    history?: HistoryTurn[]
    thread_context?: ThreadContext[]
    /** Where the question would continue in Skylab (2026-12-27). */
    skylab_home?: SkylabHome
    /** A quick response (v8.30.0): answer with no tools, now. */
    quick?: boolean
    /** The chat bar's researcher model pick, `"provider:model"` (v8.33.0);
     *  absent, the model Settings configures. */
    model?: string
    /** The bar's paper filters, bounding the researcher's paper search. */
    year_from?: number
    year_to?: number
    fields?: string[]
  },
  handlers: AskSourcesHandlers,
): Promise<void> {
  const { year_from, year_to, fields, ...rest } = body
  const res = await postAssistant(
    { ...rest, view: { kind: 'general', year_from, year_to, fields } },
    handlers.signal,
  )
  await relayAssistant(res, handlers)
}

/** Explicitly attributed sibling memory, bounded again by the server. One
 *  per chat since v8.25.0: a paper thread's Citation Graph and Knowledge
 *  Graph each have their own. */
export interface ThreadContext {
  /** The chat's label, e.g. `PPO › Knowledge Graph` (`store/chats`). */
  title: string
  summary: string
  mentioned: boolean
  history?: HistoryTurn[]
  /** A Knowledge Graph chat's course, outlined for the server when it is
   *  mentioned (its lessons are left out). */
  course?: CourseContext
}

/** A Knowledge Graph course as the course's assistant reads it (v8.25.0).
 *  Sent as structure; the server lays it out and bounds it. */
export interface CourseContext {
  /** The paper the course is about. */
  paper: string
  /** That paper itself (v9.80.0), numbered [1] for Nova so it can read it
   *  whole and show its figures. */
  source?: KnowledgePaper
  /** The title of the item whose lesson is open, if any. */
  open: string | null
  items: {
    /** Its node id (v9.71.0): what Nova's read_lesson and its answer's
     *  concepts name, and what the course lights. */
    id: string
    title: string
    kind: 'paper' | 'concept' | 'section' | 'synthesis'
    known?: boolean
    /** The reader picked it (v9.71.0): Nova grounds its answer in its lesson. */
    chosen?: boolean
    /** What it needs, and why. */
    needs?: { title: string; why: string }[]
    /** A synthesis's concepts, and the item they build toward. */
    members?: string[]
    toward?: string
    /** Its lesson, once written, without image markers. */
    lesson?: string
  }[]
}

/**
 * Stream an answer from the Knowledge Graph's assistant (v8.25.0): the
 * researcher, graph-free, over a thread's course. The same events as
 * {@link streamAskSources}.
 *
 * @param body The question, the course, the client's history, the sibling
 *             index, and the provider and library scope its searches use.
 * @param handlers Event handlers; see {@link AskSourcesHandlers}.
 */
export async function streamAskCourse(
  body: {
    question: string
    /** A figure card the reader pressed ✦ on (v10.11.0): the server sends
     *  the model its picture. */
    figure?: ChosenFigure
    course: CourseContext
    provider: Provider
    source_ids?: string[]
    history?: HistoryTurn[]
    thread_context?: ThreadContext[]
    /** Where the question would continue in Skylab (2026-12-27). */
    skylab_home?: SkylabHome
    /** A quick response (v8.30.0): answer with no tools, now. */
    quick?: boolean
    /** The chat bar's researcher model pick, `"provider:model"` (v8.33.0);
     *  absent, the model Settings configures. */
    model?: string
  },
  handlers: AskSourcesHandlers,
): Promise<void> {
  const { course, ...rest } = body
  await relayAssistant(
    await postAssistant({ ...rest, view: { kind: 'knowledge', course } }, handlers.signal),
    handlers,
  )
}

/**
 * Stream an answer from the Reader's assistant (v8.38.0): the researcher,
 * graph-free, over the paper open in the Reader. The server lays the paper
 * out from its cached document, so only its id and the section in view are
 * sent. The same events as {@link streamAskSources}.
 *
 * @param body The question, the paper and section, the client's history, the
 *             sibling index, and the provider and library scope its searches use.
 * @param handlers Event handlers; see {@link AskSourcesHandlers}.
 */
export async function streamAskReader(
  body: {
    question: string
    /** A figure card the reader pressed ✦ on (v10.11.0): the server sends
     *  the model its picture. */
    figure?: ChosenFigure
    /** The paper's arXiv id, as the Reader fetched its document. */
    paper: string
    /** The id of the section in view, or `page:<n>` in the PDF view. */
    section?: string | null
    /** The paper's title, for a PDF, which carries no reliable one. */
    title?: string
    /** Where a passage highlighted in the PDF view is (v8.45.0): the server
     *  sends the model a picture of it. */
    places?: PdfPlace[]
    /** Figures boxed in the text view (v8.48.0), by their images' sources
     *  (the figure proxy's URLs): the server sends the model the images. */
    figures?: string[]
    provider: Provider
    source_ids?: string[]
    history?: HistoryTurn[]
    thread_context?: ThreadContext[]
    /** Where the question would continue in Skylab (2026-12-27). */
    skylab_home?: SkylabHome
    quick?: boolean
    model?: string
  },
  handlers: AskSourcesHandlers,
): Promise<void> {
  const { paper, section, title, places, figures, ...rest } = body
  await relayAssistant(
    await postAssistant(
      { ...rest, view: { kind: 'reader', paper, section, title, places, figures } },
      handlers.signal,
    ),
    handlers,
  )
}

/**
 * Stream an answer from Skylab's assistant (v9.21.0): the researcher,
 * graph-free, beside a note or notebook as it stands on screen, and the paper
 * whose folder it sits in. The same events as {@link streamAskSources}.
 *
 * @param body The question, the file and its current text, the cell in
 *             focus, the history, the sibling index, and the provider and
 *             library scope.
 * @param handlers Event handlers; see {@link AskSourcesHandlers}.
 */
export async function streamAskSkylab(
  body: {
    question: string
    /** A figure card the reader pressed ✦ on (v10.11.0): the server sends
     *  the model its picture. */
    figure?: ChosenFigure
    /** The file's workspace-relative path. */
    file: string
    /** Its text as the editor holds it (a notebook's `.ipynb` JSON). */
    content: string
    /** The 0-based index of the notebook cell in focus. */
    focus?: number
    /** The notebook's kernel and the run mode: Nova runs cells in it only
     *  when the mode is `autonomous`. */
    kernel?: string
    runMode?: SkylabRunMode
    /** The Autonomous answer's budget, from Nova's panel. */
    budget?: { runs: number; attempts: number; minutes: number }
    provider: Provider
    source_ids?: string[]
    history?: HistoryTurn[]
    thread_context?: ThreadContext[]
    /** Where the question would continue in Skylab (2026-12-27). */
    skylab_home?: SkylabHome
    quick?: boolean
    model?: string
  },
  handlers: AskSourcesHandlers & {
    onCellRun?: (run: CellRunEvent) => void
    onCellEdit?: (edit: CellEditEvent) => void
  },
): Promise<void> {
  const { file, content, focus, kernel, runMode, budget, ...rest } = body
  await relayAssistant(
    await postAssistant(
      {
        ...rest,
        view: { kind: 'skylab', file, content, focus, kernel, run_mode: runMode, budget },
      },
      handlers.signal,
    ),
    handlers,
  )
}
