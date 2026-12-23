/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A place Nova names in an answer about a Skylab file, opened in the paper's
 * Reader (v9.21.0, Patrick: "Section 4.2" should be a link, as its web
 * finds are). The paper is the one the file's folder belongs to
 * (`GET /api/skylab/paper`); its thread in the exploration whose folder the
 * file sits in is resumed (switching to it), or opened as a new paper
 * thread when there is none (Patrick's choice), and shown on its Reader,
 * which takes the place left for it (`reader/paperRefs`). Skylab's header
 * says it's opening meanwhile, and the Reader offers the way back
 * (`readerTrip`). Leaving Skylab for it is the shell's: a thread or
 * tool change closes Skylab.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { fetchSkylabPaper, type SkylabPaper } from '../api'
import { requestReaderJump } from '../reader/paperRefs'
import { requestSourceClose, requestSourceReader } from '../library/sourceRequest'
import { requestSkylabClose } from './openRequest'
import { setOpening, setSkylabTrip, switchExploration } from './readerTrip'

/**
 * Wait for the next frame: the shell's re-render after Skylab closes.
 *
 * @returns Once it's drawn.
 */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}
import { useEffect, useMemo, useState } from 'react'
import { useAppDispatch, type AppDispatch, type RootState } from '../store'
import { sourceIdentity, sourceThreadOf, threadTool } from '../store/explorations'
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
    // Said at once: the lookup, another exploration, a new paper fetched can
    // all take a while, and a link that does nothing looks dead.
    setOpening('the paper')
    try {
      const paper = await paperOfFile(path)
      if (!paper || (link && !samePaper(link.paper, paper.ref))) {
        if (link) window.open(link.href, '_blank', 'noreferrer')
        return
      }
      setOpening(paper.title)
      const before = getState()
      const from = before.explorations.activeId
      const under = before.explorations.byId[from]
      const underThread = under?.threads.find((each) => each.id === under.activeThreadId)
      // A library source's folder (2026-12-22): its Reader, in front of
      // whatever is under Skylab, where it was left. The place a link names
      // (a section, a figure) is the text view's to find, and a source has
      // only its PDF, as a paper with only a PDF opens without the jump.
      if (paper.source) {
        // Its thread in the exploration Nova is in (v10.7.0), which the
        // shell adds when it doesn't hold the source yet.
        const shown = sourceThreadOf(under, paper.source)
        const threadId = shown?.id ?? sourceIdentity(paper.source)
        setSkylabTrip({
          path,
          exploration: from,
          threadId,
          returnSourceTool: shown?.tool ?? 'cards',
        })
        requestSourceReader(paper.source)
        return
      }
      // A file in another exploration's folder: that exploration's thread
      // for the paper, not a new one here (Patrick). One deleted since:
      // here after all.
      if (paper.exploration && paper.exploration !== from)
        await switchExploration(paper.exploration)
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
      if (thread)
        setSkylabTrip({
          path,
          exploration: from,
          threadId: thread.id,
          returnThreadId: underThread?.id,
          returnTool: threadTool(underThread),
        })
      await dispatch(openTool('reader'))
      // Closed here, not only by the shell's thread-or-tool rule: after Back
      // to Skylab, the Reader is already the thread's tool, behind Skylab,
      // and the link again changed nothing (Patrick). The place is left
      // once the Reader shows, since a hidden one can't measure where it is.
      requestSkylabClose()
      // And an open library source, should a place have been followed from
      // beside it (v9.63.0).
      requestSourceClose()
      await nextFrame()
      requestReaderJump(thread?.paper?.id ?? thread?.data.graph_ref?.seed.id ?? paper.id, target)
    } finally {
      setOpening(null)
    }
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
