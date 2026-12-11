/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Whether a notebook in a paper's Skylab folder is running, for the paper's
 * Skylab card (Patrick, 2026-12-07: a "Running" spinner, like the Knowledge
 * Graph's "Writing"). A notebook's session (`notebook/session`) registers a
 * run in `tools/busy` under `skylab:<path>` for as long as it goes, the
 * reader's runs and Nova's alike, whether Skylab is open or not; this matches
 * each running path to the paper its folder belongs to (`paperOfFile`, the
 * lookup Nova's place links use, remembered per path).
 *
 * {@link useRunningNotebooks} is the same registry without the paper: the
 * rail's Skylab item says "Running…" while any notebook runs, and the file
 * tree spins on each running notebook (and on a folded folder holding one),
 * since the card alone doesn't say which notebook it is.
 *
 * It matches the paper by id alone: one paper's folder in two explorations
 * would light both cards, which is the rarer and harmless mistake.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useMemo, useState } from 'react'
import { useBusyKeys } from '../tools/busy'
import { RUN_BUSY_PREFIX } from './notebook/session'
import { paperOfFile } from './openPaperRef'

/**
 * The notebooks running now, wherever they are.
 *
 * @returns Their workspace-relative paths, sorted (the same array until they change).
 */
export function useRunningNotebooks(): string[] {
  const keys = useBusyKeys(RUN_BUSY_PREFIX)
  return useMemo(() => keys.map((key) => key.slice(RUN_BUSY_PREFIX.length)), [keys])
}

/**
 * Whether a notebook of this paper's is running.
 *
 * @param paperId The paper's id, or undefined for none.
 * @returns True while one is.
 */
export function useSkylabRunning(paperId: string | undefined): boolean {
  const paths = useRunningNotebooks()
  const [running, setRunning] = useState(false)
  useEffect(() => {
    if (!paperId || paths.length === 0) {
      setRunning(false)
      return
    }
    let cancelled = false
    void Promise.all(paths.map(paperOfFile)).then((papers) => {
      if (!cancelled) setRunning(papers.some((paper) => paper?.id === paperId))
    })
    return () => {
      cancelled = true
    }
  }, [paths, paperId])
  return running
}
