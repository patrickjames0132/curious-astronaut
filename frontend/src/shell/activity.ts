/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description:
 * What a paper or a library source is doing right now, as words for the rail
 * (v10.31.0, Patrick). Work beyond the chat shows on a paper's home only as
 * a pill on a card, so it couldn't be seen from anywhere else. Each card has
 * its word, in its colour (`tools/working`); a source's re-chunk and figure
 * scan are the library's, in the library's.
 *
 * Nova at work in a chat, answering or drawing a visual in it, keeps the
 * three bouncing dots ({@link chatWorking}; Patrick: words are for papers
 * and sources). Skylab's notebook runs are left out: its rail item shows
 * them, and matching one to its paper takes a file lookup.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useAppSelector } from '../store'
import { threadSourceId, type ThreadRecord } from '../store/explorations'
import type { Conversation } from '../store/transcript'
import { useBusyKeys } from '../tools/busy'
import { WORKING, busyPrefixes, type CardTool } from '../tools/working'

/** One thing going on: its word and colour, and the tooltip's phrase. */
export interface Activity {
  id: string
  word: string
  ink: string
  detail: string
}

/** The library's own work on a source. */
const LIBRARY_WORK = {
  rechunking: { word: 'Re-chunking', detail: 'Cutting the source into passages again' },
  scanning: { word: 'Scanning', detail: 'Scanning the book for its figures' },
}

/** Every activity, in the order a row goes through them. */
const ACTIVITIES: Activity[] = [
  ...Object.entries(LIBRARY_WORK).map(([id, work]) => ({ id, ink: '--library-ink', ...work })),
  ...Object.entries(WORKING).map(([id, { word, ink, detail }]) => ({ id, word, ink, detail })),
]

/** What an activity is known by. */
type ActivityId = CardTool | keyof typeof LIBRARY_WORK

/**
 * The activities for a set of ids, in their fixed order, each once.
 *
 * @param ids The activities found, in any order, repeats allowed.
 * @returns The activities.
 */
export function activities(ids: ActivityId[]): Activity[] {
  const found = new Set<string>(ids)
  return ACTIVITIES.filter((activity) => found.has(activity.id))
}

/**
 * Which of a thread's tools are working, from the busy keys.
 *
 * @param thread The paper's or source's thread.
 * @param busyKeys Every key held in `tools/busy` now.
 * @returns The tools.
 */
export function toolActivity(thread: ThreadRecord, busyKeys: string[]): CardTool[] {
  return (Object.entries(busyPrefixes(thread)) as [CardTool, string | null][])
    .filter(([, prefix]) => prefix && busyKeys.some((key) => key.startsWith(prefix)))
    .map(([tool]) => tool)
}

/**
 * Whether Nova is at work in a chat: answering, or drawing a visual in one
 * of its answers, which carries on after the answer ends.
 *
 * @param conversation The chat's conversation, if it has one.
 * @param busyKeys Every key held in `tools/busy` now.
 * @returns True while she is.
 */
export function chatWorking(conversation: Conversation | undefined, busyKeys: string[]): boolean {
  if (!conversation) return false
  if (conversation.running.length > 0) return true
  const drawing = busyKeys.filter((key) => key.startsWith('chat-visual:'))
  return (
    drawing.length > 0 &&
    conversation.chat.some((turn) =>
      turn.visuals?.some((visual) => drawing.includes(`chat-visual:${visual.id}`)),
    )
  )
}

/**
 * Ask what papers and sources are doing, re-rendering as that changes.
 *
 * @returns A function from threads (a row's one, or all of those a fold
 *   hides) to their activities. A chat's thread has none.
 */
export function useActivity(): (threads: ThreadRecord[]) => Activity[] {
  const busyKeys = useBusyKeys('')
  // A build is registered under the paper it's for, so its word stays when
  // the reader leaves (2026-12-31). One for a paper with no thread yet has
  // only the workspace's flag, which is the active thread's.
  const building = useAppSelector((state) => state.workspace.loading)
  const activeThreadId = useAppSelector(
    (state) => state.explorations.byId[state.explorations.activeId]?.activeThreadId,
  )
  const figureScans = useAppSelector((state) => state.library.figureScans)
  const rechunking = useAppSelector((state) => state.library.work.rechunking?.id)
  return (threads) =>
    activities(
      threads.flatMap((thread): ActivityId[] => {
        if (!thread.identity) return []
        const found: ActivityId[] = toolActivity(thread, busyKeys)
        const sourceId = threadSourceId(thread)
        if (sourceId) {
          if (rechunking === sourceId) found.push('rechunking')
          if (figureScans[sourceId]) found.push('scanning')
        } else if (
          (building && thread.id === activeThreadId) ||
          busyKeys.some((key) => key.startsWith(`graph:${thread.id}:`))
        )
          found.push('graph')
        return found
      }),
    )
}
