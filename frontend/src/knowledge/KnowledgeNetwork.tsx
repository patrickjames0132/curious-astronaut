/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The knowledge network (Phase 5b): a short course on what a reader needs
 * to know before a paper makes sense, drawn as a **graph of ideas**. The
 * paper sits in the middle; breaking an item down adds the concepts it needs
 * as new nodes, and a concept two items share is one node with two arrows
 * into it. A click opens the item's lesson in a side panel; a double-click
 * breaks it down. The course controls (2D / Pyramid and the citation
 * graph's Release · Fit · Clear row) fold into a sliders button like the
 * citation graph's, a legend
 * sits bottom-left, and the citation graph's find bar sits bottom-right
 * (v8.20.0): it dims every item whose name doesn't match, and "select"
 * (or Enter) adds the matches to the check-off selection.
 *
 * Since v8.25.0 a passage highlighted in a lesson can be explained (or,
 * since v9.58.0, simplified) by the course's assistant (`assistant/`,
 * docked by the shell) or expanded into a concept the lesson's item needs.
 *
 * Since v8.42.0 a third view, the **pyramid**, stacks the course in rows
 * (foundations at the bottom, the paper on top) and fades what the reader's
 * check-offs let them skip, so what is left to learn stands out. Since
 * v9.94.0 its rows come in two orders, Foundations or Tree, chosen in the
 * controls and remembered here like the view.
 *
 * This component owns the in-flight state (which items are being broken
 * down, which failed) and the calls; the course itself lives on the thread
 * (`ThreadRecord.knowledge`), so it saves with the exploration and survives
 * leaving the tool.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  expandKnowledge,
  expandPhrase,
  synthesizeKnowledge,
  syncCourseKnown,
  type AnswerFigure,
  type KnowledgePaper,
  type KnowledgeSection,
} from '../api'
import Lightbox from '../figures/Lightbox'
import { chosenFigure, interactiveMessage } from '../figures/interactive'
import TutorWidget from '../visuals/TutorWidget'
import VisualModal from '../visuals/VisualModal'
import { openVisual, useVisual, useWorkingVisuals, type VisualChat } from '../visuals/jobs'
import { useAppDispatch, useAppSelector } from '../store'
import { conceptsCleared } from '../store/highlight'
import {
  knowledgeDeleted,
  knowledgeForgotten,
  knowledgeContents,
  knowledgeExpanded,
  knowledgeSwitched,
  knowledgePrerequisiteAdded,
  knowledgeKnownSet,
  knowledgeKnownToggled,
  knowledgeLessonCleared,
  knowledgeWriterChosen,
  knowledgeOpened,
  knowledgeStarted,
  knowledgeRestored,
  knowledgeUnhidden,
  knowledgeHiddenChanged,
  knowledgeSynthesized,
  knowledgeVisualKept,
  knowledgeVisualChat,
  threadReaderPlaceSet,
  threadReaderViewSet,
  threadReturnSet,
  threadSourceId,
  type ReaderPlace,
  type ThreadRecord,
} from '../store/explorations'
import { useToolNav } from '../tools/toolNav'
import { FigureReturnContext, type FigureReturn } from '../figures/figureReturn'
import FindBar, { type FindCopy } from '../graph/controls/FindBar'
import GraphHelp from '../graph/controls/GraphHelp'
import { usePresence } from '../ui/usePresence'
import { useBoxSelect } from '../ui/useBoxSelect'
import { useEscapeClear } from '../graph/hooks/useEscapeClear'
import { focusAnchor, focusOf } from '../graph/model'
import KnowledgeControls, { type KnowledgeView } from './KnowledgeControls'
import KnowledgeGraph, { type KnowledgeEngine } from './KnowledgeGraph'
import KnowledgeLegend from './KnowledgeLegend'
import KnowledgePanel, { type PhraseNote } from './KnowledgePanel'
import SelectionBar from './SelectionBar'
import { askCourse, lessonMessage, type LessonAsk, type LessonQuote } from './assistant/askCourse'
import {
  breakdownBy,
  courseOrder,
  paperAlone,
  SYNTHESIS_PREFIX,
  courseNames,
  createMap,
  neighbourhood,
  findItems,
  findSynthesis,
  fitNeeds,
  isCurrentMap,
  hiddenBetween,
  lessonText,
  withoutImageMarks,
  missingChildren,
  nameKey,
  redundancy,
  stepOf,
  synthesisTarget,
  synthesizable,
  tutorPath,
  withPrerequisite,
  withoutItems,
  type BreakdownBy,
  type HiddenBatch,
  type KnowledgeMap,
  type KnowledgeNode,
  type HiddenChange,
  withHiddenChange,
  withUnhidden,
} from './model'
import { useLessons } from './useLessons'
import { OPEN_LESSON_EVENT, type LessonAsked } from './openLesson'
import { setCourseSelection } from './courseSelection'
import {
  nextToWrite,
  sectionsToWrite,
  setAutoTutor,
  useAutoTutor,
  useAutoTutorAtOnce,
} from './autoTutor'
import CaveatCard from '../ui/CaveatCard'
import { useFeatureReady } from '../setup/readiness'
import { type BubbleMode } from './bubbles'
import { unsettled, type PyramidOrder } from './pyramid'
import { useRanking } from './useRanking'
import './knowledge.css'
import { trackBusy } from '../tools/busy'

/** The find bar's wording over a course. */
const FIND_COPY: FindCopy = {
  toggleLabel: 'Find a concept on the graph',
  toggleTitle: 'Find a concept on the graph by name',
  placeholder: 'Find a concept…',
  inputLabel: 'Find a concept on the graph by name',
  inputTitle:
    'Spotlight the concepts whose names contain this. Enter selects them all, ready to check off or delete.',
  selectTitle: (count) =>
    `Select all ${count} matching item${count === 1 ? '' : 's'}, ready to check off or delete`,
}

/** localStorage key for the per-browser view: 'pyramid' the pyramid
 *  (v8.42.0), anything else 2D. Named for the 3D view it first remembered
 *  ('1' 3D, '0' 2D), which v9.68.0 removed: a stored '1' now opens 2D. */
const MODE_KEY = 'ca.knowledge3d'

/**
 * The remembered view.
 *
 * @returns 2D unless the pyramid was chosen last.
 */
function readView(): KnowledgeView {
  const stored = readPreference(MODE_KEY)
  return stored === 'pyramid' ? 'pyramid' : '2d'
}

/** localStorage key for how the pyramid orders its rows (v9.94.0). */
const ORDER_KEY = 'ca.knowledgePyramidOrder'

/** What the depth arrow means, on its labels (v10.40.2). */
const DEPTH_TITLE =
  'Nova ranks the course’s concepts side by side, by how much you need to understand first. An item always sits above what it depends on'

/**
 * The remembered pyramid order.
 *
 * @returns Foundations unless the tree was chosen last.
 */
function readOrder(): PyramidOrder {
  return readPreference(ORDER_KEY) === 'tree' ? 'tree' : 'foundations'
}

/** localStorage key for which speech bubbles the Graph view shows (v9.82.0). */
const PICTURES_KEY = 'ca.knowledgeBubbles'

/**
 * The remembered Image bubbles choice.
 *
 * @returns Auto ('fit') unless All or None was chosen last.
 */
function readPictures(): BubbleMode {
  const stored = readPreference(PICTURES_KEY)
  return stored === 'all' || stored === 'none' ? stored : 'fit'
}

/** How long the "Deleted …" note stays up, in ms. */
const DELETED_NOTE_MS = 6000

/**
 * The note after hiding (v8.23.0, "Delete" until v8.26.0), with the way
 * back; or after a permanent delete, which has none.
 *
 * @param picked How many items the reader hid.
 * @param extra How many more went with them.
 * @param forever Deleted for good (v8.26.0), not hidden.
 * @returns E.g. "Hid 2 items and 3 more with them. …".
 */
function deletedMessage(picked: number, extra: number, forever = false): string {
  const them = picked === 1 ? 'it' : 'them'
  const verb = forever ? 'Deleted' : 'Hid'
  const head = picked === 1 ? `${verb} it` : `${verb} ${picked} items`
  const tail = extra > 0 ? ` and ${extra} more with ${them}` : ''
  if (forever) return `${head} for good${tail}.`
  return `${head}${tail}. Double-click what needed ${them} to bring ${them} back.`
}

/**
 * The paper at the root of a thread's course.
 *
 * @param thread The paper thread.
 * @returns The paper, from the thread's hydrated details or its seed.
 */
function rootPaper(thread: ThreadRecord): KnowledgePaper {
  const paper = thread.paper
  if (paper)
    return {
      id: paper.id,
      title: paper.title,
      year: paper.year,
      abstract: paper.abstract,
      arxiv_id: paper.arxiv_id,
      url: paper.url,
      authors: paper.authors,
    }
  const seed = thread.data.graph_ref?.seed
  // A library source's thread id carries a suffix since v10.7.0
  // (`source:<id>#…`); its identity is the `source:<id>` the server knows.
  return { id: seed?.id ?? thread.identity ?? thread.id, title: seed?.title ?? thread.title }
}

/**
 * Where a section's grounded line opens the Reader (2026-12-27): a render's
 * section in the text view, a PDF part at its first page.
 *
 * @param section The section's place in the document.
 * @returns The Reader place, or null for a PDF part with no page.
 */
function readerPlaceOf(section: KnowledgeSection): ReaderPlace | null {
  if (!section.ref.startsWith('pdf:')) return { view: 'text', at: section.ref, fraction: 0 }
  return section.pages ? { view: 'pdf', at: `page:${section.pages[0]}`, fraction: 0 } : null
}

/**
 * What a breakdown reads besides the item (2026-12-27): the paper's ids for
 * the paper itself (its references, its outline, or its contents), and for
 * a section its ref and the course's paper, whose text it reads.
 *
 * @param map The course.
 * @param node The item broken down.
 * @returns The extra fields of its `item`.
 */
function breakdownGrounding(
  map: KnowledgeMap,
  node: KnowledgeNode,
): { paper_id?: string; arxiv_id?: string; section?: string } {
  const paper = node.paper ?? (node.section ? map.nodes[map.rootId]?.paper : undefined)
  if (!paper) return {}
  return {
    paper_id: paper.id,
    ...(paper.arxiv_id && { arxiv_id: paper.arxiv_id }),
    ...(node.section && { section: node.section.ref }),
  }
}

/** No node pinned: a view's state as it opens. */
const NONE_PINNED: ReadonlySet<string> = new Set()

/** The in-flight key of a switch between Concepts and Contents. */
const SWITCH = '\u0000switch'

/**
 * What the canvas's card says while the paper breaks down (2026-12-28,
 * Patrick: the ring on the paper alone read as a pause), as the Citation
 * Graph's "Building graph…" card does.
 *
 * @param title The paper's title.
 * @param state What is happening: the course's first breakdown, a redo, or
 *   a switch to a way.
 * @param by The way it breaks down.
 * @returns The card's words.
 */
export function breakdownLabel(
  title: string,
  state: 'first' | 'again' | 'switch',
  by: BreakdownBy,
): string {
  if (by === 'contents')
    return state === 'first' ? 'Reading its contents…' : 'Laying out the contents…'
  if (state === 'switch') return 'Breaking it down by concepts…'
  if (state === 'again') return 'Breaking it down again…'
  return `Breaking down ${title}…`
}

/**
 * Read a remembered view preference.
 *
 * @param key Its localStorage key.
 * @returns The stored value, or null when absent or unreadable.
 */
function readPreference(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/**
 * Remember a view preference; a private window just doesn't remember it.
 *
 * @param key Its localStorage key.
 * @param value The value.
 */
function writePreference(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Unwritable storage: the choice lasts for this visit only.
  }
}

/**
 * Render a paper thread's knowledge network.
 *
 * @param props Component props.
 * @param props.thread The active paper thread.
 * @param props.children The shell's floating overlays (the ‹ pill, errors).
 * @param props.onAssistant Open the course's assistant (a lesson's Explain),
 *   with a passage for its bar (a lesson's Chat, v8.26.0).
 * @returns The network.
 */
export default function KnowledgeNetwork({
  thread,
  children,
  onAssistant,
  tourStage,
}: {
  thread: ThreadRecord
  children?: ReactNode
  onAssistant?: (quote?: LessonQuote) => void
  /** The guided tour's staging: `'lesson'` holds an item's panel open for
   *  the tour's panel stops. */
  tourStage?: string
}) {
  const dispatch = useAppDispatch()
  const threadId = thread.id
  // A lesson's figure followed into this course's own Reader leaves Back to
  // Knowledge Graph there, as the grounded line does (2026-12-27).
  const sourceId = threadSourceId(thread)
  const figureReturn = useMemo<FigureReturn>(
    () => ({ threadId, sourceId, tool: 'knowledge' }),
    [threadId, sourceId],
  )
  const provider = thread.data.provider ?? 's2'
  const map = isCurrentMap(thread.knowledge) ? thread.knowledge : undefined
  const [expanding, setExpanding] = useState<ReadonlySet<string>>(new Set())
  const [failed, setFailed] = useState<Record<string, string>>({})
  // The way the paper's breakdown is being switched to, while it is made
  // (2026-12-28), and why the last switch couldn't be.
  const [switching, setSwitching] = useState<BreakdownBy | null>(null)
  const [switchFailed, setSwitchFailed] = useState<string | null>(null)
  // The paper's breakdown or switch in flight, so the card's ✕ can stop it
  // (2026-12-28, Patrick): by the item broken down, or SWITCH for a switch.
  const inFlight = useRef(new Map<string, AbortController>())
  // A paper breaks down into its concepts at first, a library source into
  // its own chapters and sections (Patrick, 2026-12-28): the switch in the
  // controls changes it, course by course.
  const firstBy: BreakdownBy = sourceId ? 'contents' : 'concepts'
  const [focus, setFocus] = useState<{ id: string; seq: number } | null>(null)
  const [view, setView] = useState<KnowledgeView>(readView)
  const [pictures, setPictures] = useState<BubbleMode>(readPictures)
  const [order, setOrder] = useState<PyramidOrder>(readOrder)
  const [fitSignal, setFitSignal] = useState(0)
  const { drafts, write, quick, stop, writing, refit, refitting } = useLessons(threadId, provider)
  // A lesson image enlarged full-screen (v8.24.0); held here, outside the
  // sliding panel, like the other tools' lightboxes.
  const [enlarged, setEnlarged] = useState<AnswerFigure | null>(null)
  // Items' interactive visuals (v10.1.0): each a job (`visuals/jobs`)
  // under this thread's key, so they're drawn in the background, several at
  // once, ring their nodes while Nova works and spin the card home; shown
  // in the lesson, and full screen on request.
  const visualPrefix = `knowledge:${threadId}:visual:`
  const [fullScreen, setFullScreen] = useState<string | null>(null)
  const closeFullScreen = useCallback(() => setFullScreen(null), [])
  const drawing = useWorkingVisuals(visualPrefix)
  // Items picked to check off together (v8.17.0): shift-click toggles one,
  // an alt-drag box adds the nodes inside it, as on the citation graph. Not
  // saved: a selection is a moment's gesture, not part of the course. Since
  // v9.71.0 it is also Nova's scope, as on the citation graph: mirrored to
  // `courseSelection`, where asking and the bar's note read it.
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    // Only what is on the course: a hidden selection (v9.78.0) is no scope.
    setCourseSelection(
      threadId,
      [...selected].filter((nodeId) => map?.nodes[nodeId]),
    )
  }, [threadId, selected, map])
  useEffect(() => () => setCourseSelection(threadId, []), [threadId])
  // A synthesis in flight, and why the last one failed (v8.23.0).
  const [synthesizing, setSynthesizing] = useState(false)
  const [synthesisError, setSynthesisError] = useState<string | null>(null)
  useEffect(() => setSynthesisError(null), [selected])
  // The find bar's text. Not saved either, and a new course starts empty.
  const [findQuery, setFindQuery] = useState('')
  useEffect(() => setFindQuery(''), [threadId])
  const engineRef = useRef<KnowledgeEngine | null>(null)
  // Nodes pinned by a drag or the panel's pin, for the controls' Release count, the selection
  // bar's Unpin and the lesson panel's pin. The pins live on the view's own
  // node objects, so switching 2D/Pyramid starts unpinned.
  const [pinned, setPinned] = useState<ReadonlySet<string>>(NONE_PINNED)

  // The canvas fills whatever the panel leaves it.
  const wrapRef = useRef<HTMLDivElement>(null)
  const clearSelection = useCallback(() => setSelected(new Set()), [])
  const toggleSelected = useCallback(
    (nodeId: string) =>
      setSelected((previous) => {
        const next = new Set(previous)
        if (!next.delete(nodeId)) next.add(nodeId)
        return next
      }),
    [],
  )
  const box = useBoxSelect({
    wrapRef,
    // Every node inside the box, dimmed or not (v9.78.0, Patrick): an open
    // lesson's focus dims all but its neighbours, and the box used to skip
    // them, so picking across the course meant closing the lesson first. A
    // find still narrows the box to its matches, the point of a find.
    hitTest: (bounds) =>
      (engineRef.current?.nodesIn(bounds) ?? []).filter(
        (nodeId) => !foundRef.current || foundRef.current.has(nodeId),
      ),
    onPick: (ids) => setSelected((previous) => new Set([...previous, ...ids])),
    onClear: clearSelection,
  })
  const [size, setSize] = useState({ width: 800, height: 600 })
  useEffect(() => {
    const element = wrapRef.current
    if (!element) return
    const observer = new ResizeObserver(() =>
      setSize({ width: element.clientWidth, height: element.clientHeight }),
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // The first open starts the course with the paper as its only node (and
  // replaces a course saved in an older shape).
  useEffect(() => {
    if (!map) dispatch(knowledgeStarted({ threadId, map: createMap(rootPaper(thread)) }))
  }, [dispatch, thread, threadId, map])

  // Memory (2026-12-30, renamed from "What You Know" 2026-12-31): synced to the shared knowledge base on every
  // check-off change, and once more each time this course is opened — the
  // same call does both the live sync and, for a course checked off before
  // this shipped, the one-time backfill. An un-check (the item simply isn't
  // in `map.known` any more) removes it from the shared list too.
  useEffect(() => {
    if (!map) return
    const items = map.known.map((nodeId) => ({
      id: nodeId,
      title: map.nodes[nodeId]?.title ?? nodeId,
    }))
    void syncCourseKnown(threadId, thread.title, items).catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the known ids, not the whole map
  }, [threadId, thread.title, map?.known.join(',')])

  const found = useMemo(() => (map ? findItems(map, findQuery) : null), [map, findQuery])
  const foundRef = useRef(found)
  foundRef.current = found
  // The citation graph's focus (v8.23.0), by its own rules (`graph/model`):
  // the open item holds its links lit; hovering one of them shows that
  // one's links instead; hovering with nothing open lights the hovered
  // item's; a find outranks them all. Only the anchor's edges stay lit.
  const [hoverId, setHoverId] = useState<string | null>(null)
  // The item a Connections row points at (v8.23.0): it lights like a hover,
  // but alone with the open item (and the edge between them), not with its
  // whole neighbourhood as a hover on the canvas does (Patrick).
  const [pointedId, setPointedId] = useState<string | null>(null)
  const heldId = map?.openId && map.nodes[map.openId] ? map.openId : null
  const held = useMemo(() => (map && heldId ? neighbourhood(map, heldId) : null), [map, heldId])
  const hover = useMemo(
    () => (map && hoverId && map.nodes[hoverId] ? neighbourhood(map, hoverId) : null),
    [map, hoverId],
  )
  const pointed = useMemo(
    () =>
      map && pointedId && map.nodes[pointedId]
        ? new Set([pointedId, ...(heldId ? [heldId] : [])])
        : null,
    [map, pointedId, heldId],
  )
  const litHoverId = hover ? hoverId : null
  // The concepts a Nova answer drew on (v9.71.0, `assistant/useAnswerConcepts`),
  // with the open item beside them. They outrank the open item's own
  // neighbourhood, unlike the Citation Graph's lit papers, since a lesson is
  // usually open while Nova is asked about it; a find and a hover still win.
  const litConcepts = useAppSelector((state) => state.highlight?.concepts)
  const used = useMemo(() => {
    if (!map || litConcepts?.threadId !== threadId) return null
    const ids = litConcepts.ids.filter((id) => map.nodes[id])
    return ids.length ? new Set(ids) : null
  }, [map, litConcepts, threadId])
  const answered = useMemo(
    () => (used ? new Set([...used, ...(heldId ? [heldId] : [])]) : null),
    [used, heldId],
  )
  const focusLit = useMemo(
    () =>
      focusOf({
        find: found,
        held: answered ? null : held,
        hover,
        hoverId: litHoverId,
        highlights: answered ?? new Set(),
      }),
    [found, held, hover, litHoverId, answered],
  )
  const focusAnchorId = useMemo(
    () =>
      focusAnchor({
        find: found,
        held: answered ? null : held,
        heldId: answered ? null : heldId,
        hover,
        hoverId: litHoverId,
      }),
    [found, held, heldId, hover, litHoverId, answered],
  )
  const lit = pointed ?? focusLit
  const anchorId = pointed ? (heldId ?? pointedId) : focusAnchorId
  // "select" (or Enter) adds every match to the selection and clears the
  // find, so the selection's blue rings and its bar show what was picked.
  const selectFound = useCallback(() => {
    if (!found || found.size === 0) return
    setSelected((previous) => new Set([...previous, ...found]))
    setFindQuery('')
  }, [found])

  // The map as of the latest render, for callbacks that outlive one.
  const mapRef = useRef(map)
  mapRef.current = map

  // Break an item down. One already broken down brings back what its
  // breakdown gave and was since deleted, with no call (v8.23.0); `again`
  // asks the tutor for a fresh breakdown instead, past the server's cache.
  // Lessons the reader asked for (Next lesson, a rewrite, v9.83.0's bar),
  // waiting their turn: an effect below writes the open one at once and the
  // rest a few at a time.
  const [asked, setAsked] = useState<readonly string[]>([])
  const askFor = useCallback(
    (nodeIds: readonly string[]) =>
      setAsked((previous) => [
        ...previous,
        ...nodeIds.filter((nodeId) => !previous.includes(nodeId)),
      ]),
    [],
  )

  const expand = useCallback(
    (nodeId: string, again = false) => {
      const current = mapRef.current
      const node = current?.nodes[nodeId]
      // A synthesis is never broken down: it is made of concepts already here.
      if (!current || !node || node.kind === 'synthesis') return
      if (node.expanded && !again) {
        if (missingChildren(current, nodeId).length)
          dispatch(knowledgeRestored({ threadId, nodeId }))
        return
      }
      setExpanding((previous) => (previous.has(nodeId) ? previous : new Set(previous).add(nodeId)))
      setFailed(({ [nodeId]: _dropped, ...rest }) => rest)
      // The paper breaks down the way the course goes, or its first way.
      const by = nodeId === current.rootId ? (breakdownBy(current) ?? firstBy) : undefined
      const controller = new AbortController()
      inFlight.current.set(nodeId, controller)
      const first = !node.expanded
      // Held busy for the card home's spinner, which outlives this surface.
      trackBusy(
        `knowledge:${threadId}:expand:${nodeId}`,
        expandKnowledge(
          {
            item: {
              ...stepOf(node),
              ...breakdownGrounding(current, node),
            },
            path: tutorPath(current, nodeId),
            existing: courseNames(current),
            provider,
            ...(again && { fresh: true }),
            ...(by && { by }),
          },
          controller.signal,
        ),
      )
        .then((found) => {
          // A redo clears the item's own lesson with its branch: the one on
          // screen is written again, as the reader had it (v10.38.0; by
          // opening alone before).
          const open = mapRef.current?.openId === nodeId && !!mapRef.current.nodes[nodeId]?.lesson
          dispatch(
            found.sections?.length
              ? knowledgeContents({ threadId, nodeId, parts: found.sections, again })
              : knowledgeExpanded({
                  threadId,
                  nodeId,
                  children: found.children,
                  again,
                  ...(by === 'contents' && { noContents: true }),
                }),
          )
          if (again && open) askFor([nodeId])
        })
        .catch((error: unknown) => {
          // Stopped from the card: a redo leaves the course as it was; a
          // first breakdown waits to be asked again, rather than starting
          // over on its own.
          if (controller.signal.aborted && !first) return
          setFailed((previous) => ({
            ...previous,
            [nodeId]: controller.signal.aborted
              ? 'Stopped before it was broken down.'
              : error instanceof Error
                ? error.message
                : 'Could not break this down',
          }))
        })
        .finally(() => {
          if (inFlight.current.get(nodeId) === controller) inFlight.current.delete(nodeId)
          setExpanding((previous) => {
            const next = new Set(previous)
            next.delete(nodeId)
            return next
          })
        })
    },
    [askFor, dispatch, firstBy, provider, threadId],
  )

  // The controls' Concepts | Contents (2026-12-28, Patrick): the paper's
  // breakdown the other way. The course keeps the way it leaves whole, so
  // going back is no call; the first time, the paper is broken down that
  // way (contents read for free, concepts from the server's cache when the
  // course began with them).
  const switchBy = useCallback(
    (by: BreakdownBy) => {
      const current = mapRef.current
      if (!current || breakdownBy(current) === by) return
      setSwitchFailed(null)
      if (current.other && breakdownBy(current.other) === by) {
        dispatch(knowledgeSwitched({ threadId, by }))
        return
      }
      const root = current.nodes[current.rootId]
      const alone = paperAlone(current)
      const controller = new AbortController()
      inFlight.current.set(SWITCH, controller)
      setSwitching(by)
      trackBusy(
        `knowledge:${threadId}:switch`,
        expandKnowledge(
          {
            item: { ...stepOf(root), ...breakdownGrounding(current, root) },
            path: [],
            existing: courseNames(alone),
            provider,
            by,
          },
          controller.signal,
        ),
      )
        .then((found) => {
          if (by === 'contents' && !found.sections?.length)
            setSwitchFailed('This document has no contents to read, so it stays by concepts.')
          dispatch(knowledgeSwitched({ threadId, by, found }))
        })
        .catch((error: unknown) => {
          // Stopped from the card: the course stays as it was.
          if (!controller.signal.aborted)
            setSwitchFailed(error instanceof Error ? error.message : 'Could not switch')
        })
        .finally(() => {
          if (inFlight.current.get(SWITCH) === controller) inFlight.current.delete(SWITCH)
          setSwitching(null)
        })
    },
    [dispatch, provider, threadId],
  )

  // A lesson's Explain (v8.25.0) or Simplify (v9.58.0): the course's
  // assistant opens and answers about the passage. Nothing is added to the
  // graph.
  const ask = useCallback(
    (nodeId: string, action: LessonAsk, passage: string) => {
      const node = mapRef.current?.nodes[nodeId]
      if (!node) return
      onAssistant?.()
      void dispatch(
        askCourse({ threadId, question: lessonMessage(action, passage, node.title), provider }),
      )
    },
    [dispatch, onAssistant, provider, threadId],
  )
  // "grounded in <the paper>" under a lesson read from it (v10.27.0): the
  // course's own paper, so this thread's Reader, at the top of the paper
  // (Patrick: not where it was last left), with Back to Knowledge Graph.
  // A section's lesson (2026-12-27) opens it at that section: the render's
  // section in the text, or its first page in the PDF.
  const openThreadTool = useToolNav()
  const openPaper = useCallback(() => {
    const current = mapRef.current
    const section = current?.openId ? current.nodes[current.openId]?.section : undefined
    const place = section && readerPlaceOf(section)
    if (place) dispatch(threadReaderViewSet({ id: threadId, view: place.view }))
    dispatch(threadReaderPlaceSet({ id: threadId, place: place ?? null }))
    dispatch(threadReturnSet({ id: threadId, returnTo: { tool: 'knowledge', from: 'reader' } }))
    // The thread's own move: a library source's isn't the active thread,
    // so the workspace's `openTool` opened the exploration's Reader instead.
    openThreadTool('reader')
  }, [dispatch, openThreadTool, threadId])
  // ✦ on a lesson's figure (v10.11.0): the course's assistant opens and
  // Nova has the visualizer rebuild the figure, its picture sent along.
  const makeInteractive = useCallback(
    (figure: AnswerFigure) => {
      onAssistant?.()
      void dispatch(
        askCourse({
          threadId,
          question: interactiveMessage(figure),
          provider,
          figure: chosenFigure(figure),
        }),
      )
    },
    [dispatch, onAssistant, provider, threadId],
  )
  // A lesson's Chat (v8.26.0): the assistant opens with the passage attached
  // to its bar, and the reader asks what they like about it.
  const chat = useCallback(
    (nodeId: string, passage: string) => {
      const node = mapRef.current?.nodes[nodeId]
      if (node) onAssistant?.({ text: passage, lesson: node.title })
    },
    [onAssistant],
  )

  // A lesson's Expand (v8.25.0): the tutor names the idea the passage is
  // about, and it hangs under the lesson's item like a breakdown's concept
  // (a concept already on the course gets an edge, not a second node).
  const [phrase, setPhrase] = useState<PhraseNote | null>(null)
  useEffect(() => setPhrase(null), [threadId])
  const expandPassage = useCallback(
    (nodeId: string, passage: string) => {
      const current = mapRef.current
      const node = current?.nodes[nodeId]
      if (!current || !node || node.kind === 'synthesis') return
      setPhrase({ nodeId, state: 'working', text: passage.slice(0, 60) })
      expandPhrase({
        phrase: passage,
        item: stepOf(node),
        path: tutorPath(current, nodeId),
        existing: courseNames(current),
        paper_id: current.nodes[current.rootId]?.paper?.id,
      })
        .then((child) => {
          if (!child) {
            setPhrase({ nodeId, state: 'self', text: passage.slice(0, 60) })
            return
          }
          // The tutor judged it not worth a concept (v10.4.0): nothing
          // grows, and the card on the graph says why.
          if ('declined' in child) {
            setPhrase({
              nodeId,
              state: 'declined',
              text: passage.slice(0, 60),
              reason: child.declined,
            })
            return
          }
          const before = mapRef.current
          if (!before) return
          const childId = nameKey(child.name)
          const after = withPrerequisite(before, nodeId, child)
          const edged = after.edges.some((edge) => edge.from === nodeId && edge.to === childId)
          // Unchanged with the edge there: it already was. Unchanged without
          // it: the concept already needs this item, and the course keeps its order.
          const state = after !== before ? 'added' : edged ? 'linked' : 'loop'
          if (state === 'added') dispatch(knowledgePrerequisiteAdded({ threadId, nodeId, child }))
          setPhrase({ nodeId, state, text: child.name, childId })
        })
        .catch((error: unknown) =>
          setPhrase({
            nodeId,
            state: 'error',
            text: error instanceof Error ? error.message : 'Could not expand this',
          }),
        )
    },
    [dispatch, threadId],
  )
  // The item an Expand is working on wears the breakdown's dashed ring
  // (v8.26.0, Patrick): it is a breakdown of one, after all. So does one
  // whose lesson is being written (v8.42.0, Patrick), or its "How it fits
  // in" rewritten: a stream carries on with the panel closed, and the ring
  // shows it. Read from `writing` rather than the drafts, so a lesson still
  // streaming from before the tool was left keeps its ring; it is
  // recomputed every render, and a stream's start, end and failure each
  // cause one.
  const ringed = useMemo(() => {
    const busy = new Set(expanding)
    if (phrase?.state === 'working') busy.add(phrase.nodeId)
    for (const nodeId of Object.keys(map?.nodes ?? {}))
      if (writing(nodeId) || refitting.has(nodeId)) busy.add(nodeId)
    // And one whose interactive visual Nova is drawing (v10.1.0).
    for (const key of drawing) busy.add(key.slice(visualPrefix.length))
    return busy.size === expanding.size ? expanding : busy
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `writing` reads a module-level set; drafts change with it
  }, [expanding, phrase, map?.nodes, writing, refitting, drafts, drawing, visualPrefix])

  // Hide items (v8.23.0; "Delete" until v8.26.0): never the paper, and with
  // them what only they needed and the syntheses they leave short. A note
  // says how many went, and how to bring them back.
  const [deletedNote, setDeletedNote] = useState<string | null>(null)
  useEffect(() => {
    if (!deletedNote) return undefined
    const timer = window.setTimeout(() => setDeletedNote(null), DELETED_NOTE_MS)
    return () => window.clearTimeout(timer)
  }, [deletedNote])
  // What the selection's last Hide took (v9.78.0): the picked ids, how many
  // more went with them, and the batch Unhide puts back.
  const [hidden, setHidden] = useState<{
    ids: string[]
    extra: number
    batch: HiddenBatch
  } | null>(null)
  const hideItems = useCallback(
    (nodeIds: string[], fromSelection = false) => {
      const current = mapRef.current
      if (!current) return
      const doomed = nodeIds.filter((nodeId) => current.nodes[nodeId] && nodeId !== current.rootId)
      if (!doomed.length) return
      const after = withoutItems(current, doomed)
      const extra =
        Object.keys(current.nodes).length - Object.keys(after.nodes).length - doomed.length
      dispatch(knowledgeDeleted({ threadId, nodeIds: doomed }))
      // A selection's Hide keeps the bar, and the selection, with Unhide
      // (v9.78.0, Patrick) until Esc, ✕, Unhide or a double-click brings
      // them back. The panel's Hide, with nothing selected, keeps its note.
      if (fromSelection) {
        // What stays picked is what went: the paper, never hidden, drops out.
        setSelected(new Set(doomed))
        setHidden({ ids: doomed, extra, batch: hiddenBetween(current, after) })
        return
      }
      setSelected(new Set())
      setDeletedNote(deletedMessage(doomed.length, extra))
    },
    [dispatch, threadId],
  )
  // Undo the selection's last Hide (v9.78.0).
  // Unhide (v9.78.0): what the Hide took comes back, with whatever was done
  // to it while hidden, and the bar stays with them still picked.
  const unhide = useCallback(() => {
    if (!hidden) return
    dispatch(knowledgeUnhidden({ threadId, batch: hidden.batch }))
    setHidden(null)
  }, [dispatch, threadId, hidden])
  // The bar's other actions work on a hidden selection too, behind the
  // scenes (Patrick): what the Hide took comes back, takes the change, and is
  // hidden again, so Unhide brings it all back. Through a ref, since a
  // synthesis lands after the tutor names it.
  const hiddenRef = useRef(hidden)
  hiddenRef.current = hidden
  const changeHidden = useCallback(
    (change: HiddenChange) => {
      const current = mapRef.current
      const now = hiddenRef.current
      if (!current || !now) return
      const { batch } = withHiddenChange(current, now.batch, now.ids, change)
      dispatch(knowledgeHiddenChanged({ threadId, batch: now.batch, nodeIds: now.ids, change }))
      setHidden({ ...now, batch, extra: Object.keys(batch.nodes).length - now.ids.length })
    },
    [dispatch, threadId],
  )
  // A hidden selection ends only with Esc (or ✕) or a click on another node
  // (Patrick), a double-click on what needed them included: picking another
  // replaces it, and they coming back any way but Unhide clears it. Before
  // paint, so the restored nodes never flash in the ordinary bar.
  useLayoutEffect(() => {
    if (!hidden) return
    const ids = new Set(hidden.ids)
    const fresh = [...selected].filter((nodeId) => !ids.has(nodeId))
    if (!selected.size) setHidden(null)
    else if (fresh.length) {
      setHidden(null)
      setSelected(new Set(fresh))
    } else if (hidden.ids.some((nodeId) => map?.nodes[nodeId])) {
      setHidden(null)
      setSelected(new Set())
    }
  }, [hidden, selected, map])
  // Delete one for good (v8.26.0): hidden, and forgotten, so no unhide
  // brings it back. The panel's ⋮ only, behind a confirmation.
  const forgetItem = useCallback(
    (nodeId: string) => {
      const current = mapRef.current
      if (!current?.nodes[nodeId] || nodeId === current.rootId) return
      const after = withoutItems(current, [nodeId])
      const extra = Object.keys(current.nodes).length - Object.keys(after.nodes).length - 1
      dispatch(knowledgeForgotten({ threadId, nodeId }))
      setSelected(new Set())
      setDeletedNote(deletedMessage(1, extra, true))
    },
    [dispatch, threadId],
  )

  // Delete (or Backspace) deletes the selection, as the selection bar's
  // Delete does; never while typing (the find box), and never the paper.
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      const target = event.target
      if (
        target instanceof Element &&
        target.closest('input, textarea, select, [contenteditable="true"]')
      )
        return
      if (!selectedRef.current.size) return
      event.preventDefault()
      hideItems([...selectedRef.current], true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hideItems])

  // The paper breaks down on its own the first time: a graph of one node
  // would be a course with nothing in it.
  const rootId = map?.rootId
  const rootExpanded = !!map && !!map.nodes[map.rootId]?.expanded
  useEffect(() => {
    if (rootId && !rootExpanded && !expanding.has(rootId) && !failed[rootId]) expand(rootId)
  }, [rootId, rootExpanded, expanding, failed, expand])

  const openId = map?.openId ?? null
  const openHasLesson = !!(map && openId && map.nodes[openId]?.lesson)
  // The tour's panel stops (`'lesson'`) need a panel open. With none open,
  // the tour opens one: an item whose lesson is written, else the first
  // concept in the course (else the paper) WITHOUT writing its lesson, since
  // a tour must never bill (Patrick's rule: only the reader's own gesture
  // calls Claude). It closes what it opened when the walk moves on.
  const tourOpened = useRef<string | null>(null)
  const tourHolds = tourStage === 'lesson'
  useEffect(() => {
    if (!map) return
    if (tourHolds) {
      if (openId) return
      const order = courseOrder(map)
      const pick =
        order.find((id) => map.nodes[id]?.lesson) ??
        order.find((id) => id !== map.rootId) ??
        map.rootId
      tourOpened.current = pick
      dispatch(knowledgeOpened({ threadId, nodeId: pick }))
    } else if (tourOpened.current) {
      if (openId === tourOpened.current) dispatch(knowledgeOpened({ threadId, nodeId: null }))
      tourOpened.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on the stage, and an open it waits on
  }, [tourHolds, openId, !!map])
  // The course's levels, foundational to advanced (2026-12-30).
  useRanking(threadId, map, expanding.size > 0 || switching !== null || !!tourStage)
  // Write lessons as items arrive (v9.50.0, Settings → Graphs → Knowledge
  // Graph): with the switch on, every item's lesson starts without a click,
  // a few at a time (the reader's count, 2 by default) in teaching order
  // (`autoTutor.ts`), and the next start as each lands. Not while the tour holds the stage, nor without a model.
  // `tried` keeps a failed lesson from being asked for again on its own; it
  // starts over when the switch is turned on again or the course changes.
  const autoTutor = useAutoTutor()
  const autoAtOnce = useAutoTutorAtOnce()
  const tutorReady = useFeatureReady('knowledge')
  const autoTried = useRef<{ threadId: string; ids: Set<string> }>({ threadId, ids: new Set() })
  if (autoTried.current.threadId !== threadId) autoTried.current = { threadId, ids: new Set() }
  useEffect(() => {
    if (!autoTutor) autoTried.current.ids = new Set()
  }, [autoTutor])
  // Opening an item writes its lesson only with that switch on (v10.38.0,
  // Patrick; always before), past the count, since the reader is waiting.
  // Off, the panel offers the lesson and the reader asks for it, or Next
  // lesson does.
  useEffect(() => {
    if (!map || !openId || !autoTutor || !tutorReady || openId === tourOpened.current) return
    if (map.nodes[openId]?.lesson) return
    autoTried.current.ids.add(openId)
    write(map, openId)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on open, not on every map edit
  }, [openId, openHasLesson, autoTutor, tutorReady, write])
  useEffect(() => {
    if (!map || !autoTutor || !tutorReady || tourHolds) return
    for (const nodeId of nextToWrite(map, writing, autoTried.current.ids, autoAtOnce)) {
      autoTried.current.ids.add(nodeId)
      write(map, nodeId)
    }
    // `drafts` changes as a lesson starts, streams and lands: the room under
    // the cap is looked at again each time.
  }, [map, autoTutor, autoAtOnce, tutorReady, tourHolds, writing, write, drafts])
  // Rewrite, the panel's and the selection's (v9.83.0), clears the lessons
  // and asks for them again past the cache (an unwritten one, which there is
  // nothing to clear of, for the first time). The open one starts at once;
  // the rest a few at a time, the reader's Lessons at once
  // (2 by default), so a dozen picked lessons aren't a dozen runs at once.
  // The queue is this view's own: leave the tool and what hasn't started yet
  // stays cleared, offered when it's opened (or written by the switch, if it
  // is on).
  useEffect(() => setAsked([]), [threadId])
  const rewriteLessons = useCallback(
    (nodeIds: readonly string[]) => {
      if (!nodeIds.length) return
      dispatch(knowledgeLessonCleared({ threadId, nodeIds }))
      askFor(nodeIds)
    },
    [askFor, dispatch, threadId],
  )
  useEffect(() => {
    if (!map || !asked.length || tourHolds) return
    // Gone from the course, written already or being written: out of the queue.
    const waiting = asked.filter(
      (nodeId) => map.nodes[nodeId] && !map.nodes[nodeId].lesson && !writing(nodeId),
    )
    const busy = Object.keys(map.nodes).filter((nodeId) => writing(nodeId)).length
    // The open one first, whatever else is being written: the reader is on it.
    const rest = waiting.filter((nodeId) => nodeId !== openId)
    const now = waiting.length - rest.length
    const starting = [
      ...waiting.filter((nodeId) => nodeId === openId),
      ...rest.slice(0, Math.max(autoAtOnce - busy - now, 0)),
    ]
    for (const nodeId of starting) {
      autoTried.current.ids.add(nodeId)
      write(map, nodeId)
    }
    const left = waiting.filter((nodeId) => !starting.includes(nodeId))
    if (left.length !== asked.length) setAsked(left)
  }, [map, asked, openId, autoAtOnce, tourHolds, writing, write, drafts])
  // Stopping lessons (v9.78.0) counts them as tried, so the switch above
  // doesn't start them again on its own: the reader asks for them again.
  // It takes them out of the rewrite queue too, before they've started.
  const stopLessons = useCallback(
    (nodeIds: readonly string[]) => {
      for (const nodeId of nodeIds) autoTried.current.ids.add(nodeId)
      setAsked((previous) => previous.filter((nodeId) => !nodeIds.includes(nodeId)))
      stop(nodeIds)
    },
    [stop],
  )
  // An open lesson whose "How it fits in" section was written for other
  // items than need it now gets that section rewritten (v8.23.0), on open or
  // when a breakdown or deletion changes what needs it.
  const fitKey = map && openId ? fitNeeds(map, openId).join('|') : ''
  useEffect(() => {
    if (map && openId) refit(map, openId)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on open or a change in what needs it
  }, [openId, fitKey, refit])

  const open = useCallback(
    (nodeId: string) => dispatch(knowledgeOpened({ threadId, nodeId })),
    [dispatch, threadId],
  )
  // Opening an item, by a click on its node or a panel link,
  // centres it in view (a click only opened the lesson until v8.17.0).
  const openAndFocus = useCallback(
    (nodeId: string) => {
      open(nodeId)
      setFocus((previous) => ({ id: nodeId, seq: (previous?.seq ?? 0) + 1 }))
    },
    [open],
  )
  // Next lesson opens the next item and has its lesson written, if it isn't
  // (v10.38.0): moving on through the course is asking for it.
  const nextItem = useCallback(
    (nodeId: string) => {
      openAndFocus(nodeId)
      askFor([nodeId])
    },
    [askFor, openAndFocus],
  )
  const close = useCallback(
    () => dispatch(knowledgeOpened({ threadId, nodeId: null })),
    [dispatch, threadId],
  )

  // A "Read the lesson on …" step in Nova's answer opens that lesson here
  // (v9.71.0, `openLesson`), as a click on its node would.
  useEffect(() => {
    const onAsked = (event: Event) => {
      const { threadId: asked, nodeId } = (event as CustomEvent<LessonAsked>).detail
      if (asked === threadId && mapRef.current?.nodes[nodeId]) openAndFocus(nodeId)
    }
    window.addEventListener(OPEN_LESSON_EVENT, onAsked)
    return () => window.removeEventListener(OPEN_LESSON_EVENT, onAsked)
  }, [threadId, openAndFocus])

  // Esc in two steps, as on the citation graph (v8.23.0): the first press
  // drops a selection, a find or what a Nova answer lit (v9.71.0), and once
  // none is left, the next closes the panel. Until then Esc only dropped the
  // selection, from a window listener that also fired on Esc typed in the
  // find box; `useEscapeClear` skips form controls, so the box's own Esc
  // just clears the box.
  const anythingLit = selected.size > 0 || findQuery !== '' || !!answered
  useEscapeClear(
    useCallback(() => {
      if (anythingLit) {
        clearSelection()
        setFindQuery('')
        dispatch(conceptsCleared())
      } else close()
    }, [anythingLit, clearSelection, close, dispatch]),
  )

  // Shown by its contents with the switch on, a course has every section
  // written (v10.38.0): a warning says so, closed until the next switch to
  // Contents, and gone once they all are.
  const byContents = !!map && breakdownBy(map) === 'contents'
  // By Contents a line means "contains", so no row says how foundational an
  // item is (v10.40.2): always the Tree, whatever order is remembered.
  const drawnOrder: PyramidOrder = byContents ? 'tree' : order
  const ranked = view === 'pyramid' && drawnOrder === 'foundations'
  const engineKey = view === 'pyramid' ? `pyramid-${drawnOrder}` : view
  // A fresh engine has nothing pinned.
  useEffect(() => setPinned(NONE_PINNED), [engineKey])
  const [warningClosed, setWarningClosed] = useState(false)
  useEffect(() => setWarningClosed(false), [byContents, autoTutor, threadId])
  const unwritten = map && byContents && autoTutor && tutorReady ? sectionsToWrite(map) : 0
  const warnsContents = unwritten > 0 && !warningClosed

  // The panel slides out rather than vanishing, showing the last item it held.
  const panel = usePresence(!!openId)
  const lastOpen = useRef(openId)
  if (openId) lastOpen.current = openId
  const shownId = openId ?? lastOpen.current
  // A row unmounts without a mouseleave when its item opens.
  useEffect(() => setPointedId(null), [shownId])
  // The shown item's visual job, if one has begun (v10.1.0).
  const shownVisual = useVisual(visualPrefix + (shownId ?? ''))

  // Same outer structure as below, **the provider included**, so the canvas
  // element (and its size observer) survives the course arriving. Without the
  // provider here (v10.30.0 to v10.36.0) React built the canvas afresh, the
  // observer kept watching the old one, and it reported the 0×0 of an element
  // off the page: every new course came up blank until it was reopened.
  if (!map)
    return (
      <FigureReturnContext.Provider value={figureReturn}>
        <div className="knowledge">
          <div className="knowledge-canvas" ref={wrapRef}>
            {children}
          </div>
        </div>
      </FigureReturnContext.Provider>
    )
  const graphProps = {
    map,
    width: size.width,
    height: size.height,
    expanding: ringed,
    focus,
    fitSignal,
    selected,
    lit,
    anchorId,
    answered: used,
    onHover: setHoverId,
    onOpen: (nodeId: string) => {
      // A click on a node ends a hidden selection (v9.78.0).
      if (hiddenRef.current) clearSelection()
      openAndFocus(nodeId)
    },
    onExpand: (nodeId: string, again?: boolean) => {
      if (hiddenRef.current) clearSelection()
      expand(nodeId, again)
    },
    onSelect: toggleSelected,
    onClose: close,
    engineRef,
    onPinned: setPinned,
  }
  // The selection's first action marks them all known, or, when every one is
  // already known, takes them all back. Syntheses check off too.
  // A hidden selection is read as if it were back (v9.78.0), so the bar
  // offers it everything it would offer on the course.
  const course = hidden ? withUnhidden(map, hidden.batch) : map
  const picked = [...selected].filter((nodeId) => course.nodes[nodeId])
  const pickedPinned = picked.filter((nodeId) => pinned.has(nodeId))
  const allKnown = picked.length > 0 && picked.every((nodeId) => course.known.includes(nodeId))
  // Its second synthesizes two or more concepts or syntheses (v8.23.0): the tutor names
  // what they become toward the deepest item needing them all, and the new
  // synthesis opens. Synthesizing the same concepts again opens the one already made.
  const synthesisMembers = picked.filter((nodeId) => synthesizable(course, nodeId))
  // Its third deletes them, all but the paper (v8.23.0).
  const deletable = picked.filter((nodeId) => nodeId !== course.rootId)
  // The picked lessons being written, which the bar can stop at once
  // (v9.78.0), and those queued to be written again (v9.83.0).
  const pickedWriting = picked.filter((nodeId) => writing(nodeId) || asked.includes(nodeId))
  // The picked lessons the bar's Rewrite writes (v9.83.0): again if
  // written, for the first time if not (Patrick), but none already being
  // written or waiting to be. Not on a hidden selection: nothing there would
  // show them.
  const pickedRewritable = hidden ? [] : picked.filter((nodeId) => !pickedWriting.includes(nodeId))
  // A pick already inside another pick makes the group redundant.
  const redundant = redundancy(course, synthesisMembers)
  const synthesize = () => {
    // Hidden, the synthesis is made behind the scenes and hidden with them;
    // there is nothing to open.
    const whileHidden = !!hidden
    const existing = findSynthesis(course, synthesisMembers)
    if (existing) {
      if (whileHidden) return
      clearSelection()
      openAndFocus(existing)
      return
    }
    const toward = synthesisTarget(course, synthesisMembers)
    setSynthesizing(true)
    setSynthesisError(null)
    synthesizeKnowledge({
      members: synthesisMembers.map((nodeId) => stepOf(course.nodes[nodeId])),
      toward: stepOf(course.nodes[toward]),
      path: tutorPath(course, toward),
      paper_id: course.nodes[course.rootId]?.paper?.id,
    })
      .then((named) => {
        const synthesis = { ...named, members: synthesisMembers, toward }
        if (whileHidden && hiddenRef.current) {
          changeHidden({ kind: 'synthesis', ...synthesis })
          return
        }
        dispatch(knowledgeSynthesized({ threadId, ...synthesis }))
        clearSelection()
        openAndFocus(SYNTHESIS_PREFIX + nameKey(named.name))
      })
      .catch((error: unknown) =>
        setSynthesisError(error instanceof Error ? error.message : 'Could not synthesize these'),
      )
      .finally(() => setSynthesizing(false))
  }

  /**
   * What an item's visual is of: its title and its lesson as it is now
   * (without image markers), and where each kept version goes.
   *
   * @param nodeId The item.
   * @returns The job's spec.
   */
  function visualSpec(nodeId: string) {
    const node = map!.nodes[nodeId]
    return {
      concept: node.title,
      lesson: withoutImageMarks(lessonText(node) ?? '') || undefined,
      onKept: (source: string) => dispatch(knowledgeVisualKept({ threadId, nodeId, source })),
      onChat: (chat: VisualChat) => dispatch(knowledgeVisualChat({ threadId, nodeId, chat })),
    }
  }

  /**
   * An item's visual, as a view of its job.
   *
   * @param nodeId The item.
   * @param inLesson In the lesson, offering ⤢; otherwise full screen, offering ✕.
   * @returns The view.
   */
  function visualOf(nodeId: string, inLesson = true) {
    const spec = visualSpec(nodeId)
    return (
      <TutorWidget
        key={visualPrefix + nodeId}
        visualKey={visualPrefix + nodeId}
        concept={spec.concept}
        lesson={spec.lesson}
        initial={map!.nodes[nodeId].visual}
        chat={map!.nodes[nodeId].visualChat}
        onKept={spec.onKept}
        onChat={spec.onChat}
        onFullScreen={inLesson ? () => setFullScreen(nodeId) : undefined}
        onClose={inLesson ? undefined : closeFullScreen}
      />
    )
  }

  // The card over the canvas while the paper breaks down: its first
  // breakdown, a redo, or a switch (2026-12-28). A graph already drawn is
  // dimmed under it, as the Citation Graph's is under a re-seed.
  const root = map.nodes[map.rootId]
  const rootBusy = expanding.has(map.rootId)
  const breaking = switching
    ? breakdownLabel(root.title, 'switch', switching)
    : rootBusy
      ? breakdownLabel(root.title, root.expanded ? 'again' : 'first', breakdownBy(map) ?? firstBy)
      : null
  const dimmed = !!switching || (rootBusy && !!root.expanded)
  // The card's ✕: stop what it is waiting on.
  const stopBreaking = () => inFlight.current.get(switching ? SWITCH : map.rootId)?.abort()

  return (
    <FigureReturnContext.Provider value={figureReturn}>
      <div className="knowledge" data-tour="knowledge">
        <div className="knowledge-canvas" ref={wrapRef}>
          {dimmed && <div className="canvas-scrim" />}
          {breaking && (
            <div className="overlay overlay-card knowledge-breaking" role="status">
              <div className="overlay-loading">
                <span className="spin" />
                <span className="knowledge-breaking-label">{breaking}</span>
              </div>
              <button
                type="button"
                className="overlay-close"
                onClick={stopBreaking}
                aria-label="Stop"
                title="Stop: leave the course as it was"
              >
                ✕
              </button>
            </div>
          )}
          {/* Keyed, so the pyramid gets an engine of its own rather than the
            force view's, with its forces swapped under it; and each of its
            orders one too (v9.94.0), so a switch fits the new shape. */}
          <KnowledgeGraph
            key={engineKey}
            {...graphProps}
            pyramid={view === 'pyramid'}
            pyramidOrder={drawnOrder}
            pictures={pictures}
          />

          <KnowledgeControls
            stagedOpen={tourStage === 'controls'}
            by={switching ?? breakdownBy(map) ?? firstBy}
            onBy={map.hasContents === false ? undefined : switchBy}
            switching={!!switching || expanding.has(map.rootId) || !map.nodes[map.rootId]?.expanded}
            switchFailed={switchFailed}
            view={view}
            onView={(next) => {
              setView(next)
              // The new view's canvas mounts afresh: a hover from the old one
              // would otherwise stay lit until the pointer moved.
              setHoverId(null)
              writePreference(MODE_KEY, next === 'pyramid' ? 'pyramid' : '0')
            }}
            order={order}
            onOrder={
              byContents
                ? undefined
                : (next) => {
                    setOrder(next)
                    writePreference(ORDER_KEY, next)
                  }
            }
            pictures={pictures}
            onPictures={(mode) => {
              setPictures(mode)
              writePreference(PICTURES_KEY, mode)
            }}
            onFit={() => setFitSignal((count) => count + 1)}
            pinnedCount={pinned.size}
            onRelease={() => engineRef.current?.release()}
            selectedCount={picked.length}
            onClear={clearSelection}
          />
          {/* The alt-drag box: the arm overlay captures the drag (so the
            engine never pans) and the outline paints the box. Shared CSS with
            the citation graph's marquee. */}
          <div
            className={`marquee-arm${box.armed ? ' armed' : ''}`}
            onMouseDown={box.onArmMouseDown}
          />
          {box.rect && (
            <div
              className="marquee-rect"
              style={{
                left: box.rect.left,
                top: box.rect.top,
                width: box.rect.width,
                height: box.rect.height,
              }}
            />
          )}
          {/* The Foundations order's depth arrow (v9.94.0): its rows say how
            foundational an item is, so a fixed arrow down the left edge,
            from the controls to the legend, says which way is which. */}
          {ranked && (
            <div className="knowledge-depth" aria-hidden="true">
              <span className="knowledge-depth-label top" title={DEPTH_TITLE}>
                Advanced
              </span>
              <span className="knowledge-depth-label bottom" title={DEPTH_TITLE}>
                Foundational
              </span>
            </div>
          )}
          <div className="knowledge-footer">
            {/* The selection bar floats just above this row (v9.78.0). */}
            {picked.length > 0 && (
              <SelectionBar
                count={picked.length}
                allKnown={allKnown}
                knownCount={
                  allKnown
                    ? picked.length
                    : picked.filter((nodeId) => !course.known.includes(nodeId)).length
                }
                hidden={hidden ? { extra: hidden.extra, onUnhide: unhide } : undefined}
                onKnown={() => {
                  if (hidden) {
                    changeHidden({ kind: 'known', known: !allKnown })
                    return
                  }
                  // The bar stays (v9.78.0, Patrick), its first action now
                  // "Not known", to take them back or go on with them.
                  dispatch(knowledgeKnownSet({ threadId, nodeIds: picked, known: !allKnown }))
                }}
                canSynthesize={synthesisMembers.length >= 2}
                synthesisCount={synthesisMembers.length}
                synthesizing={synthesizing}
                redundantNote={
                  redundant
                    ? `“${course.nodes[redundant.outer].title}” already ${redundant.how === 'includes' ? 'includes' : 'builds on'} “${course.nodes[redundant.inner].title}”: take one of them out of the selection`
                    : null
                }
                onSynthesize={synthesize}
                synthesisError={synthesisError}
                writingCount={pickedWriting.length}
                onStop={() => stopLessons(pickedWriting)}
                rewriteCount={pickedRewritable.length}
                onRewrite={() => rewriteLessons(pickedRewritable)}
                unpinCount={pickedPinned.length}
                onUnpin={() => engineRef.current?.unpin(pickedPinned)}
                hideCount={deletable.length}
                onHide={() => hideItems(picked, true)}
                onClear={clearSelection}
                width={size.width}
              />
            )}
            {picked.length === 0 && !hidden && deletedNote && (
              <div className="knowledge-selection knowledge-deleted" role="status">
                <span>{deletedNote}</span>
              </div>
            )}
            <KnowledgeLegend
              hasSyntheses={Object.values(map.nodes).some((node) => node.kind === 'synthesis')}
              hasSections={Object.values(map.nodes).some((node) => node.kind === 'section')}
              pyramid={view === 'pyramid'}
              unsettled={ranked && Object.keys(map.nodes).some((id) => unsettled(map, id))}
            />
            <GraphHelp
              label="Knowledge graph help"
              tour="knowledge-help"
              tips={[
                'Click a node for its lesson · double-click to break it down',
                'Drag a node to pin it · drag one you selected to move the whole selection',
                '⇧ Shift-click or ⌥ alt-drag to select several, then check them off, synthesize, rewrite or stop their lessons, unpin or hide them, or ask Nova about just them',
                'Drag to pan · scroll to zoom',
                'Esc clears the selection and highlights; again, it closes the lesson',
              ]}
            />
            <FindBar
              query={findQuery}
              onQuery={setFindQuery}
              count={found ? found.size : null}
              onSelectAll={selectFound}
              copy={FIND_COPY}
              tour="knowledge-find"
            />
          </div>
          {/* A whole contents about to be written (v10.38.0, Patrick): said
              where Frontier says its caveats, until closed. */}
          {warnsContents && (
            <div className="caveat-cards knowledge-caveats">
              <CaveatCard
                onClose={() => setWarningClosed(true)}
                closeTitle="Close: it’s back the next time you switch to Contents"
              >
                “Write lessons as items arrive” is on, so the entire contents will have its lessons
                written: {unwritten} {unwritten === 1 ? 'section' : 'sections'} to go, each a call
                to your model.{' '}
                <button type="button" className="link-btn" onClick={() => setAutoTutor(false)}>
                  Turn it off
                </button>
              </CaveatCard>
            </div>
          )}
          {/* Why Nova didn't grow the graph from a highlight (v10.4.0, Patrick):
            the lesson's footer has no room for a reason, so it's a card at
            the top of the graph, kept until dismissed or the next Expand. */}
          {phrase?.state === 'declined' && (
            <div className="knowledge-verdict" role="status">
              <div className="knowledge-verdict-text">
                <strong>Nova didn’t add “{phrase.text}” to the graph.</strong>
                <p>{phrase.reason}</p>
              </div>
              <button
                type="button"
                className="link-btn knowledge-verdict-close"
                aria-label="Dismiss"
                title="Dismiss"
                onClick={() => setPhrase(null)}
              >
                ✕
              </button>
            </div>
          )}
          {failed[map.rootId] && (
            <div className="overlay overlay-card knowledge-failed">
              {failed[map.rootId]}{' '}
              <button type="button" onClick={() => expand(map.rootId)}>
                Try again
              </button>
            </div>
          )}
          {children}
        </div>

        {panel.present && shownId && map.nodes[shownId] && (
          <KnowledgePanel
            map={map}
            nodeId={shownId}
            draft={drafts[shownId]}
            writing={writing(shownId)}
            refitting={refitting.has(shownId)}
            expanding={expanding.has(shownId)}
            expandError={failed[shownId]}
            closing={panel.closing}
            onAnimationEnd={panel.onAnimationEnd}
            onOpen={openAndFocus}
            onNext={nextItem}
            onExpand={expand}
            onToggleKnown={(nodeId) => dispatch(knowledgeKnownToggled({ threadId, nodeId }))}
            onRetry={() => write(map, shownId)}
            onQuick={() => quick(map, shownId)}
            onStop={() => stopLessons([shownId])}
            onRewrite={() => rewriteLessons([shownId])}
            onWriter={(writer) => {
              dispatch(knowledgeWriterChosen({ threadId, nodeId: shownId, writer }))
              askFor([shownId])
            }}
            pinned={pinned.has(shownId)}
            onTogglePin={() => engineRef.current?.togglePin(shownId)}
            onHide={(nodeId) => hideItems([nodeId])}
            onDelete={forgetItem}
            onHover={setPointedId}
            onEnlarge={setEnlarged}
            onAsk={(action, passage) => ask(shownId, action, passage)}
            onInteractive={makeInteractive}
            onOpenPaper={openPaper}
            onChat={(passage) => chat(shownId, passage)}
            onExpandPhrase={(passage) => expandPassage(shownId, passage)}
            phrase={phrase}
            visual={shownVisual || map.nodes[shownId].visual ? visualOf(shownId) : null}
            onShowVisual={(nodeId) =>
              openVisual(
                visualPrefix + nodeId,
                visualSpec(nodeId),
                map.nodes[nodeId].visual,
                map.nodes[nodeId].visualChat,
              )
            }
            onClose={close}
          />
        )}
        <Lightbox figure={enlarged} onClose={() => setEnlarged(null)} />
        {fullScreen && map.nodes[fullScreen] && (
          <VisualModal concept={map.nodes[fullScreen].title} onClose={closeFullScreen}>
            {visualOf(fullScreen, false)}
          </VisualModal>
        )}
      </div>
    </FigureReturnContext.Provider>
  )
}
