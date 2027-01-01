/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The knowledge network's calls (Phase 5b): expand one course item into
 * its prerequisites, and stream one item's lesson, since v8.24.0 written with
 * inline images unless a quick response is asked for. Both are cached
 * server-side for good, so re-opening a course costs nothing. Since v8.25.0,
 * also name the concept behind a passage highlighted in a lesson
 * (`expandPhrase`); the course's assistant streams through `agents`.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { DROPPED, noReason, request } from './fetch'
import type { AnswerFigure, FoundSource, SourceRef } from './agents'
import type { Provider } from './graph'
import { readSSE } from './sse'

/** What a course item is: the paper the course is about, a concept it needs,
 *  or a section of the paper or book (2026-12-27), from its contents. */
export type KnowledgeKind = 'paper' | 'concept' | 'section'

/** One step of the path the tutor is told about. */
export interface KnowledgeStep {
  title: string
  kind: KnowledgeKind
}

/** The paper a course is about. */
export interface KnowledgePaper {
  id: string
  title: string
  year?: number | null
  abstract?: string | null
  arxiv_id?: string | null
  url?: string | null
  authors?: string | null
}

/** Where a section sits in its document (2026-12-27). */
export interface KnowledgeSection {
  /** The Reader's ref: `pdf:<n>` for the PDF's n-th contents entry, else the
   *  arXiv render's section id. Its identity: two chapters' sections can
   *  share a title. */
  ref: string
  /** 1 for a top part (a chapter, or a book's Part I). */
  level: number
  /** The pages it spans in the PDF, first and last. */
  pages?: [number, number]
}

/** A prerequisite concept as the tutor returns it, or since 2026-12-27 a
 *  section of the document, as its contents list it (`section` set). */
export interface KnowledgeChild {
  name: string
  why: string
  section?: KnowledgeSection
  /** Covered by an item in Memory, as the tutor judged it (stage 2,
   *  2026-12-31): the frontend checks it off on arrival. */
  already_known?: boolean
}

/** One part of a document as its first breakdown by contents gives it
 *  (2026-12-27; the backend's `contents.Part`). */
export interface ContentsPart {
  ref: string
  title: string
  level: number
  /** The part it sits in, by ref; null at the top. */
  parent: string | null
  first_page?: number | null
  last_page?: number | null
}

/** What a breakdown gave: concepts, or for a paper or book broken down by
 *  its contents (`by: 'contents'`, 2026-12-27) its parts. */
export interface Breakdown {
  children: KnowledgeChild[]
  sections?: ContentsPart[]
}

/**
 * Break one course item into its prerequisites.
 *
 * @param body The item (with its provider id when it's the paper), the path
 *             above it (root first), names already in the course, and the
 *             provider the paper's references come from.
 * @param body.item The item being broken down: a section carries its ref
 *                  and the course's paper (2026-12-27), whose text it reads.
 * @param body.path The course path above it, root first.
 * @param body.existing Names already in the course, so the tutor reuses them.
 * @param body.provider The backend the item's references come from.
 * @param body.fresh Skip the server's cached breakdown and replace it ("Break
 *                   it down again", v8.23.0).
 * @param signal Abort the request.
 * @returns The prerequisites, most essential first; for a paper broken down
 *          by its contents, its parts instead.
 * @throws With the server's message when the tutor fails.
 */
export async function expandKnowledge(
  body: {
    item: KnowledgeStep & { paper_id?: string; arxiv_id?: string; section?: string }
    path: KnowledgeStep[]
    existing: string[]
    provider: Provider
    fresh?: boolean
    /** How the paper breaks down (2026-12-28): its concepts (the default),
     *  or its contents, falling back to concepts when it has none. */
    by?: 'concepts' | 'contents'
  },
  signal?: AbortSignal,
): Promise<Breakdown> {
  const res = await request('/api/knowledge/expand', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Could not expand (${res.status})`)
  return data as Breakdown
}

/** One concept as the ranker reads it (2026-12-30). */
export interface RankedConcept {
  title: string
  /** The concepts it needs, by their index in the list. */
  needs: number[]
  /** The level it had, when it was ranked before: the ranker's guide. */
  level?: number
}

/**
 * Rank a course's concepts from foundational to advanced (2026-12-30), all
 * in one call so they are judged side by side. Cached on the server.
 *
 * @param body The course.
 * @param body.title The paper's title.
 * @param body.concepts Its concepts, with their links.
 * @returns A level per concept, 1 (foundational) to 5, in the same order.
 * @throws With the server's message when the ranker fails.
 */
export async function rankKnowledge(body: {
  title: string
  concepts: RankedConcept[]
}): Promise<number[]> {
  const res = await request('/api/knowledge/rank', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Could not rank the course (${res.status})`)
  return data.levels as number[]
}

/** A highlight the tutor judged not worth a concept (v10.4.0), and why. */
export interface PhraseDeclined {
  /** Why nothing was added, in words for the reader. */
  declined: string
}

/**
 * Name the concept behind a passage highlighted in a lesson (v8.25.0, the
 * lesson's "Expand"), to hang under the lesson's item. The tutor judges the
 * highlight first (v10.4.0): half a sentence or a stray word comes back
 * declined, with the reason, and nothing grows.
 *
 * @param body The passage, the lesson's item, the path above it, the names
 *             already in the course, and the course's paper (for the cache).
 * @param body.phrase The highlighted text.
 * @param body.item The lesson's item, which will need the concept.
 * @param body.path The course path above the item, root first.
 * @param body.existing Names already in the course, so the tutor reuses them.
 * @param body.paper_id The course's paper.
 * @returns The concept and why the item needs it; `{declined}` with the
 *          tutor's reason when it judged the highlight not worth one; null
 *          when the passage names the item itself or something above it.
 * @throws With the server's message when the tutor fails.
 */
export async function expandPhrase(body: {
  phrase: string
  item: KnowledgeStep
  path: KnowledgeStep[]
  existing: string[]
  paper_id?: string
}): Promise<KnowledgeChild | PhraseDeclined | null> {
  const res = await request('/api/knowledge/phrase', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || noReason(res.status))
  const answer = data as { child: KnowledgeChild | null; declined?: string }
  if (answer.declined) return { declined: answer.declined }
  return answer.child
}

/** What to place a course in (v8.44.0): the paper's text, or its PDF. */
export interface PlaceTarget {
  /** The paper's arXiv id; for the PDF, a provider id will do. */
  paper: string
  /** The document's sections (`text`), or the PDF's contents entries
   *  (`pdf`, ids `pdf:<n>`), for a paper the Reader shows only as a PDF. */
  source: 'text' | 'pdf'
  /** Who to ask for a non-arXiv paper's open-access PDF. */
  provider?: Provider
}

/**
 * Where in the paper each of the course's concepts is needed (v8.44.0), for
 * the Reader's Knowledge Graph notes. Cached on the server by the paper, the
 * source and the concepts, so the same course never asks twice.
 *
 * @param target What to place it in.
 * @param concepts The course's concept names.
 * @param signal Aborts the request when the paper or the course changes.
 * @returns The concept names each section needs, by section id.
 * @throws With the server's message when the tutor fails.
 */
export async function placeConcepts(
  target: PlaceTarget,
  concepts: string[],
  signal?: AbortSignal,
): Promise<Record<string, string[]>> {
  const res = await request('/api/knowledge/place', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...target, concepts }),
    signal,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Could not place the course (${res.status})`)
  return (data as { sections?: Record<string, string[]> }).sections ?? {}
}

/** An item that needs a lesson's subject, and why (v8.23.0). */
export interface KnowledgeNeed extends KnowledgeStep {
  why: string
}

/** Where a lesson written with images finds the course paper's figures (v8.24.0). */
export interface LessonPictures {
  /** True for a quick response: the lesson alone, no image search. */
  quick?: boolean
  paper?: { id: string; arxiv_id?: string | null; title: string }
  provider?: Provider
  /** The library sources the lesson may build on (v10.7.0): the ones its
   *  exploration holds, empty for none. A source's own course reads that
   *  source alone, whatever this says. */
  source_ids?: string[]
}

/** A YouTube video that goes with a lesson (v10.40.0). */
export interface LessonVideo {
  id: string
  title: string
  channel: string
  /** The day it was published, YYYY-MM-DD. */
  published: string
  /** How long it runs; 0 when unknown. */
  seconds: number
  /** null when its owner hides the count. */
  views: number | null
  /** What it adds to the lesson, in the tutor's words. */
  why: string
}

/**
 * The YouTube videos that go with a lesson, picked by the tutor the first
 * time and kept after (v10.40.0).
 *
 * @param body The lesson and where it sits.
 * @param body.item The lesson's item.
 * @param body.path The course path above it, root first.
 * @param body.lesson The lesson.
 * @param body.kept_only Only what was chosen before, never a search (v10.40.3).
 * @param onStep Called with what the tutor is doing, as it looks (v10.40.3).
 * @returns At most two videos, none when nothing teaches the idea; null when
 *   `kept_only` found none chosen yet.
 * @throws With the server's message when YouTube or the tutor fails.
 */
export async function fetchLessonVideos(
  body: { item: KnowledgeStep; path: KnowledgeStep[]; lesson: string; kept_only?: boolean },
  onStep: (text: string) => void,
): Promise<LessonVideo[] | null> {
  const res = await request('/api/knowledge/videos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  let videos: LessonVideo[] | null | undefined
  let failure = ''
  await readSSE(res, (event, data) => {
    if (event === 'step') onStep((data as { text: string }).text)
    else if (event === 'videos') videos = (data as { videos: LessonVideo[] | null }).videos
    else if (event === 'error') failure = (data as { message: string }).message
  })
  if (failure) throw new Error(failure)
  // A stream cut short ends without either.
  if (videos === undefined) throw new Error(DROPPED)
  return videos
}

/** What a lesson built on, for the line under it: the reader's library
 *  passages (v9.76.0), one entry per source, numbered as `refs` keys them;
 *  and for the paper's own lesson, the paper's full text (v10.27.0). */
export interface LessonGrounding {
  sources: FoundSource[]
  refs: Record<string, SourceRef>
  /** The paper's title, when the lesson was taught from its full text, or
   *  the document's, when a section's lesson read the section (2026-12-27). */
  paper?: string | null
  /** Where in it that section is (2026-12-27): "§3.2.1", "pp. 47–68". */
  place?: string | null
}

/** A lesson stream's callbacks. */
export interface LessonHandlers {
  onToken: (text: string) => void
  /** What the tutor is doing now, one status line (v8.24.0, with images). */
  onStep?: (text: string) => void
  /** An image the tutor placed, paired with its `<<FIG n>>` marker by slot (v8.24.0). */
  onImage?: (image: AnswerFigure) => void
  /** The library passages it built on, after its text (v9.76.0). */
  onSources?: (grounding: LessonGrounding) => void
  /** Its one plain sentence, after its text (v9.79.0), for its pyramid card. */
  onSummary?: (summary: string) => void
  onDone: () => void
  onError: (message: string) => void
  signal?: AbortSignal
}

/**
 * Read a lesson's SSE frames into its handlers.
 *
 * @param res The streaming response.
 * @param handlers The callbacks.
 */
async function readLesson(res: Response, handlers: LessonHandlers): Promise<void> {
  await readSSE(res, (event, data) => {
    if (event === 'token') handlers.onToken((data as { text: string }).text)
    else if (event === 'step') handlers.onStep?.((data as { text: string }).text)
    else if (event === 'image') handlers.onImage?.(data as AnswerFigure)
    else if (event === 'sources') handlers.onSources?.(data as LessonGrounding)
    else if (event === 'summary') handlers.onSummary?.((data as { text: string }).text)
    else if (event === 'done') handlers.onDone()
    else if (event === 'error') handlers.onError((data as { message: string }).message)
  })
}

/**
 * Stream one course item's lesson.
 *
 * @param body The lesson's subject, why the course needs it, the path above
 *             it, the paper's abstract (for the paper's own lesson), and the
 *             course's paper (it keys the server's cache).
 * @param body.item The subject: a section carries its ref (2026-12-27), and
 *                  is taught from its own text.
 * @param body.why What the item above it needs it for.
 * @param body.path The course path above it, root first.
 * @param body.needed_by Every item that needs it, with why (v8.23.0), for the
 *                       lesson's closing "How it fits in" section.
 * @param body.abstract The paper's abstract, when the item is the paper.
 * @param body.paper_id The course's paper.
 * @param body.fresh Skip the server's cached lesson and replace it (after a
 *                   "Break it down again", v8.23.0).
 * @param body.quick A quick response: no image search (v8.24.0).
 * @param body.paper The course paper, whose figures are image candidates.
 * @param body.provider Who resolves the paper's PDF.
 * @param handlers Token, step, image, done and error callbacks, plus an abort signal.
 */
export async function streamLesson(
  body: {
    item: KnowledgeStep & { section?: string }
    writer?: 'tutor'
    why: string
    path: KnowledgeStep[]
    needed_by?: KnowledgeNeed[]
    abstract: string
    paper_id?: string
    fresh?: boolean
  } & LessonPictures,
  handlers: LessonHandlers,
): Promise<void> {
  const res = await request('/api/knowledge/lesson', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: handlers.signal,
  })
  await readLesson(res, handlers)
}

/** What a synthesis is about: its concepts, the item they build toward, and the
 *  course path above that item. */
export interface SynthesisRequest {
  members: KnowledgeStep[]
  toward: KnowledgeStep
  path: KnowledgeStep[]
  paper_id?: string
}

/** A synthesis's name, and what the combination gives the item it builds toward. */
export interface SynthesisName {
  name: string
  why: string
}

/**
 * Name a synthesis: what several concepts become together (v8.23.0).
 *
 * @param body Its concepts, target and path.
 * @returns The synthesis's name and what it gives its target.
 * @throws With the server's message when the tutor fails.
 */
export async function synthesizeKnowledge(body: SynthesisRequest): Promise<SynthesisName> {
  const res = await request('/api/knowledge/synthesis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Could not synthesize these (${res.status})`)
  return data as SynthesisName
}

/**
 * Stream a synthesis's lesson (v8.23.0): how its concepts come together.
 *
 * @param body Its name, concepts, target and path, and as for a lesson
 *             whether it is quick, where the paper's figures are, and
 *             `fresh` to skip and replace the cached copy (v8.24.0).
 * @param handlers Token, step, image, done and error callbacks, plus an abort signal.
 */
export async function streamSynthesisLesson(
  body: SynthesisRequest & { name: string; fresh?: boolean } & LessonPictures,
  handlers: LessonHandlers,
): Promise<void> {
  const res = await request('/api/knowledge/synthesis/lesson', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: handlers.signal,
  })
  await readLesson(res, handlers)
}

/**
 * Rewrite only a lesson's closing "How it fits in" section (v8.23.0), for
 * the items that need its subject now.
 *
 * @param body The subject, its lesson without that section, the items that
 *             need it, and the course's paper (it keys the server's cache).
 * @param body.item The lesson's subject.
 * @param body.lesson The lesson before its closing section.
 * @param body.needed_by The items that need the subject now, with why.
 * @param body.paper_id The course's paper.
 * @returns The section's body, without its heading.
 * @throws With the server's message when the tutor fails.
 */
export async function fitLesson(body: {
  item: KnowledgeStep
  lesson: string
  needed_by: KnowledgeNeed[]
  paper_id?: string
}): Promise<string> {
  const res = await request('/api/knowledge/fit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Could not update how this fits in (${res.status})`)
  return (data as { text: string }).text
}

/** What a widget call sends (v9.107.0): the concept, and for a repair the
 *  failed attempt and what was wrong with it. */
export interface WidgetRequest {
  concept: string
  /** The concept's lesson, so the widget shows what the course teaches. */
  lesson?: string
  previous?: string
  problems?: string[]
  /** Skip the cached visual and replace it: Regenerate, or Try again after a failure. */
  fresh?: boolean
  /** The visual the reader is looking at, to talk about (v10.9.0). */
  current?: string
  /** The reader's message; on a repair, what the failed attempt was for. */
  request?: string
  /** What the reader and Nova said before, oldest first (v10.9.0). */
  conversation?: { from: 'reader' | 'nova'; text: string; version?: number }[]
  /** Which version is on screen, as "2 of 3", when there are several. */
  onScreen?: string
  /** A pinned figure (`/api/figures/<digest>`) to rebuild (v10.11.0). */
  figure?: string
  /** What Nova told the visualizer the figure shows (v10.11.0). */
  brief?: string
}

/**
 * The visualizer judged a concept or a change not worth drawing (v10.4.0):
 * one with no idea in it or nothing to picture, a change that makes no
 * sense for the visual. Its message is the reason, for the reader.
 */
export class VisualDeclinedError extends Error {
  /** What the visualizer would draw instead (v10.15.0), as a short request. */
  suggestion: string | null

  /**
   * @param reason Why, in the visualizer's words.
   * @param suggestion What it would draw instead, if it said.
   */
  constructor(reason: string, suggestion: string | null = null) {
    super(reason)
    this.name = 'VisualDeclinedError'
    this.suggestion = suggestion
  }
}

/**
 * Ask the tutor for an interactive visual (v9.107.0): a TSX module in the
 * free-form format (a React component inside the house kit), to be run in
 * the sandbox (`visuals/SandboxedWidget`). Cached on the server by concept
 * and lesson; a repair replaces the attempt it fixed. A turn of the
 * conversation about it goes through `talkAboutWidget` (v10.9.0).
 *
 * @param body The concept; for a repair the attempt and its problems, and
 *   the message it was for.
 * @param signal Aborts the request.
 * @returns The widget's source.
 * @throws `VisualDeclinedError` with the reason when the visualizer judged
 *   it not worth drawing (v10.4.0);
 *   with the server's message when the tutor fails, which says why
 *   (v10.1.0); with what a dropped connection means when the server never
 *   answered; the abort itself when the request is stopped.
 */
export async function writeWidget(body: WidgetRequest, signal?: AbortSignal): Promise<string> {
  const res = await request('/api/knowledge/widget', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || noReason(res.status))
  if (typeof data.declined === 'string')
    throw new VisualDeclinedError(
      data.declined,
      typeof data.suggestion === 'string' && data.suggestion ? data.suggestion : null,
    )
  return (data as { source: string }).source
}

/**
 * Say something to Nova about the visual on screen (v10.9.0, the chat that
 * replaced v9.108.0's one-shot Refine): `current`, the `request` (the
 * reader's message), the `conversation` so far and which version is
 * `onScreen`. Uncached: `keepWidget` caches the version the reader settles on.
 *
 * @param body The concept, the visual on screen, the message and the conversation.
 * @param signal Aborts the request.
 * @returns What Nova said, and the changed visual's module, or null when it
 *   answered in words alone.
 * @throws With the server's message when the tutor fails, which says why;
 *   with what a dropped connection means when the server never answered;
 *   the abort itself when the request is stopped.
 */
export async function talkAboutWidget(
  body: WidgetRequest,
  signal?: AbortSignal,
): Promise<{ source: string | null; reply: string }> {
  const res = await request('/api/knowledge/widget', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || noReason(res.status))
  return {
    source: typeof data.source === 'string' ? data.source : null,
    reply: typeof data.reply === 'string' ? data.reply : '',
  }
}

/**
 * Keep the version of a visual the reader settled on (v9.108.0): after a
 * refinement, or stepping back to an earlier version, it becomes the
 * concept's cached visual. Best-effort: a failure only means the next ask
 * brings back an older version.
 *
 * @param body The concept, its lesson, and the version's source.
 * @returns Nothing.
 */
export async function keepWidget(body: {
  concept: string
  lesson?: string
  source: string
  figure?: string
}): Promise<void> {
  await request('/api/knowledge/widget/keep', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => undefined)
}
