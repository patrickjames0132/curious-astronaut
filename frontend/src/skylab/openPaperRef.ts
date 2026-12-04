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
import type { AppDispatch, RootState } from '../store'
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
 * Open the Reader of a file's paper at a place.
 *
 * @param path The Skylab file the answer was about.
 * @param target Where: `section:4.2`, `equation:5`, `figure:3`, …
 * @returns The thunk; it settles once the Reader is opening.
 */
export function openPaperRef(path: string, target: string) {
  return async (dispatch: AppDispatch, getState: () => RootState): Promise<void> => {
    const paper = await paperOfFile(path)
    if (!paper) return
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
