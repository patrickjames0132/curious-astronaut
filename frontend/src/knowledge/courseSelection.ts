/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The concepts picked on a course (the blue rings: shift-click, alt-drag, a
 * find's "select"), readable outside the Knowledge Graph (v9.71.0). Since
 * then a selection is also **Nova's scope**, as on the Citation Graph: a
 * question asked while concepts are picked is grounded in their lessons
 * (`assistant/askCourse`), and the bar says so (`assistant/useCourseView`).
 *
 * The selection itself stays `KnowledgeNetwork`'s state (a moment's gesture,
 * never saved), which mirrors it here; this is a tiny external store rather
 * than a store slice because nothing else about it needs one.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useSyncExternalStore } from 'react'

/** Nothing picked: one shared empty list, so readers don't re-render. */
const NONE: readonly string[] = []

let picked: { threadId: string; ids: readonly string[] } | null = null
const listeners = new Set<() => void>()

/**
 * Mirror a course's selection here.
 *
 * @param threadId The thread whose course it is.
 * @param ids The picked items, by node id; empty to clear.
 */
export function setCourseSelection(threadId: string, ids: readonly string[]): void {
  const next = ids.length ? { threadId, ids: [...ids] } : null
  if (!next && (!picked || picked.threadId !== threadId)) return
  picked = next
  for (const listener of listeners) listener()
}

/**
 * A course's picked items.
 *
 * @param threadId The thread whose course it is.
 * @returns Their node ids, or an empty list.
 */
export function courseSelection(threadId: string | undefined): readonly string[] {
  return threadId && picked?.threadId === threadId ? picked.ids : NONE
}

/**
 * Subscribe to selection changes.
 *
 * @param listener Called after every change.
 * @returns The unsubscribe.
 */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * A course's picked items, re-rendering when they change.
 *
 * @param threadId The thread whose course it is, or undefined for none.
 * @returns Their node ids, or an empty list.
 */
export function useCourseSelection(threadId: string | undefined): readonly string[] {
  return useSyncExternalStore(subscribe, () => courseSelection(threadId))
}
