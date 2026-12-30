/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Ranks a course's concepts from foundational to advanced as they arrive
 * (2026-12-30, Patrick): after a breakdown the ranker reads the whole course
 * in one short call and levels its concepts, which the pyramid's rows
 * (`pyramid.ts`) and the teaching order (`courseOrder`) follow. Levels are
 * saved on the course, so nothing is asked until a new concept arrives, and
 * the levels before go along as a guide, so little moves.
 *
 * A toast in the window's corner says so while it runs (`ui/opening`). A
 * failure is said there too, and the server's log has why. With no model, or
 * after a failure, the rows are the
 * ones the links give, as before there was a ranker.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import { rankKnowledge } from '../api'
import { useFeatureReady } from '../setup/readiness'
import { useAppDispatch } from '../store'
import { knowledgeRanked } from '../store/explorations'
import { showFailure, trackWork } from '../ui/opening'
import { rankingOf, type KnowledgeMap } from './model'

/** Threads whose course is being ranked now: leaving the tool and coming
 *  back must not ask a second time while the first answer is on its way. */
const RANKING = new Set<string>()

/**
 * Keep a course ranked.
 *
 * @param threadId The course's thread.
 * @param map The course, once there is one.
 * @param hold Wait: a breakdown is on its way (its concepts are ranked with
 *   the rest, in one call), or a tour is on, which must never cost anything.
 */
export function useRanking(threadId: string, map: KnowledgeMap | undefined, hold: boolean): void {
  const dispatch = useAppDispatch()
  const ready = useFeatureReady('ranking')
  // Rankings asked for since this view opened, so a failed one isn't asked
  // for again until the course changes or is opened again.
  const tried = useRef(new Set<string>())
  // Bumped as a call ends, so concepts that arrived during it get their turn.
  const [ended, setEnded] = useState(0)
  useEffect(() => {
    if (!map || hold || !ready || RANKING.has(threadId)) return
    const ranking = rankingOf(map)
    if (!ranking) return
    const key = `${threadId}|${ranking.ids.join('|')}`
    if (tried.current.has(key)) return
    tried.current.add(key)
    RANKING.add(threadId)
    // Said in the window's corner (Patrick): the reader pressed nothing for
    // it, and the cards are about to move.
    trackWork(
      'Ranking concepts, foundational to advanced',
      'var(--knowledge-concept-ink)',
      rankKnowledge({ title: ranking.title, concepts: ranking.concepts }),
    )
      .then((levels) => {
        const byId = Object.fromEntries(ranking.ids.map((id, index) => [id, levels[index]]))
        dispatch(knowledgeRanked({ threadId, levels: byId }))
      })
      .catch((error: unknown) => {
        console.warn('Ranking the course failed', error)
        showFailure('Couldn’t rank the concepts. See logs for why.')
      })
      .finally(() => {
        RANKING.delete(threadId)
        setEnded((count) => count + 1)
      })
  }, [dispatch, ended, hold, map, ready, threadId])
}
