/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The knowledge network's data and the pure rules over it. The course is a
 * **graph** of ideas: the paper, and one node per concept, with an edge from
 * an item to each concept it needs. A concept two items share is one node
 * with two edges pointing at it. Papers are never nodes, and since v8.17.0
 * lessons don't cite them either (see `lessonText`). Since v8.23.0 a
 * **synthesis** can sit beside the course: several concepts synthesized
 * toward the item they build toward, with a lesson on how they combine. It
 * is never an edge (`members` and `toward` draw its links instead), but it
 * is a lesson in the plan: `courseOrder` teaches it after what it combines
 * and just before what it builds toward. No React, no store — the explorations
 * slice calls these from its reducers, and the tests call them directly.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type {
  AnswerFigure,
  ContentsPart,
  KnowledgeChild,
  KnowledgeKind,
  KnowledgePaper,
  KnowledgeSection,
  KnowledgeStep,
  LessonGrounding,
  PaperRef,
  RankedConcept,
} from '../api'
import type { VisualChat } from '../visuals/jobs'

/** A node's kind: the paper, a concept, a section of the document
 *  (2026-12-27), or a synthesis (v8.23.0). */
export type KnowledgeNodeKind = KnowledgeKind | 'synthesis'

/** Who writes a section's lesson (v10.38.0): see `KnowledgeNode.writer`. */
export type LessonWriter = 'summarizer' | 'tutor'

/** One thing to learn: the paper itself (`kind: 'paper'`, the root), a
 *  concept, or a synthesis of several concepts. */
export interface KnowledgeNode {
  /** Its identity, from `nameKey`: one concept is one node, however it is
   *  reached. A synthesis's carries `SYNTHESIS_PREFIX`, so it never meets a
   *  concept's, and a section's is `SECTION_PREFIX` and its ref (`childId`). */
  id: string
  title: string
  kind: KnowledgeNodeKind
  /** A synthesis's concepts, by id. */
  members?: string[]
  /** The item a synthesis's concepts build toward, by id. */
  toward?: string
  /** What a synthesis gives the item it builds toward. */
  why?: string
  /** The paper's details — on the root only. */
  paper?: KnowledgePaper
  /** Where a section sits in the document (2026-12-27) — on sections only. */
  section?: KnowledgeSection
  /**
   * Who writes a section's lesson (v10.38.0) — on sections only. Absent for
   * the summarizer, the default: a summary of the whole section. `tutor` once
   * the reader has asked for the tutor to teach it instead.
   */
  writer?: LessonWriter
  /**
   * How foundational a concept is (2026-12-30): 1 for a starting point to 5
   * for the most advanced, from the ranker, which judges the whole course at
   * once and again as concepts arrive (the levels before go along as its
   * guide, so little moves). Absent until it is ranked, and always on a course by contents.
   */
  level?: number
  /** True once it has been broken down (it may have no prerequisites). */
  expanded?: boolean
  /**
   * What its breakdown gave (v8.23.0), kept so a deleted prerequisite can be
   * brought back without asking the tutor again (`missingChildren`). A course
   * from before v8.23.0 lacks it until its first deletion fills it in from
   * the edges still there.
   */
  breakdown?: KnowledgeChild[]
  /** True once it has been opened, its lesson written or only offered. */
  visited?: boolean
  /** The finished lesson's Markdown, once written. Since v8.24.0 it may hold
   *  `<<FIG n>>` markers, one per image in `images`, each on its own line. */
  lesson?: string
  /**
   * Its lesson's inline images (v8.24.0), slot-tagged to pair with the
   * lesson's `<<FIG n>>` markers: placed by the tutor as it wrote the lesson,
   * and an empty list when it placed none (or wrote a quick response).
   * Absent on a lesson written before images.
   */
  images?: AnswerFigure[]
  /**
   * The reader's library passages its lesson built on (v9.76.0), for the
   * "grounded in N of your sources" line under it. Absent when it built on
   * none, and on a lesson written before.
   */
  grounding?: LessonGrounding
  /**
   * Its lesson's one plain sentence (v9.79.0), the summary on its card in the
   * pyramid. Absent on a lesson written before; `cardSummary` falls back to
   * the lesson's opening sentence then.
   */
  summary?: string
  /**
   * Its interactive visual (v10.1.0): the module Nova wrote when the reader
   * asked "Show me", and the version they last had on screen after refining
   * it. Kept through a rewrite of the lesson (Regenerate makes a new one).
   */
  visual?: string
  /**
   * The conversation about its visual (v10.9.0), with its last few versions,
   * so a reload brings the thread back and Nova remembers what was said.
   */
  visualChat?: VisualChat
  /**
   * The items its lesson's closing "How it fits in" section was written for
   * (v8.23.0), sorted ids: when the items needing it change, that section
   * alone is rewritten (`fitIsStale`).
   */
  fitFor?: string[]
  /**
   * Its lesson is to be written afresh, past the server's cache (v8.23.0): a
   * "Break it down again" clears the item's own lesson and its new
   * breakdown's, and this asks for new ones rather than the cached copies.
   */
  freshLesson?: boolean
  /**
   * Legacy: the papers a lesson written before v8.17.0 cited with `[n]`
   * markers. Kept only so `lessonText` can take those markers out; nothing
   * writes it any more.
   */
  refs?: Record<string, PaperRef>
}

/**
 * A finished lesson as it is shown. Lessons stopped citing in v8.17.0, but a
 * course saved before then keeps lessons with `[3]` / `[3, 7]` markers. Only a
 * marker whose every number the lesson's own `refs` resolved is removed, so a
 * bracketed range like `[0, 1]` in the prose is left alone.
 *
 * @param node The item.
 * @returns Its lesson's Markdown without citation markers, or undefined.
 */
export function lessonText(node: KnowledgeNode): string | undefined {
  const cited = node.refs
  if (!node.lesson || !cited || !Object.keys(cited).length) return node.lesson
  return node.lesson.replace(/ ?\[(\d+(?:[\s,]+\d+)*)\]/g, (marker, numbers: string) =>
    numbers.split(/[\s,]+/).every((number) => number in cited) ? '' : marker,
  )
}

/** "`from` needs `to`", and what for. */
export interface KnowledgeEdge {
  from: string
  to: string
  why: string
}

/** A thread's knowledge network, saved with the thread. */
export interface KnowledgeMap {
  /** The shape's version: a course saved in another shape is started over. */
  version: 3
  rootId: string
  nodes: Record<string, KnowledgeNode>
  edges: KnowledgeEdge[]
  /** Node ids the reader has checked off as already known. */
  known: string[]
  /** The item whose lesson is open. */
  openId: string | null
  /**
   * Concepts deleted from the course, by id (v8.23.0), so one that comes back
   * (a restore, or any breakdown naming it) returns as it was: its lesson,
   * its own breakdown, and its check-off.
   */
  archive?: Record<string, ArchivedNode>
  /**
   * How the paper's own breakdown was made (2026-12-28, the graph controls'
   * Concepts | Contents switch): its concepts, or its document's chapters
   * and sections. Absent on a course from before, or not yet broken down;
   * `breakdownBy` reads it off the breakdown then.
   */
  by?: BreakdownBy
  /** False once the document turned out to have no contents to read, so the
   *  switch goes; absent while that isn't known. */
  hasContents?: boolean
  /**
   * The course as the other way left it (2026-12-28), kept whole while this
   * one shows, so switching back brings it back as it was, with no call.
   */
  other?: KnowledgeMap
}

/** How a document is first broken down: into the concepts it needs, or
 *  into its own chapters and sections (2026-12-28). */
export type BreakdownBy = 'concepts' | 'contents'

/** A deleted concept, as it was when it went. */
export interface ArchivedNode extends KnowledgeNode {
  /** It was checked off as known. */
  wasKnown?: boolean
}

/** The heading the tutor ends a lesson with (v8.23.0; the backend's
 *  `FIT_HEADING`): what follows is shown in its own card. */
export const FIT_HEADING = '### How it fits in'

/** Where a lesson's closing section starts: the heading on its own line,
 *  matched loosely (any heading level, any case) since a model may drift. */
const FIT_MARK = /^#{2,4}\s*how it fits in\s*:?\s*$/gim

/**
 * Split a lesson at its closing "How it fits in" section (v8.23.0).
 *
 * @param text The lesson's Markdown.
 * @returns The lesson before it, and the section's body (null when the
 *   lesson has none: one written before v8.23.0, or the paper's own).
 */
export function splitLesson(text: string): { body: string; fit: string | null } {
  let start = -1
  let end = -1
  for (const match of text.matchAll(FIT_MARK)) {
    start = match.index
    end = match.index + match[0].length
  }
  if (start < 0) return { body: text, fit: null }
  return { body: text.slice(0, start).trimEnd(), fit: text.slice(end).trim() }
}

/** An image's marker on its own line, with the blank lines around it. */
const IMAGE_MARK = /\n*^<<FIG \d+>>$\n*/gm

/**
 * A lesson's Markdown without its images' markers (v8.24.0), for the tutor:
 * a rewrite of the closing section reads the lesson, not where its images sit.
 *
 * @param text The lesson's Markdown.
 * @returns It without `<<FIG n>>` lines.
 */
export function withoutImageMarks(text: string): string {
  return text.replace(IMAGE_MARK, '\n\n').trim()
}

/**
 * A lesson put back together around a new closing section.
 *
 * @param body The lesson before the section.
 * @param fit The section's body.
 * @returns The whole lesson.
 */
export function joinLesson(body: string, fit: string): string {
  return `${body.trimEnd()}\n\n${FIT_HEADING}\n\n${fit.trim()}`
}

/**
 * The items an item's "How it fits in" section is about now: what needs it,
 * or a synthesis's target. Sorted ids, to compare with `fitFor`.
 *
 * @param map The course.
 * @param nodeId The item.
 * @returns Those ids.
 */
export function fitNeeds(map: KnowledgeMap, nodeId: string): string[] {
  const node = map.nodes[nodeId]
  if (!node) return []
  if (node.kind === 'synthesis') return node.toward ? [node.toward] : []
  return [...new Set(neededBy(map, nodeId).map((edge) => edge.from))].sort()
}

/**
 * Whether an item's lesson has a "How it fits in" section written for other
 * items than need it now (v8.23.0): a new parent appeared, or one went. Only
 * a lesson that knows what it was written for can say; one with nothing
 * needing it now is left as it is.
 *
 * @param map The course.
 * @param nodeId The item.
 * @returns True when the section should be rewritten.
 */
export function fitIsStale(map: KnowledgeMap, nodeId: string): boolean {
  const node = map.nodes[nodeId]
  // A section's summary says where it sits in its document (v10.40.3), which
  // the course's changes don't touch.
  if (node?.kind === 'section' && node.writer !== 'tutor') return false
  if (!node?.lesson || !node.fitFor || splitLesson(node.lesson).fit === null) return false
  const now = fitNeeds(map, nodeId)
  return now.length > 0 && now.join('|') !== node.fitFor.join('|')
}

/**
 * A name's identity: case-, space- and punctuation-blind, so "Bellman
 * equations" and "bellman-equations" are the same node.
 *
 * @param name A title or concept name.
 * @returns Its key.
 */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Prefixed to a section's ref for its id (2026-12-27), so it never meets a
 *  concept's: a chapter called "Dynamic Programming" and the concept are two. */
export const SECTION_PREFIX = 'section:'

/**
 * The id a breakdown's child has on the course: a concept's from its name
 * (`nameKey`), a section's from its ref, since two chapters' sections can
 * share a title (2026-12-27).
 *
 * @param child A concept or section from a breakdown.
 * @returns Its node id.
 */
export function childId(child: KnowledgeChild): string {
  return child.section ? SECTION_PREFIX + child.section.ref : nameKey(child.name)
}

/**
 * A new node for a breakdown's child: a concept, or a section with its place.
 *
 * @param id Its id (`childId`).
 * @param child The child.
 * @returns The node.
 */
function nodeFor(id: string, child: KnowledgeChild): KnowledgeNode {
  return child.section
    ? { id, title: child.name, kind: 'section', section: child.section }
    : { id, title: child.name, kind: 'concept' }
}

/**
 * Start a course with the paper as its only node.
 *
 * @param paper The thread's paper.
 * @returns A one-node map, nothing known, nothing open.
 */
export function createMap(paper: KnowledgePaper): KnowledgeMap {
  const id = nameKey(paper.title) || 'paper'
  return {
    version: 3,
    rootId: id,
    nodes: { [id]: { id, title: paper.title, kind: 'paper', paper } },
    edges: [],
    known: [],
    openId: null,
  }
}

/**
 * Whether a saved course is in the current shape.
 *
 * @param saved Whatever the thread holds.
 * @returns True for a usable map.
 */
export function isCurrentMap(saved: unknown): saved is KnowledgeMap {
  return !!saved && (saved as { version?: number }).version === 3
}

/**
 * What an item needs, in the order the tutor listed it.
 *
 * @param map The course.
 * @param nodeId The item.
 * @returns Its prerequisites' edges.
 */
export function needs(map: KnowledgeMap, nodeId: string): KnowledgeEdge[] {
  return map.edges.filter((edge) => edge.from === nodeId)
}

/**
 * What needs an item — the reasons it is in the course.
 *
 * @param map The course.
 * @param nodeId The item.
 * @returns The edges pointing at it.
 */
export function neededBy(map: KnowledgeMap, nodeId: string): KnowledgeEdge[] {
  return map.edges.filter((edge) => edge.to === nodeId)
}

/**
 * The shortest route from the paper down to an item: the context the tutor
 * teaches it in. An item reached several ways is taught for the most direct.
 *
 * @param map The course.
 * @param nodeId The item.
 * @returns The edges from the root to it, in order (empty for the root).
 */
export function routeTo(map: KnowledgeMap, nodeId: string): KnowledgeEdge[] {
  const via = new Map<string, KnowledgeEdge>()
  const queue = [map.rootId]
  const seen = new Set(queue)
  while (queue.length) {
    const current = queue.shift()!
    if (current === nodeId) break
    for (const edge of needs(map, current)) {
      if (seen.has(edge.to)) continue
      seen.add(edge.to)
      via.set(edge.to, edge)
      queue.push(edge.to)
    }
  }
  const route: KnowledgeEdge[] = []
  let step = via.get(nodeId)
  while (step) {
    route.unshift(step)
    step = via.get(step.from)
  }
  return route
}

/**
 * The path the tutor is told about: the items above this one on its route.
 *
 * @param map The course.
 * @param nodeId The item.
 * @returns Title + kind per step, root first.
 */
export function tutorPath(map: KnowledgeMap, nodeId: string): KnowledgeStep[] {
  return routeTo(map, nodeId).map((edge) => stepOf(map.nodes[edge.from]))
}

/**
 * An item as the tutor is told about it. A route only ever runs through the
 * paper and concepts (a synthesis is never an edge), so a synthesis can't arrive
 * here; it would be told as a concept.
 *
 * @param node The item.
 * @returns Its title and kind.
 */
export function stepOf(node: KnowledgeNode): KnowledgeStep {
  return { title: node.title, kind: node.kind === 'synthesis' ? 'concept' : node.kind }
}

/**
 * Why the course needs an item, along its route ('' for the paper itself).
 *
 * @param map The course.
 * @param nodeId The item.
 * @returns The reason on the last edge of its route.
 */
export function routeWhy(map: KnowledgeMap, nodeId: string): string {
  return routeTo(map, nodeId).at(-1)?.why ?? ''
}

/**
 * Every title the course already holds, for the tutor to reuse.
 *
 * @param map The course.
 * @returns One title per node.
 */
export function courseNames(map: KnowledgeMap): string[] {
  // Not the syntheses or sections: the tutor reuses these names for
  // concepts, and a chapter's title is no concept's name.
  return Object.values(map.nodes)
    .filter((node) => node.kind !== 'synthesis' && node.kind !== 'section')
    .map((node) => node.title)
}

/** Prefixed to a synthesis's id, so it never collides with a concept's. */
export const SYNTHESIS_PREFIX = 'synthesis:'

/**
 * Whether an item can go into a synthesis: a concept, or another synthesis (so
 * syntheses can build on each other, as the pyramid's layers do), but never
 * the paper, which everything builds toward.
 *
 * @param map The course.
 * @param nodeId The item.
 * @returns True when it can be synthesized.
 */
export function synthesizable(map: KnowledgeMap, nodeId: string): boolean {
  const kind = map.nodes[nodeId]?.kind
  return kind === 'concept' || kind === 'synthesis'
}

/**
 * The concepts underneath an item: a concept itself, or a synthesis's members
 * followed down through any syntheses among them.
 *
 * @param map The course.
 * @param nodeId The item.
 * @returns The concept ids, each once.
 */
export function conceptsOf(map: KnowledgeMap, nodeId: string): string[] {
  const found = new Set<string>()
  const seen = new Set<string>()
  const visit = (id: string) => {
    if (seen.has(id)) return
    seen.add(id)
    const node = map.nodes[id]
    if (!node) return
    if (node.kind !== 'synthesis') found.add(id)
    else for (const member of node.members ?? []) visit(member)
  }
  visit(nodeId)
  return [...found]
}

/**
 * Whether a synthesis holds an item, directly or through the syntheses it holds.
 *
 * @param map The course.
 * @param synthesisId The synthesis.
 * @param nodeId The item.
 * @returns True when `nodeId` is somewhere inside `synthesisId`.
 */
export function holds(map: KnowledgeMap, synthesisId: string, nodeId: string): boolean {
  const stack = [...(map.nodes[synthesisId]?.members ?? [])]
  const seen = new Set<string>()
  while (stack.length) {
    const current = stack.pop()!
    if (current === nodeId) return true
    if (seen.has(current)) continue
    seen.add(current)
    stack.push(...(map.nodes[current]?.members ?? []))
  }
  return false
}

/**
 * Where a synthesis's concepts build toward (v8.23.0): the deepest item that
 * needs every one of them, directly or not, so concepts that meet under
 * Q-learning build toward Q-learning rather than the paper. A synthesis among
 * the members counts as the concepts underneath it (`conceptsOf`). The
 * paper needs everything, so there is always one. Of several equally deep,
 * the one closest to the paper.
 *
 * @param map The course.
 * @param memberIds The concepts and syntheses.
 * @returns The item's id.
 */
export function synthesisTarget(map: KnowledgeMap, memberIds: string[]): string {
  const concepts = [...new Set(memberIds.flatMap((id) => conceptsOf(map, id)))]
  const candidates = Object.values(map.nodes)
    .filter((node) => node.kind !== 'synthesis' && !concepts.includes(node.id))
    .map((node) => node.id)
    .filter((id) => concepts.every((concept) => reaches(map, id, concept)))
  const deepest = candidates.filter(
    (id) => !candidates.some((other) => other !== id && reaches(map, id, other)),
  )
  deepest.sort((left, right) => routeTo(map, left).length - routeTo(map, right).length)
  return deepest[0] ?? map.rootId
}

/**
 * The synthesis already made of exactly these concepts, if there is one.
 *
 * @param map The course.
 * @param memberIds The concepts.
 * @returns Its id, or null.
 */
export function findSynthesis(map: KnowledgeMap, memberIds: string[]): string | null {
  const wanted = [...memberIds].sort().join('|')
  const found = Object.values(map.nodes).find(
    (node) => node.kind === 'synthesis' && [...(node.members ?? [])].sort().join('|') === wanted,
  )
  return found?.id ?? null
}

/**
 * Add a synthesis (v8.23.0). One with the same name is reused, keeping its
 * lesson; a synthesis of fewer than two concepts or syntheses is not made. A
 * member that already holds this synthesis is dropped, so no synthesis ever
 * contains itself (only a reused name could try).
 *
 * @param map The course.
 * @param synthesis Its name, what it gives its target, its concepts, and the target.
 * @param synthesis.name The synthesis's name.
 * @param synthesis.why What it gives the item it builds toward.
 * @param synthesis.members The concepts, by id.
 * @param synthesis.toward The item they build toward, by id.
 * @returns The new map (the input is not mutated).
 */
export function withSynthesis(
  map: KnowledgeMap,
  synthesis: { name: string; why: string; members: string[]; toward: string },
): KnowledgeMap {
  const id = SYNTHESIS_PREFIX + nameKey(synthesis.name)
  const eligible = synthesis.members.filter(
    (member) => synthesizable(map, member) && member !== id && !holds(map, member, id),
  )
  // Already inside another member, or something another already builds on:
  // redundant (see `redundancy`).
  const members = eligible.filter(
    (member) =>
      !eligible.some(
        (other) => other !== member && (holds(map, other, member) || buildsOn(map, other, member)),
      ),
  )
  if (members.length < 2 || id === SYNTHESIS_PREFIX || !map.nodes[synthesis.toward]) return map
  const kept = map.nodes[id]
  return {
    ...map,
    nodes: {
      ...map.nodes,
      [id]: {
        ...kept,
        id,
        title: synthesis.name,
        kind: 'synthesis',
        members,
        toward: synthesis.toward,
        why: synthesis.why,
      },
    },
  }
}

/**
 * Whether one pick already builds on another through the course's own
 * "needs" edges: some concept underneath `outer` needs (transitively) some
 * other concept underneath `inner`. A concept both share doesn't count, so
 * overlapping syntheses can still be synthesized.
 *
 * @param map The course.
 * @param outer The pick that may build on the other.
 * @param inner The pick it may build on.
 * @returns True when `outer` already builds on `inner`.
 */
function buildsOn(map: KnowledgeMap, outer: string, inner: string): boolean {
  const below = conceptsOf(map, inner)
  return conceptsOf(map, outer).some((concept) =>
    below.some((other) => other !== concept && reaches(map, concept, other)),
  )
}

/**
 * Why a group can't be synthesized (Patrick, v8.23.0): one pick already holds
 * another, directly or deeper down (`includes`), or already builds on it
 * through the course's "needs" edges (`needs`: stochastic gradient descent
 * with the sample averages it needs). Either way the group says nothing new
 * and gives the tutor a muddled brief.
 *
 * @param map The course.
 * @param memberIds The picks.
 * @returns The pick that holds or builds on, the other, and which; or null.
 */
export function redundancy(
  map: KnowledgeMap,
  memberIds: string[],
): { outer: string; inner: string; how: 'includes' | 'needs' } | null {
  for (const outer of memberIds)
    for (const inner of memberIds) {
      if (outer === inner) continue
      if (holds(map, outer, inner)) return { outer, inner, how: 'includes' }
      if (buildsOn(map, outer, inner)) return { outer, inner, how: 'needs' }
    }
  return null
}

/**
 * Delete items from the course (v8.23.0), never the paper, and everything
 * that goes with them:
 *
 * - **What only they needed.** A concept no longer reachable from the paper
 *   by "needs" edges goes too; a prerequisite another item still needs
 *   stays, since the course is a graph rather than a tree.
 * - **Syntheses.** One loses a deleted member, and goes once it has fewer
 *   than two (a synthesis of one thing says nothing) or once the item it
 *   builds toward is gone, and so on up.
 *
 * Every broken-down item keeps its `breakdown` (filled in from its edges
 * first, for a course from before v8.23.0), so `withRestored` can bring a
 * deleted prerequisite back. Deleted items leave the known list, and the
 * panel closes if one was open.
 *
 * @param map The course.
 * @param nodeIds The items to delete.
 * @returns The new map (the input is not mutated).
 */
export function withoutItems(map: KnowledgeMap, nodeIds: string[]): KnowledgeMap {
  const doomed = new Set(nodeIds.filter((id) => map.nodes[id] && id !== map.rootId))
  if (!doomed.size) return map
  return pruned(remembered(map), doomed)
}

/** What one Hide took off the course (v9.78.0), so Unhide can put exactly
 *  that back: the items as they were, their lines, and their check-offs. */
export interface HiddenBatch {
  nodes: Record<string, KnowledgeNode>
  edges: KnowledgeEdge[]
  known: string[]
}

/**
 * What a Hide took off the course (v9.78.0): the picked items and whatever
 * went with them (what only they needed, a synthesis left short).
 *
 * @param before The course before the Hide.
 * @param after The course after it.
 * @returns What went.
 */
export function hiddenBetween(before: KnowledgeMap, after: KnowledgeMap): HiddenBatch {
  const gone = Object.keys(before.nodes).filter((id) => !after.nodes[id])
  const kept = new Set(after.edges.map((edge) => `${edge.from}>${edge.to}`))
  return {
    nodes: Object.fromEntries(gone.map((id) => [id, before.nodes[id]])),
    edges: before.edges.filter((edge) => !kept.has(`${edge.from}>${edge.to}`)),
    known: before.known.filter((id) => gone.includes(id)),
  }
}

/**
 * Undo a Hide (v9.78.0, the selection bar's Unhide): its items come back as
 * they were, with their lines and check-offs, and leave the archive. Only
 * what that Hide took is touched, so whatever changed since (a lesson
 * landing elsewhere, another breakdown) stays. An item already back (by a
 * double-click on what needed it) is left as it is, and a line whose other
 * end has gone since, or that would now close a loop, is skipped.
 *
 * @param map The course.
 * @param batch What the Hide took.
 * @returns The new map (the input is not mutated).
 */
export function withUnhidden(map: KnowledgeMap, batch: HiddenBatch): KnowledgeMap {
  const returning = Object.keys(batch.nodes).filter((id) => !map.nodes[id])
  if (!returning.length) return map
  const back = new Set(returning)
  // The archived copy where there is one: a lesson that landed while hidden
  // went there. A synthesis is never archived, so it comes from the batch.
  const asItWas = (id: string): KnowledgeNode => {
    const archived = map.archive?.[id]
    if (!archived) return batch.nodes[id]
    const { wasKnown: _wasKnown, ...node } = archived
    return node
  }
  let restored: KnowledgeMap = {
    ...map,
    nodes: {
      ...map.nodes,
      ...Object.fromEntries(returning.map((id) => [id, asItWas(id)])),
    },
    known: [...map.known, ...batch.known.filter((id) => back.has(id) && !map.known.includes(id))],
    archive: Object.fromEntries(Object.entries(map.archive ?? {}).filter(([id]) => !back.has(id))),
  }
  for (const edge of batch.edges) {
    const linked = restored.edges.some((line) => line.from === edge.from && line.to === edge.to)
    if (linked || !restored.nodes[edge.from] || !restored.nodes[edge.to]) continue
    if (reaches(restored, edge.to, edge.from)) continue
    restored = { ...restored, edges: [...restored.edges, edge] }
  }
  return restored
}

/**
 * Check items off as known, or take them back. Items not on the course are
 * skipped.
 *
 * @param map The course.
 * @param nodeIds The items.
 * @param known Check them off (true) or take them back.
 * @returns The new map (the input is not mutated).
 */
export function withKnown(map: KnowledgeMap, nodeIds: string[], known: boolean): KnowledgeMap {
  const real = nodeIds.filter((nodeId) => map.nodes[nodeId])
  return {
    ...map,
    known: known
      ? [...map.known, ...real.filter((nodeId) => !map.known.includes(nodeId))]
      : map.known.filter((nodeId) => !real.includes(nodeId)),
  }
}

/** A change made to a hidden selection from the bar (v9.78.0). */
export type HiddenChange =
  | { kind: 'known'; known: boolean }
  | { kind: 'synthesis'; name: string; why: string; members: string[]; toward: string }

/**
 * Change a hidden selection behind the scenes (v9.78.0, Patrick): bring what
 * its Hide took back, make the change, and hide the same picks again, so
 * Unhide later brings it all back, the change included. A synthesis of
 * hidden concepts goes with them, left short of its members.
 *
 * @param map The course.
 * @param batch What the Hide took.
 * @param nodeIds The hidden picks.
 * @param change Check them off (or back), or add a synthesis of them.
 * @returns The course after, and what the Hide holds now.
 */
export function withHiddenChange(
  map: KnowledgeMap,
  batch: HiddenBatch,
  nodeIds: string[],
  change: HiddenChange,
): { map: KnowledgeMap; batch: HiddenBatch } {
  const restored = withUnhidden(map, batch)
  const edited =
    change.kind === 'known'
      ? withKnown(restored, nodeIds, change.known)
      : withSynthesis(restored, change)
  const after = withoutItems(edited, nodeIds)
  return { map: after, batch: hiddenBetween(edited, after) }
}

/**
 * Delete an item for good (v8.26.0, "Delete permanently"): remove it as
 * `withoutItems` does, then forget it, so no restore brings it back. It
 * leaves every remembered breakdown that names it, on the course and in the
 * archive, and its own archived copy (lesson, check-off, breakdown) goes,
 * which also drops the only way back for what went with it. A later
 * breakdown that names it again brings it back new. A synthesis is never
 * archived, so for one this is `withoutItems`.
 *
 * @param map The course.
 * @param nodeId The item.
 * @returns The new map (the input is not mutated).
 */
export function withForgotten(map: KnowledgeMap, nodeId: string): KnowledgeMap {
  const removed = withoutItems(map, [nodeId])
  if (removed === map) return map
  const remembers = (child: KnowledgeChild) => childId(child) !== nodeId
  const nodes = Object.fromEntries(
    Object.entries(removed.nodes).map(([id, node]) => [
      id,
      node.breakdown ? { ...node, breakdown: node.breakdown.filter(remembers) } : node,
    ]),
  )
  const archive = Object.fromEntries(
    Object.entries(removed.archive ?? {})
      .filter(([id]) => id !== nodeId)
      .map(([id, node]) => [
        id,
        node.breakdown ? { ...node, breakdown: node.breakdown.filter(remembers) } : node,
      ]),
  )
  return { ...removed, nodes, archive }
}

/**
 * Fill in `breakdown` on every broken-down item that lacks it, from the edges
 * it has now (a course from before v8.23.0).
 *
 * @param map The course.
 * @returns The map, each broken-down item knowing its breakdown.
 */
function remembered(map: KnowledgeMap): KnowledgeMap {
  const nodes = { ...map.nodes }
  for (const node of Object.values(map.nodes))
    if (node.expanded && !node.breakdown)
      nodes[node.id] = {
        ...node,
        breakdown: needs(map, node.id).map((edge) => {
          const section = map.nodes[edge.to]?.section
          return {
            name: map.nodes[edge.to]?.title ?? edge.to,
            why: edge.why,
            ...(section && { section }),
          }
        }),
      }
  return { ...map, nodes }
}

/**
 * Remove `doomed`, then whatever no longer hangs off the paper, then the
 * syntheses that leaves without enough members or a target (see
 * `withoutItems`).
 *
 * @param map The course.
 * @param doomed The items to remove.
 * @returns The new map.
 */
function pruned(map: KnowledgeMap, doomed: Set<string>): KnowledgeMap {
  const removed = new Set(doomed)
  // What the paper still reaches, without the doomed.
  const reached = new Set([map.rootId])
  const stack = [map.rootId]
  while (stack.length) {
    const current = stack.pop()!
    for (const edge of needs(map, current))
      if (!removed.has(edge.to) && !reached.has(edge.to)) {
        reached.add(edge.to)
        stack.push(edge.to)
      }
  }
  for (const node of Object.values(map.nodes))
    if (node.kind !== 'synthesis' && !reached.has(node.id)) removed.add(node.id)
  // Syntheses, until none changes.
  const nodes = { ...map.nodes }
  let changed = true
  while (changed) {
    changed = false
    for (const node of Object.values(nodes)) {
      if (node.kind !== 'synthesis' || removed.has(node.id)) continue
      const members = (node.members ?? []).filter((member) => !removed.has(member))
      if (members.length < 2 || !node.toward || removed.has(node.toward)) {
        removed.add(node.id)
        changed = true
      } else if (members.length !== node.members?.length) nodes[node.id] = { ...node, members }
    }
  }
  // Concepts are archived, so one that comes back returns as it was.
  const archive = { ...map.archive }
  for (const id of removed) {
    const node = map.nodes[id]
    if (node && node.kind !== 'synthesis')
      archive[id] = { ...node, ...(map.known.includes(id) && { wasKnown: true }) }
    delete nodes[id]
  }
  return {
    ...map,
    nodes,
    archive,
    edges: map.edges.filter((edge) => !removed.has(edge.from) && !removed.has(edge.to)),
    known: map.known.filter((id) => !removed.has(id)),
    openId: map.openId && removed.has(map.openId) ? null : map.openId,
  }
}

/**
 * The prerequisites an item's breakdown gave that the course no longer links
 * to it, because they were deleted (v8.23.0). One that couldn't be linked in
 * the first place (it would close a loop) doesn't count.
 *
 * @param map The course.
 * @param nodeId The item.
 * @returns Those prerequisites, in the breakdown's order.
 */
export function missingChildren(map: KnowledgeMap, nodeId: string): KnowledgeChild[] {
  const node = map.nodes[nodeId]
  if (!node?.breakdown) return []
  return node.breakdown.filter((child) => {
    const id = childId(child)
    if (!id || id === nodeId) return false
    if (map.edges.some((edge) => edge.from === nodeId && edge.to === id)) return false
    return !(map.nodes[id] && reaches(map, id, nodeId))
  })
}

/**
 * Bring back an item's deleted prerequisites from its remembered breakdown
 * (v8.23.0), with no call to the tutor. Each returns as it was, from the
 * archive (its lesson, check-off and own breakdown, whose deleted part it
 * can bring back in turn).
 *
 * @param map The course.
 * @param nodeId The item.
 * @returns The new map (the input is not mutated).
 */
export function withRestored(map: KnowledgeMap, nodeId: string): KnowledgeMap {
  const missing = missingChildren(map, nodeId)
  return missing.length ? attached(map, nodeId, missing) : map
}

/**
 * Replace an item's breakdown with a fresh one (v8.23.0, "Break it down
 * again"), a clean slate for its whole branch (Patrick):
 *
 * - **The lineage goes.** Everything below the item leaves the course, as
 *   `withoutItems` takes what only a deleted item needed: a concept
 *   something outside the branch still needs stays, with what hangs under
 *   it. Keeping the subtree of a concept the new breakdown repeated (the
 *   first cut) left a grey, rewritten parent over violet children whose
 *   lessons were written for the old one.
 * - **The new breakdown starts fresh**, even when the tutor names the same
 *   concepts: new nodes, not revived from the archive (which would bring the
 *   old lessons back), marked `freshLesson` so their lessons are written past
 *   the server's cache. Breaking one down again uses the cached breakdown, so
 *   a level the reader liked comes back free. Check-offs survive.
 * - **The item's own lesson** is cleared (with its images, v8.24.0) and
 *   rewritten the same way.
 *
 * What goes is archived, as for a delete.
 *
 * @param map The course.
 * @param nodeId The item.
 * @param children The tutor's new prerequisites for it.
 * @returns The new map (the input is not mutated).
 */
export function withBreakdownAgain(
  map: KnowledgeMap,
  nodeId: string,
  children: KnowledgeChild[],
): KnowledgeMap {
  const node = map.nodes[nodeId]
  if (!node?.expanded) return withChildren(map, nodeId, children)
  // Unlink its breakdown; what only that held up goes with it.
  const base = remembered(map)
  const cleared = pruned(
    { ...base, edges: base.edges.filter((edge) => edge.from !== nodeId) },
    new Set(),
  )
  const before = new Set(Object.keys(cleared.nodes))
  const {
    lesson: _lesson,
    fitFor: _fitFor,
    images: _images,
    grounding: _grounding,
    summary: _summary,
    ...item
  } = cleared.nodes[nodeId]
  const relinked = attached(
    {
      ...cleared,
      nodes: { ...cleared.nodes, [nodeId]: { ...item, breakdown: children, freshLesson: true } },
    },
    nodeId,
    children,
    true,
  )
  const nodes = { ...relinked.nodes }
  for (const id of Object.keys(nodes))
    if (!before.has(id)) nodes[id] = { ...nodes[id], freshLesson: true }
  return { ...relinked, nodes }
}

/**
 * A document's parts as one child each, by the part they sit in (2026-12-27).
 *
 * @param parts The parts, in reading order.
 * @returns Parent ref (`''` for the top) → its parts as breakdown children,
 *   in order.
 */
function partsByParent(parts: ContentsPart[]): Map<string, KnowledgeChild[]> {
  const byParent = new Map<string, KnowledgeChild[]>()
  for (const part of parts) {
    const first = part.first_page ?? null
    const last = part.last_page ?? first
    const child: KnowledgeChild = {
      name: part.title,
      why: '',
      section: {
        ref: part.ref,
        level: part.level,
        ...(first !== null && last !== null && { pages: [first, last] as [number, number] }),
      },
    }
    const key = part.parent ?? ''
    byParent.set(key, [...(byParent.get(key) ?? []), child])
  }
  return byParent
}

/**
 * Lay out a document's contents under it at once (2026-12-27, its first
 * breakdown by contents): its top parts are its breakdown, each part with
 * parts inside it is broken down into those, and a bottom section is left to
 * be broken down into its concepts. Patrick: the whole tree at once, "so as
 * to not waste tokens". A part's remembered `breakdown` is its parts, so a
 * deleted one comes back with a double-click, as a concept does.
 *
 * @param map The course.
 * @param nodeId The item broken down (the paper).
 * @param parts Its parts, in reading order.
 * @param again Replace its breakdown, as "Break it down again" does.
 * @returns The new map (the input is not mutated).
 */
export function withContents(
  map: KnowledgeMap,
  nodeId: string,
  parts: ContentsPart[],
  again = false,
): KnowledgeMap {
  const byParent = partsByParent(parts)
  const top = byParent.get('') ?? []
  let next = again ? withBreakdownAgain(map, nodeId, top) : withChildren(map, nodeId, top)
  // Each part's own parts, top down: in reading order a parent comes first.
  // A redo puts them on new, as `withBreakdownAgain` does its top level, never
  // revived from the archive with the old tree's lessons.
  for (const part of parts) {
    const inside = byParent.get(part.ref)
    const id = SECTION_PREFIX + part.ref
    const parent = next.nodes[id]
    if (!inside?.length || !parent || parent.expanded) continue
    next = attached(
      { ...next, nodes: { ...next.nodes, [id]: { ...parent, expanded: true, breakdown: inside } } },
      id,
      inside,
      again,
    )
  }
  if (!again) return next
  const nodes = { ...next.nodes }
  for (const part of parts) {
    const id = SECTION_PREFIX + part.ref
    if (nodes[id]) nodes[id] = { ...nodes[id], freshLesson: true }
  }
  return { ...next, nodes }
}

/**
 * An item and everything linked to it (v8.23.0, the citation graph's focus):
 * what it needs, what needs it, and the syntheses lines join it to (its
 * members and target, for a synthesis; the syntheses holding it or building
 * toward it, for anything else).
 *
 * @param map The course.
 * @param nodeId The item.
 * @returns The ids, the item's own included.
 */
export function neighbourhood(map: KnowledgeMap, nodeId: string): Set<string> {
  const found = new Set([nodeId])
  for (const edge of map.edges) {
    if (edge.from === nodeId) found.add(edge.to)
    if (edge.to === nodeId) found.add(edge.from)
  }
  for (const link of synthesisLinks(map)) {
    if (link.from === nodeId) found.add(link.to)
    if (link.to === nodeId) found.add(link.from)
  }
  return found
}

/** A synthesis's line as drawn: to each of its concepts, and from its target. */
export interface SynthesisLink {
  from: string
  to: string
}

/**
 * The lines a course's syntheses draw (v8.23.0): from each synthesis to each of
 * its concepts, and from the item it builds toward to the synthesis, so the
 * arrows read "needs" the way the course's own edges do. Drawn only, never
 * walked: they are not `edges`.
 *
 * @param map The course.
 * @returns One line per synthesis member, plus one per synthesis to its target.
 */
export function synthesisLinks(map: KnowledgeMap): SynthesisLink[] {
  const links: SynthesisLink[] = []
  for (const node of Object.values(map.nodes)) {
    if (node.kind !== 'synthesis') continue
    for (const member of node.members ?? [])
      if (map.nodes[member]) links.push({ from: node.id, to: member })
    if (node.toward && map.nodes[node.toward]) links.push({ from: node.toward, to: node.id })
  }
  return links
}

/**
 * The items whose names contain the find bar's text (v8.20.0): a plain,
 * case-insensitive substring match, as the citation graph's find does over
 * titles. Names only: a lesson's text would match nearly any word.
 *
 * @param map The course.
 * @param query The find bar's contents.
 * @returns The matching ids, or null when the box is empty (no find running).
 */
export function findItems(map: KnowledgeMap, query: string): Set<string> | null {
  const needle = query.trim().toLowerCase()
  if (!needle) return null
  return new Set(
    Object.values(map.nodes)
      .filter((node) => node.title.toLowerCase().includes(needle))
      .map((node) => node.id),
  )
}

/**
 * Whether `target` is reachable from `start` by following "needs" edges.
 *
 * @param map The course.
 * @param start Where to walk from.
 * @param target What to look for.
 * @returns True when `start` already (transitively) needs `target`.
 */
function reaches(map: KnowledgeMap, start: string, target: string): boolean {
  const stack = [start]
  const seen = new Set<string>()
  while (stack.length) {
    const current = stack.pop()!
    if (current === target) return true
    if (seen.has(current)) continue
    seen.add(current)
    for (const edge of needs(map, current)) stack.push(edge.to)
  }
  return false
}

/**
 * Attach an item's prerequisites. A prerequisite already on the map gets a
 * new edge rather than a second node, which is the point of a graph. An edge
 * that would close a loop (the prerequisite already needs this item) is
 * dropped, so the course always has an order.
 *
 * @param map The course.
 * @param parentId The item that was broken down.
 * @param children The tutor's prerequisites for it.
 * @returns The new map (the input is not mutated).
 */
export function withChildren(
  map: KnowledgeMap,
  parentId: string,
  children: KnowledgeChild[],
): KnowledgeMap {
  const parent = map.nodes[parentId]
  if (!parent || parent.expanded) return map
  // A concept expanded from its lesson before this breakdown (v8.25.0) stays
  // part of what it remembers.
  const listed = new Set(children.map(childId))
  const earlier = (parent.breakdown ?? []).filter((child) => !listed.has(childId(child)))
  return attached(
    {
      ...map,
      nodes: {
        ...map.nodes,
        [parentId]: { ...parent, expanded: true, breakdown: [...children, ...earlier] },
      },
    },
    parentId,
    children,
  )
}

/**
 * Hang one more prerequisite under an item (v8.25.0): the concept behind a
 * passage the reader highlighted in its lesson and expanded. It goes through
 * the same linking as a breakdown, so a concept already on the course gets an
 * edge rather than a second node, one deleted before comes back as it was,
 * and an edge that would close a loop is dropped. Unlike a breakdown it
 * leaves the item's `expanded` as it was (double-clicking still breaks it
 * down), and it joins the item's `breakdown`, so deleting it can be undone
 * like any other prerequisite (`missingChildren`).
 *
 * @param map The course.
 * @param parentId The item whose lesson the passage is in.
 * @param child The concept, and why the item needs it.
 * @returns The new map (the input is not mutated); unchanged when the edge
 *   is already there or would close a loop.
 */
export function withPrerequisite(
  map: KnowledgeMap,
  parentId: string,
  child: KnowledgeChild,
): KnowledgeMap {
  const parent = map.nodes[parentId]
  if (!parent || parent.kind === 'synthesis') return map
  const linked = attached(map, parentId, [child])
  if (linked.edges.length === map.edges.length) return map
  const breakdown = parent.breakdown ?? []
  const id = childId(child)
  return breakdown.some((listed) => childId(listed) === id)
    ? linked
    : {
        ...linked,
        nodes: { ...linked.nodes, [parentId]: { ...parent, breakdown: [...breakdown, child] } },
      }
}

/**
 * Link prerequisites under an item (see `withChildren`).
 *
 * @param map The course.
 * @param parentId The item.
 * @param children The prerequisites.
 * @param fresh Put a missing one on new, never revived from the archive (a
 *              redo's clean slate).
 * @returns The new map.
 */
function attached(
  map: KnowledgeMap,
  parentId: string,
  children: KnowledgeChild[],
  fresh = false,
): KnowledgeMap {
  let next: KnowledgeMap = { ...map, edges: [...map.edges] }
  for (const child of children) {
    const id = childId(child)
    if (!id || id === parentId) continue
    if (next.edges.some((edge) => edge.from === parentId && edge.to === id)) continue
    if (next.nodes[id] && reaches(next, id, parentId)) continue
    if (!next.nodes[id]) next = fresh ? created(next, id, child) : revived(next, id, child)
    next.edges.push({ from: parentId, to: id, why: child.why })
  }
  return next
}

/**
 * Put a concept on the course new, whatever the archive holds of it (a redo,
 * v8.23.0): its archived copy is dropped, but a check-off it had survives.
 * So does a concept Memory covers (stage 2, 2026-12-31,
 * `already_known`): it arrives checked off, same as a reader's own check-off
 * elsewhere would.
 *
 * @param map The course.
 * @param id The concept's id.
 * @param child The concept (or section) as the breakdown gave it.
 * @returns The map with it on.
 */
function created(map: KnowledgeMap, id: string, child: KnowledgeChild): KnowledgeMap {
  const { [id]: archived, ...archive } = map.archive ?? {}
  const arrives = archived?.wasKnown || child.already_known
  return {
    ...map,
    nodes: { ...map.nodes, [id]: nodeFor(id, child) },
    archive,
    known: arrives && !map.known.includes(id) ? [...map.known, id] : map.known,
  }
}

/**
 * Put a concept on the course: as it was, from the archive, when it was
 * deleted before (v8.23.0), linked again to whatever of its own breakdown is
 * still on the course; otherwise new — arriving checked off when Memory
 * covers it (stage 2, 2026-12-31, `already_known`).
 *
 * @param map The course (its `edges` may be pushed to).
 * @param id The concept's id.
 * @param child The concept (or section), for a new one.
 * @returns The map with it on.
 */
function revived(map: KnowledgeMap, id: string, child: KnowledgeChild): KnowledgeMap {
  const archived = map.archive?.[id]
  if (!archived) {
    return {
      ...map,
      nodes: { ...map.nodes, [id]: nodeFor(id, child) },
      known: child.already_known && !map.known.includes(id) ? [...map.known, id] : map.known,
    }
  }
  const { wasKnown, ...node } = archived
  const { [id]: _taken, ...archive } = map.archive ?? {}
  const next: KnowledgeMap = {
    ...map,
    nodes: { ...map.nodes, [id]: node },
    archive,
    known: wasKnown && !map.known.includes(id) ? [...map.known, id] : map.known,
  }
  for (const child of node.breakdown ?? []) {
    const linked = childId(child)
    if (!next.nodes[linked] || linked === id || reaches(next, linked, id)) continue
    if (next.edges.some((edge) => edge.from === id && edge.to === linked)) continue
    next.edges.push({ from: id, to: linked, why: child.why })
  }
  return next
}

/** Where a concept with no level sorts: after every ranked one. */
const UNRANKED = Number.MAX_SAFE_INTEGER

/**
 * What the ranker is asked about a course (2026-12-30): every concept with
 * its links and any level it had, or null when there is nothing to ask: a
 * course by contents, whose order is the document's own, fewer than two
 * concepts to compare, or every one ranked already.
 *
 * @param map The course.
 * @returns The paper's title, the concepts, and their ids in the same order.
 */
export function rankingOf(
  map: KnowledgeMap,
): { title: string; concepts: RankedConcept[]; ids: string[] } | null {
  if (breakdownBy(map) !== 'concepts') return null
  const nodes = Object.values(map.nodes).filter((node) => node.kind === 'concept')
  if (nodes.length < 2 || nodes.every((node) => node.level)) return null
  const ids = nodes.map((node) => node.id)
  const position = new Map(ids.map((id, index) => [id, index]))
  const concepts = nodes.map((node) => ({
    title: node.title,
    needs: needs(map, node.id)
      .map((edge) => position.get(edge.to))
      .filter((index) => index !== undefined),
    ...(node.level && { level: node.level }),
  }))
  return { title: map.nodes[map.rootId].title, concepts, ids }
}

/**
 * Give concepts their levels (2026-12-30), in place of any they had. One
 * gone from the course since it was asked about is passed over.
 *
 * @param map The course.
 * @param levels Level by concept id.
 * @returns The new map (the input is not mutated).
 */
export function withLevels(map: KnowledgeMap, levels: Record<string, number>): KnowledgeMap {
  const nodes = { ...map.nodes }
  for (const [id, level] of Object.entries(levels)) {
    const node = nodes[id]
    if (level && node?.kind === 'concept') nodes[id] = { ...node, level }
  }
  return { ...map, nodes }
}

/**
 * The course, in teaching order: every item after everything it needs (a
 * post-order walk from the paper), so the deepest unknowns come first and the
 * paper itself is the last lesson. Among the things one item needs, the most
 * foundational is taught first (its `level`, 2026-12-30), and those with no
 * level after, in the order the breakdown gave them. A known item counts as done and what it
 * needs is not walked — knowing it prunes that part of the course. A shared
 * prerequisite appears once.
 *
 * Syntheses are lessons too (v8.23.0, Patrick: Next lesson should land on
 * them): each comes after everything it combines and just before the item it
 * builds toward, an inner synthesis before one holding it. One building
 * toward a known item is pruned with what that item needs. They were kept
 * out of the plan while they were optional extras.
 *
 * @param map The course.
 * @returns Node ids in order.
 */
export function courseOrder(map: KnowledgeMap): string[] {
  const known = new Set(map.known)
  const order: string[] = []
  const seen = new Set<string>()
  const towardOf = new Map<string, string[]>()
  for (const node of Object.values(map.nodes))
    if (node.kind === 'synthesis' && node.toward)
      towardOf.set(node.toward, [...(towardOf.get(node.toward) ?? []), node.id])
  const visit = (id: string) => {
    if (seen.has(id) || !map.nodes[id]) return
    seen.add(id)
    if (map.nodes[id].kind === 'synthesis') {
      // What it combines first: its concepts, and any synthesis inside it.
      for (const member of map.nodes[id].members ?? []) visit(member)
    } else if (!known.has(id)) {
      const level = (needed: string) => map.nodes[needed]?.level ?? UNRANKED
      const easiest = needs(map, id).map((edge) => edge.to)
      easiest.sort((left, right) => level(left) - level(right))
      for (const needed of easiest) visit(needed)
      for (const synthesisId of towardOf.get(id) ?? []) visit(synthesisId)
    }
    order.push(id)
  }
  visit(map.rootId)
  return order
}

/**
 * How far through the course the reader is.
 *
 * @param map The course.
 * @returns Lessons in the course, and how many are still unchecked.
 */
export function progress(map: KnowledgeMap): { total: number; left: number } {
  const known = new Set(map.known)
  const order = courseOrder(map)
  return { total: order.length, left: order.filter((id) => !known.has(id)).length }
}

/**
 * The lesson after this one: the next unchecked item in course order,
 * wrapping to the first unchecked one.
 *
 * @param map The course.
 * @param currentId The lesson on screen, if any.
 * @returns The next item's id, or null when nothing is left.
 */
export function nextLesson(map: KnowledgeMap, currentId: string | null): string | null {
  const known = new Set(map.known)
  const order = courseOrder(map)
  const left = order.filter((id) => !known.has(id))
  if (!left.length) return null
  const position = currentId ? order.indexOf(currentId) : -1
  return left.find((id) => order.indexOf(id) > position && id !== currentId) ?? left[0]
}

/**
 * How the paper's breakdown was made (2026-12-28): as the course says, else
 * by what it holds (a course from before the switch).
 *
 * @param map The course.
 * @returns Concepts or contents, or null while the paper isn't broken down.
 */
export function breakdownBy(map: KnowledgeMap): BreakdownBy | null {
  if (map.by) return map.by
  const root = map.nodes[map.rootId]
  if (!root?.expanded) return null
  const sections = needs(map, map.rootId).some((edge) => map.nodes[edge.to]?.kind === 'section')
  return sections || root.breakdown?.some((child) => child.section) ? 'contents' : 'concepts'
}

/** A lesson's own fields, carried to the same concept in the other view. */
const LESSON_FIELDS = [
  'lesson',
  'images',
  'grounding',
  'summary',
  'visual',
  'visualChat',
  'visited',
  'fitFor',
] as const

/**
 * The paper alone, its lesson kept, for a breakdown the other way: what the
 * course starts from the first time it switches.
 *
 * @param map The course.
 * @returns The map with nothing under the paper.
 */
export function paperAlone(map: KnowledgeMap): KnowledgeMap {
  const { expanded: _expanded, breakdown: _breakdown, ...root } = map.nodes[map.rootId]
  const { other: _other, by: _by, ...rest } = map
  return {
    ...rest,
    nodes: { [map.rootId]: root },
    edges: [],
    known: map.known.filter((id) => id === map.rootId),
    openId: map.openId === map.rootId ? map.rootId : null,
  }
}

/**
 * Switch the paper's breakdown the other way (2026-12-28, Patrick): the
 * course as it is now is kept whole (`other`) and the other way's shows in
 * its place: the one kept from before, with no call, or the first time the
 * breakdown just made (`found`). Nothing is lost going back and forth:
 *
 * - **The paper is one item in both**: its lesson, check-off and the rest
 *   go with it, and only its breakdown changes.
 * - **A concept in both views keeps what was learned of it in either**: a
 *   lesson written in one shows in the other, and so does its check-off.
 * - **A concept only the view going away holds** waits in the archive, so a
 *   breakdown in this view naming it brings it back as it was (`revived`).
 *
 * A document with no contents gives concepts when asked for contents: the
 * course then stays as it is, knowing there are none (`hasContents`).
 *
 * @param map The course.
 * @param by The way to switch to.
 * @param found The breakdown made that way, the first time (none kept).
 * @returns The new map (the input is not mutated); unchanged when it
 *   already shows that way, or there is nothing to switch to.
 */
export function withSwitched(
  map: KnowledgeMap,
  by: BreakdownBy,
  found?: { children: KnowledgeChild[]; sections?: ContentsPart[] },
): KnowledgeMap {
  const current = breakdownBy(map)
  if (current === by) return map
  const kept = map.other && breakdownBy(map.other) === by ? map.other : null
  let incoming: KnowledgeMap
  if (kept) incoming = kept
  else if (!found) return map
  else if (by === 'contents' && !found.sections?.length) return { ...map, hasContents: false }
  else {
    const base = paperAlone(map)
    incoming = found.sections?.length
      ? withContents(base, map.rootId, found.sections)
      : withChildren(base, map.rootId, found.children)
  }
  const { other: _other, ...leaving } = map
  const shelf: KnowledgeMap = { ...leaving, ...(current && { by: current }) }
  // The paper, as it is now, with the incoming view's breakdown.
  const incomingRoot = incoming.nodes[map.rootId]
  const { expanded: _expanded, breakdown: _breakdown, ...paper } = map.nodes[map.rootId]
  const nodes: Record<string, KnowledgeNode> = {
    ...incoming.nodes,
    [map.rootId]: {
      ...paper,
      ...(incomingRoot?.expanded && { expanded: true }),
      ...(incomingRoot?.breakdown && { breakdown: incomingRoot.breakdown }),
    },
  }
  const known = new Set(incoming.known)
  if (map.known.includes(map.rootId)) known.add(map.rootId)
  else known.delete(map.rootId)
  const archive: Record<string, ArchivedNode> = { ...incoming.archive }
  for (const node of Object.values(map.nodes)) {
    if (node.id === map.rootId || node.kind === 'synthesis') continue
    const there = nodes[node.id]
    if (there) {
      // In both: what was learned in the view going away comes along.
      if (!there.lesson && node.lesson) {
        const carried: Partial<KnowledgeNode> = {}
        for (const field of LESSON_FIELDS)
          if (node[field] !== undefined) Object.assign(carried, { [field]: node[field] })
        nodes[node.id] = { ...there, ...carried }
      }
      if (map.known.includes(node.id)) known.add(node.id)
    } else archive[node.id] = { ...node, ...(map.known.includes(node.id) && { wasKnown: true }) }
  }
  return {
    ...incoming,
    nodes,
    known: [...known],
    archive,
    openId: map.openId && nodes[map.openId] ? map.openId : null,
    by,
    hasContents: by === 'contents' ? true : map.hasContents,
    other: shelf,
  }
}
