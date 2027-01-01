/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Memory (2026-12-30, renamed from "What You Know" 2026-12-31): the reader's
 * shared knowledge base, gathered across every course's check-offs and
 * whatever they've told Nova directly in chat. Backs the Memory modal.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { request } from './fetch'

/** One item of the shared knowledge base, as `GET /api/known` lists it. */
export interface KnownItem {
  id: string
  title: string
  /** Where it came from: a course's check-off, told to Nova in chat, or
   *  typed straight on the page. */
  kind: 'course' | 'chat' | 'manual'
  /** The course's paper title, `kind === 'course'` only. */
  course_title: string | null
  /** When it was added, as `Date.now()` would read it (seconds, not ms). */
  added_at: number
}

/** The shared knowledge base, as `GET /api/known` returns it. */
export interface KnownList {
  items: KnownItem[]
  /** How many distinct courses have synced a check-off here. */
  courses: number
}

/**
 * Send one known-items request and read its JSON, throwing the server's
 * message on failure.
 *
 * @param url The endpoint.
 * @param init The request options; a `body` object is sent as JSON.
 * @param init.method The HTTP method (GET when absent).
 * @param init.body The JSON body, if any.
 * @returns The parsed response, or `undefined` for a 204.
 */
async function call<Result>(
  url: string,
  init: { method?: string; body?: unknown } = {},
): Promise<Result> {
  const res = await request(url, {
    method: init.method ?? 'GET',
    headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || `Memory request failed (${res.status})`)
  }
  if (res.status === 204) return undefined as Result
  return (await res.json()) as Result
}

/**
 * The shared knowledge base.
 *
 * @returns Every item, newest first, and the course count.
 */
export function fetchKnownItems(): Promise<KnownList> {
  return call('/api/known')
}

/**
 * Replace one course's synced check-offs wholesale — called on every toggle
 * and when a course is opened, so an un-check (the item simply isn't sent
 * again) removes it from the shared list too.
 *
 * @param courseId The course's thread id.
 * @param courseTitle The course's paper title, shown as the item's source.
 * @param items The items currently checked off in that course.
 * @returns The updated list.
 */
export function syncCourseKnown(
  courseId: string,
  courseTitle: string,
  items: { id: string; title: string }[],
): Promise<KnownList> {
  return call(`/api/known/course/${encodeURIComponent(courseId)}`, {
    method: 'PUT',
    body: { course_title: courseTitle, items },
  })
}

/**
 * Add an item straight from the Memory page.
 *
 * @param title What the reader typed.
 * @returns The item as stored.
 */
export function addKnownItem(title: string): Promise<KnownItem> {
  return call('/api/known', { method: 'POST', body: { title } })
}

/**
 * Remove one item, whatever its kind.
 *
 * @param itemId The item's id.
 * @returns Once it's gone.
 */
export async function removeKnownItem(itemId: string): Promise<void> {
  await call(`/api/known/${encodeURIComponent(itemId)}`, { method: 'DELETE' })
}
