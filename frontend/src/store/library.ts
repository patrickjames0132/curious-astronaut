/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The uploaded source library — ONE copy of "what's in the library", shared by
 * the rail's Library section and its dialogs (which change it) and the
 * teacher panel's source-scope picker (which reads it). Since v10.0.0 it
 * also holds the library's work in progress (`work`): files and pages on
 * their way in, a re-chunk, a re-embed. The Library modal kept those in its
 * own state; the rail's rows, the Add and Re-chunk dialogs and Settings'
 * re-embed notice now all show them, so they live here (`library/work.ts`
 * runs them).
 *
 * It became a slice for the same reason the lecture-scope picker reads
 * `transcript.lectures`: the two surfaces used to fetch their own copies, each
 * once — the drawer's uploads refreshed only the drawer, so the scope picker
 * (shown at two or more sources) didn't learn a second source existed until a
 * full page reload. Live state the drawer writes and the panel watches is
 * genuinely cross-cutting — exactly what the Phase 6 state directive sends to
 * the store.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { RootState } from './index'
import {
  listSources,
  type ChunkSpec,
  type EmbeddingStatus,
  type FigureScan,
  type LibraryUnavailable,
  type Source,
} from '../api'

/** The library slice's state. */
/**
 * One file or web page on its way in (v10.0.0: the modal's `Upload`, now
 * shown as a row in the rail). `pct` is embedding progress 0–1, undefined
 * until the first progress frame (reading and cutting come first). A
 * cancelled one leaves the list; one that finished before the cancel could
 * stop it stays, saying so, as a failure does.
 */
export interface LibraryArrival {
  /** The id it's sent with, to cancel it by (v9.66.0). */
  id: string
  /** The file's name, or the page's URL. */
  name: string
  kind: 'file' | 'url'
  status: 'ingesting' | 'done' | 'error'
  pct?: number
  error?: string
  /** Cancel was clicked; it goes once its stream says it stopped. */
  cancelling?: boolean
  /** Said on a row that stays: a cancel that came too late. */
  note?: string
}

/** The library's work in progress (v10.0.0). */
export interface LibraryWork {
  arrivals: LibraryArrival[]
  /** The source being re-chunked, its embedding progress, and a failure. */
  rechunking: { id: string; pct?: number } | null
  rechunkError: { id: string; message: string } | null
  /** A re-embed after the model changed: its progress (null before the
   *  first frame); null when none runs. */
  reembedding: { pct: number | null } | null
  reembedError: string | null
}

export interface LibraryState {
  /** Local embeddings + sqlite-vec loaded — false disables the whole feature. */
  available: boolean
  /** Why it isn't (v9.48.0): what the Library's message says to do. */
  unavailable: LibraryUnavailable | null
  /** The uploaded sources, as of the last {@link loadLibrary}. */
  sources: Source[]
  /** The spec new uploads are cut with — what a re-chunk form starts from. */
  defaultChunking: ChunkSpec | null
  /** The embedding model's token budget per passage — the most a size in
   *  tokens can be. Null while unknown (model not loaded). */
  maxTokens: number | null
  /** Which model filled the library, and whether it needs re-embedding. */
  embedding: EmbeddingStatus | null
  /** Whole-book figure scans running, by source id (v9.64.0). */
  figureScans: Record<string, FigureScan>
  /** A load has completed at least once — gates lazy first fetches, so two
   *  mounted readers don't each fire one. */
  loaded: boolean
  /** A load is in flight (the rail's "Loading…" hint). */
  loading: boolean
  work: LibraryWork
}

const initialState: LibraryState = {
  available: true,
  unavailable: null,
  sources: [],
  defaultChunking: null,
  maxTokens: null,
  embedding: null,
  figureScans: {},
  loaded: false,
  loading: false,
  work: {
    arrivals: [],
    rechunking: null,
    rechunkError: null,
    reembedding: null,
    reembedError: null,
  },
}

/** (Re-)fetch the library: on first read, drawer open, and after every
 *  upload / URL ingest / delete. `listSources` never rejects — failures come
 *  back as the disabled shape — so `fulfilled` is the only case that matters. */
export const loadLibrary = createAsyncThunk('library/load', () => listSources())

const library = createSlice({
  name: 'library',
  initialState,
  reducers: {
    arrivalsAdded(state, action: PayloadAction<LibraryArrival[]>) {
      state.work.arrivals.push(...action.payload)
    },
    arrivalChanged(state, action: PayloadAction<{ id: string; change: Partial<LibraryArrival> }>) {
      const arrival = state.work.arrivals.find((each) => each.id === action.payload.id)
      if (arrival) Object.assign(arrival, action.payload.change)
    },
    arrivalDropped(state, action: PayloadAction<string>) {
      state.work.arrivals = state.work.arrivals.filter((each) => each.id !== action.payload)
    },
    /**
     * Added ones leave once they're in the list; failures and late-cancel
     * notes stay until dismissed.
     *
     * @param state The library state.
     * @param action The ids of the batch that finished.
     */
    arrivalsSettled(state, action: PayloadAction<string[]>) {
      const settled = new Set(action.payload)
      state.work.arrivals = state.work.arrivals.filter(
        (each) => !settled.has(each.id) || each.status === 'error' || !!each.note,
      )
    },
    rechunkingSet(state, action: PayloadAction<LibraryWork['rechunking']>) {
      state.work.rechunking = action.payload
    },
    rechunkErrorSet(state, action: PayloadAction<LibraryWork['rechunkError']>) {
      state.work.rechunkError = action.payload
    },
    reembeddingSet(state, action: PayloadAction<LibraryWork['reembedding']>) {
      state.work.reembedding = action.payload
    },
    reembedErrorSet(state, action: PayloadAction<string | null>) {
      state.work.reembedError = action.payload
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadLibrary.pending, (state) => {
        state.loading = true
      })
      .addCase(loadLibrary.fulfilled, (state, action) => {
        state.available = action.payload.available
        state.unavailable = action.payload.available
          ? null
          : (action.payload.unavailable ?? 'model')
        state.sources = action.payload.sources
        state.defaultChunking = action.payload.default_chunking
        state.maxTokens = action.payload.max_tokens ?? null
        state.embedding = action.payload.embedding ?? null
        state.figureScans = action.payload.figure_scans ?? {}
        state.loaded = true
        state.loading = false
      })
  },
})

/**
 * The whole slice — the drawer reads all four fields, the teacher panel
 * destructures the two it needs.
 *
 * @param state The root state.
 * @returns The library slice's state.
 */
export const selectLibrary = (state: RootState) => state.library

/**
 * Whether the library is embedding, in any of its ways: a file or page on
 * its way in, a re-chunk, a re-embed. The rail's 📚 shows it.
 *
 * @param state The store's state.
 * @returns Whether it is.
 */
export const selectLibraryEmbedding = (state: RootState): boolean => {
  const work = state.library.work
  return (
    work.arrivals.some((each) => each.status === 'ingesting') ||
    !!work.rechunking ||
    !!work.reembedding
  )
}

/**
 * Whether nothing new can go in: work in progress, a library from another
 * model (its vectors and the new passages' would come from two models; the
 * backend refuses too), or no library at all.
 *
 * @param state The store's state.
 * @returns Whether it's locked.
 */
export const selectLibraryLocked = (state: RootState): boolean =>
  selectLibraryEmbedding(state) || !!state.library.embedding?.stale || !state.library.available

export const {
  arrivalsAdded,
  arrivalChanged,
  arrivalDropped,
  arrivalsSettled,
  rechunkingSet,
  rechunkErrorSet,
  reembeddingSet,
  reembedErrorSet,
} = library.actions

export default library.reducer
