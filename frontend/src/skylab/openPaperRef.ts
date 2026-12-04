/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A place Nova names in an answer about a Skylab file, opened in the paper's
 * Reader (v9.21.0, Patrick: "Section 4.2" should be a link, as its web
 * finds are). The paper is the one the file's folder belongs to
 * (`GET /api/skylab/paper`); its thread in this exploration is resumed, or
 * opened as a new paper thread when there is none (Patrick's choice), and
 * shown on its Reader, which takes the place left for it
 * (`reader/paperRefs`). Leaving Skylab for it is the shell's: a thread or
 * tool change closes Skylab.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { fetchSkylabPaper, type SkylabPaper } from '../api'
import { requestReaderJump } from '../reader/paperRefs'
import { useEffect, useMemo, useState } from 'react'
import { useAppDispatch, type AppDispatch, type RootState } from '../store'
import { activateThread, openPaper, openTool } from '../store/workspace'

/** Each file's paper, looked up once: a folder's paper doesn't change. */
const papers = new Map<string, Promise<SkylabPaper | null>>()

/**
 * The paper a file's folder belongs to, remembered.
 *
 * @param path The file.
 * @returns The paper, or null outside a paper's folder.
 */
export function paperOfFile(path: string): Promise<SkylabPaper | null> {
  let paper = papers.get(path)
  if (!paper) {
    paper = fetchSkylabPaper(path).catch(() => null)
    papers.set(path, paper)
  }
  return paper
}

/**
 * Whether an arXiv id in a link is a paper's, versions and `arXiv:` aside.
 *
 * @param linked The id in the link.
 * @param ref The paper's ref (its arXiv id, when it has one).
 * @returns Whether they name one paper.
 */
export function samePaper(linked: string, ref: string): boolean {
  const bare = (id: string) =>
    id
      .replace(/^arxiv:/i, '')
      .replace(/v\d+$/, '')
      .toLowerCase()
  return bare(linked) === bare(ref)
}

/**
 * Open the Reader of a file's paper at a place.
 *
 * @param path The Skylab file the answer was about.
 * @param target Where: `section:4.2`, `equation:5`, `figure:3`, `id:S2`, …
 * @param link The link Nova wrote for it, if it wrote one: its address and
 *   the arXiv id in it. A link to another paper opens in a new tab instead.
 * @returns The thunk; it settles once the Reader is opening.
 */
export function openPaperRef(path: string, target: string, link?: { href: string; paper: string }) {
  return async (dispatch: AppDispatch, getState: () => RootState): Promise<void> => {
    const paper = await paperOfFile(path)
    if (!paper || (link && !samePaper(link.paper, paper.ref))) {
      if (link) window.open(link.href, '_blank', 'noreferrer')
      return
    }
    const state = getState()
    const record = state.explorations.byId[state.explorations.activeId]
    const known = record?.threads.find(
      (thread) => thread.paper?.id === paper.id || thread.data.graph_ref?.seed.id === paper.id,
    )
    if (known) await dispatch(activateThread(known.id))
    else await dispatch(openPaper({ seed: paper.ref || paper.id }))
    // Keyed by the id the paper is known by now: a new thread's, from its lookup.
    const after = getState()
    const opened = after.explorations.byId[after.explorations.activeId]
    const thread = opened?.threads.find((each) => each.id === opened.activeThreadId)
    requestReaderJump(thread?.paper?.id ?? thread?.data.graph_ref?.seed.id ?? paper.id, target)
    await dispatch(openTool('reader'))
  }
}

/** Opens a file's paper at a place, given the link Nova wrote, if any. */
export type PlaceOpener = (target: string, link?: { href: string; paper: string }) => void

/**
 * How to open the places a Skylab file's text names in its paper's Reader:
 * an opener while the file sits in a paper's folder, null otherwise (then
 * "Section 4.2" stays words). Shared by Nova's answers about the file and
 * the file's own Markdown (a notebook's cells, a note's preview).
 *
 * @param path The file, or null for none.
 * @returns The opener, or null.
 */
export function usePaperPlaces(path: string | null): PlaceOpener | null {
  const dispatch = useAppDispatch()
  const [paperFor, setPaperFor] = useState<string | null>(null)
  useEffect(() => {
    if (!path) return
    let cancelled = false
    void paperOfFile(path).then((paper) => {
      if (!cancelled) setPaperFor(paper ? path : null)
    })
    return () => {
      cancelled = true
    }
  }, [path])
  return useMemo(
    () =>
      path && paperFor === path
        ? (target: string, link?: { href: string; paper: string }) =>
            void dispatch(openPaperRef(path, target, link))
        : null,
    [path, paperFor, dispatch],
  )
}
