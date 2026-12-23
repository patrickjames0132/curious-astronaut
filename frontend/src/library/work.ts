/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The library's work, as thunks on `store/library`'s `work` (v10.0.0):
 * adding files and web pages, cancelling one on its way in, re-chunking a
 * source, re-embedding the library after the model changed, and removing a
 * source. They were the Library modal's handlers, over its own state; with
 * the library in the rail, the rows that show the progress, the Add and
 * Re-chunk dialogs that start it, and Settings' re-embed notice are
 * different components, mounted and unmounted independently, so the work
 * runs here and outlives every one of them.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createAsyncThunk } from '@reduxjs/toolkit'
import {
  cancelIngest,
  cancelReembed,
  deleteSource,
  ingestUrl,
  newIngestId,
  rechunkSource,
  reembedLibrary,
  uploadSource,
  type ChunkSpec,
} from '../api'
import type { AppDispatch, RootState } from '../store'
import { sourcesAdded } from '../store/explorations'
import {
  arrivalChanged,
  arrivalDropped,
  arrivalsAdded,
  arrivalsSettled,
  loadLibrary,
  rechunkErrorSet,
  rechunkingSet,
  reembedErrorSet,
  reembeddingSet,
  selectLibraryLocked,
} from '../store/library'

type ThunkApi = { state: RootState; dispatch: AppDispatch }

/** Files and pages whose Cancel was clicked, by their ingest id. */
const cancelled = new Set<string>()
/** A re-embed's Cancel was clicked: its stream's closing error is expected. */
let reembedCancelled = false

/** How many files go up at once. */
const UPLOADS_AT_ONCE = 3

/**
 * Run `worker` over `items` with at most `limit` in flight at once.
 *
 * @param items  The work items.
 * @param limit  The concurrency cap.
 * @param worker Processes one item (called with the item and its index).
 */
async function runPool<Item>(
  items: Item[],
  limit: number,
  worker: (item: Item, index: number) => Promise<void>,
): Promise<void> {
  let next = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      await worker(items[index], index)
    }
  })
  await Promise.all(runners)
}

/**
 * The message of a thrown error.
 *
 * @param error What was thrown.
 * @returns Its message.
 */
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** Said on a row whose cancel came too late. */
const TOO_LATE =
  'It finished before it could stop, so it was added. Remove it from its ⋮ if you don’t want it.'

/**
 * Add PDFs to the library, a few at a time, each a row in the Library modal
 * with its progress. Added rows leave once the reloaded list holds them;
 * failures stay, saying why. Added while picking for an exploration
 * (v10.7.0), each joins it as it lands.
 */
export const addFiles = createAsyncThunk<void, { files: File[]; into?: string }, ThunkApi>(
  'library/addFiles',
  async ({ files, into }, { dispatch, getState }) => {
    const pdfs = files.filter(
      (file) => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'),
    )
    if (!pdfs.length || selectLibraryLocked(getState())) return
    const ids = pdfs.map(() => newIngestId())
    dispatch(
      arrivalsAdded(
        pdfs.map((file, index) => ({
          id: ids[index],
          name: file.name,
          kind: 'file',
          status: 'ingesting',
        })),
      ),
    )
    await runPool(pdfs, UPLOADS_AT_ONCE, async (file, index) => {
      const id = ids[index]
      // Cancelled while it waited its turn: it never goes up.
      if (cancelled.has(id)) {
        dispatch(arrivalDropped(id))
        return
      }
      try {
        const source = await uploadSource(
          file,
          undefined,
          (progress) =>
            dispatch(
              arrivalChanged({
                id,
                change: { pct: progress.total ? progress.done / progress.total : 0 },
              }),
            ),
          id,
        )
        if (into) dispatch(sourcesAdded({ explorationId: into, sources: [source] }))
        dispatch(
          arrivalChanged({
            id,
            change: cancelled.has(id)
              ? { status: 'done', cancelling: false, note: TOO_LATE }
              : { status: 'done' },
          }),
        )
      } catch (error) {
        if (cancelled.has(id)) dispatch(arrivalDropped(id))
        else dispatch(arrivalChanged({ id, change: { status: 'error', error: messageOf(error) } }))
      }
    })
    await dispatch(loadLibrary())
    dispatch(arrivalsSettled(ids))
  },
)

/** Add a web page by its URL, a row like a file's, joining an exploration
 *  as a file does when picked for one. */
export const addUrl = createAsyncThunk<void, { url: string; into?: string }, ThunkApi>(
  'library/addUrl',
  async ({ url, into }, { dispatch, getState }) => {
    const trimmed = url.trim()
    if (!trimmed || selectLibraryLocked(getState())) return
    const id = newIngestId()
    dispatch(arrivalsAdded([{ id, name: trimmed, kind: 'url', status: 'ingesting' }]))
    try {
      const source = await ingestUrl(
        trimmed,
        undefined,
        (progress) =>
          dispatch(
            arrivalChanged({
              id,
              change: { pct: progress.total ? progress.done / progress.total : 0 },
            }),
          ),
        id,
      )
      if (into) dispatch(sourcesAdded({ explorationId: into, sources: [source] }))
      dispatch(
        arrivalChanged({
          id,
          change: cancelled.has(id)
            ? { status: 'done', cancelling: false, note: TOO_LATE }
            : { status: 'done' },
        }),
      )
    } catch (error) {
      if (cancelled.has(id)) dispatch(arrivalDropped(id))
      else dispatch(arrivalChanged({ id, change: { status: 'error', error: messageOf(error) } }))
    }
    await dispatch(loadLibrary())
    dispatch(arrivalsSettled([id]))
  },
)

/**
 * Stop one file or page on its way in (v9.66.0): one waiting its turn never
 * goes up; one on its way stops before its next batch of passages, leaving
 * nothing.
 *
 * @param id Its ingest id.
 * @returns The thunk.
 */
export const cancelArrival = (id: string) => (dispatch: AppDispatch) => {
  cancelled.add(id)
  dispatch(arrivalChanged({ id, change: { cancelling: true } }))
  void cancelIngest(id)
}

/**
 * Re-chunk one source in place. Resolves whether it worked; a failure's
 * message is kept for the dialog to show, to adjust and retry.
 */
export const rechunk = createAsyncThunk<boolean, { id: string; spec: ChunkSpec }, ThunkApi>(
  'library/rechunk',
  async ({ id, spec }, { dispatch }) => {
    dispatch(rechunkErrorSet(null))
    dispatch(rechunkingSet({ id }))
    try {
      await rechunkSource(id, spec, (progress) =>
        dispatch(rechunkingSet({ id, pct: progress.total ? progress.done / progress.total : 0 })),
      )
      await dispatch(loadLibrary())
      return true
    } catch (error) {
      dispatch(rechunkErrorSet({ id, message: messageOf(error) }))
      return false
    } finally {
      dispatch(rechunkingSet(null))
    }
  },
)

/** Re-embed the whole library with the model Settings name. */
export const reembed = createAsyncThunk<void, void, ThunkApi>(
  'library/reembed',
  async (_, { dispatch }) => {
    dispatch(reembedErrorSet(null))
    dispatch(reembeddingSet({ pct: null }))
    reembedCancelled = false
    try {
      await reembedLibrary((progress) =>
        dispatch(reembeddingSet({ pct: progress.total ? progress.done / progress.total : 0 })),
      )
    } catch (error) {
      if (!reembedCancelled) dispatch(reembedErrorSet(messageOf(error)))
    } finally {
      dispatch(reembeddingSet(null))
      await dispatch(loadLibrary())
    }
  },
)

/** Stop a running re-embed: nothing is written until every passage is done. */
export function stopReembed(): void {
  reembedCancelled = true
  void cancelReembed()
}

/**
 * Remove a source: its space first (`before`: left if open, its pending
 * saves settled, so none lands after the server deletes it with the source).
 */
export const removeSource = createAsyncThunk<
  void,
  { id: string; before?: (sourceId: string) => Promise<void> },
  ThunkApi
>('library/remove', async ({ id, before }, { dispatch }) => {
  await before?.(id).catch(() => {})
  await deleteSource(id)
  await dispatch(loadLibrary())
})
