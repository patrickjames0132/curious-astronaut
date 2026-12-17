/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The highlight slice: which papers the teacher is currently talking about
 * (the active beat's nodes, or an answer's cited papers). The teacher writes
 * it; the canvas glows them. Stored as an array (serializable); the canvas
 * selects it as a memoized Set.
 *
 * Since v8.45.0 it also holds the Reader's lit passages: the paper's words a
 * Reader Assistant answer is about, which the assistant sets (an answer
 * finishing, an answer or a quote clicked) and the Reader shows. Clearing
 * the chat puts them out.
 *
 * Since v9.12.0 it also says when the panel has a lecture beat marked that
 * lights nothing: a step (Back / Next) onto the synthesis that closes most
 * lectures. Nothing glows then, yet something is marked, and the graph's Esc
 * has to know so that it puts the mark out instead of skipping to its next
 * job. Any `highlightSet` ends it.
 *
 * Since v9.71.0 it also holds the Knowledge Graph's lit concepts: the ones
 * a course answer drew on (the lessons Nova read, the concepts it named),
 * kept apart from `ids` as the Reader's passages are, so the two graphs
 * never dim each other's nodes.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createSelector, createSlice } from '@reduxjs/toolkit'
import type { PayloadAction } from '@reduxjs/toolkit'
import type { PdfPlace } from '../api'
import { explorationOpened, threadActivated } from './explorations'
import { chatCleared } from './transcript'
import { loadGraph, workspaceCleared } from './workspace'

/** The passages lit in a thread's Reader (v8.45.0). */
export interface LitPassages {
  threadId: string
  /** The answer they belong to (its index in the dock's chat), if any. */
  answer: number | null
  /** The beat of a guided read they are (v8.50.0), when they are one. */
  beat?: number | null
  /** The passage its question was asked about, when one was highlighted. */
  passage: string | null
  /** Where that passage sits in the PDF, when it was highlighted there
   *  (`ChatMsg.places`): the PDF view lights it there, not by its words. */
  places: PdfPlace[]
  /** The labels that passage covers (v8.48.0): "Figure 1", "(6)", which
   *  both views light it by, whichever it was asked in. */
  labels: string[]
  /** The paper's words the answer quotes. */
  quotes: string[]
  /** Counts the requests to scroll to them: the Reader scrolls when it
   *  changes (a click), not when passages merely light (an answer done). */
  scroll: number
}

/** The concepts lit on a thread's Knowledge Graph (v9.71.0). */
export interface LitConcepts {
  threadId: string
  /** The answer they belong to (its index in the dock's chat). */
  answer: number
  /** Course node ids. */
  ids: string[]
}

export interface HighlightState {
  ids: string[]
  /** A beat with no papers is the panel's marked one (v9.12.0): nothing
   *  glows, but there is something for Esc to clear. */
  markedUnlit: boolean
  passages: LitPassages | null
  concepts: LitConcepts | null
}

const initialState: HighlightState = {
  ids: [],
  markedUnlit: false,
  passages: null,
  concepts: null,
}

const highlightSlice = createSlice({
  name: 'highlight',
  initialState,
  reducers: {
    highlightSet(state, action: PayloadAction<string[]>) {
      state.ids = action.payload
      state.markedUnlit = false
    },
    /** Mark a lecture beat that has no papers: the graph goes dark, but the
     *  mark stands until something clears it.
     * @param state The slice.
     */
    paperlessBeatMarked(state) {
      state.ids = []
      state.markedUnlit = true
    },
    /** Light passages in a thread's Reader, and maybe scroll to them.
     * @param state The slice.
     * @param action Whose, which answer's, the words, and whether to scroll.
     */
    passagesLit(state, action: PayloadAction<Omit<LitPassages, 'scroll'> & { scroll: boolean }>) {
      const { scroll, ...lit } = action.payload
      const asked = state.passages?.scroll ?? 0
      state.passages = { ...lit, scroll: scroll ? asked + 1 : asked }
    },
    /** Let the Reader's passages go dark.
     * @param state The slice.
     */
    passagesCleared(state) {
      state.passages = null
    },
    /** Light the concepts an answer drew on, in its thread's course.
     * @param state The slice.
     * @param action Whose, which answer's, and the concepts.
     */
    conceptsLit(state, action: PayloadAction<LitConcepts>) {
      state.concepts = action.payload
    },
    /** Let the course's lit concepts go dark.
     * @param state The slice.
     */
    conceptsCleared(state) {
      state.concepts = null
    },
  },
  extraReducers: (builder) => {
    // A new/restored graph starts unlit.
    builder
      .addCase(explorationOpened, () => initialState)
      .addCase(threadActivated, () => initialState)
      .addCase(loadGraph.fulfilled, () => initialState)
      .addCase(workspaceCleared, () => initialState)
      // Clearing the chat clears what its answers lit (Patrick). Since
      // v9.0.0 the Reader's answers live in the dock's chat, the one a clear
      // beside the Reader empties.
      .addCase(chatCleared, (state) => {
        state.passages = null
        state.concepts = null
      })
  },
})

export const {
  highlightSet,
  paperlessBeatMarked,
  passagesLit,
  passagesCleared,
  conceptsLit,
  conceptsCleared,
} = highlightSlice.actions
export default highlightSlice.reducer

/** The lit node ids as a Set — memoized so the canvas doesn't re-render on
 * every unrelated store change. */
export const selectHighlightSet = createSelector(
  (state: { highlight: HighlightState }) => state.highlight.ids,
  (ids) => new Set(ids),
)

/** Whether a beat with no papers is the marked one (v9.12.0).
 * @param state The store.
 * @returns True while nothing glows but a beat is marked.
 */
export const selectMarkedUnlit = (state: { highlight: HighlightState }) =>
  state.highlight.markedUnlit
