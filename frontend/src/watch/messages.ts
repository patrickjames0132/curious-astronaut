/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The inbox's messages, worked out from what the server sends (v10.23.0):
 * one message per exploration per period (its issue, and the findings found
 * in that period), and the periods as sections, newest first. Pure, so the
 * panel and its tests share it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { WatchBriefing, WatchItem, WatchMessageRef, WatchPeriod } from '../api'
import { agoText } from './ago'
import { messageKey } from './useWatch'

/** One message: an exploration's issue for a period, and its findings. */
export interface Message extends WatchMessageRef {
  /** `exploration|period` (`messageKey`). */
  key: string
  /** The exploration's name now. */
  name: string
  briefing: WatchBriefing | null
  items: WatchItem[]
}

/** A period's section: its dates, its At a glance, and its messages. */
export interface Section {
  period: WatchPeriod
  messages: Message[]
}

/**
 * When a message last changed: its briefing's writing or its newest finding.
 *
 * @param message The message.
 * @returns Epoch seconds.
 */
export function sentAt(message: Message): number {
  return Math.max(message.briefing?.written_at ?? 0, ...message.items.map((item) => item.found_at))
}

/**
 * Whether a message's issue was written again after the period's first
 * check (Check now inside the period, v10.23.0).
 *
 * @param message The message.
 * @returns True once updated.
 */
export function updated(message: Message): boolean {
  const briefing = message.briefing
  return Boolean(briefing && briefing.written_at - briefing.created_at > 60)
}

/**
 * How much of a message is unread: its unread findings, and its issue while
 * unopened.
 *
 * @param message The message.
 * @returns The unread findings, and whether the issue is unopened.
 */
export function unreadOf(message: Message): { papers: number; briefing: boolean } {
  return {
    papers: message.items.filter((item) => !item.read).length,
    briefing: Boolean(message.briefing && !message.briefing.seen),
  }
}

/**
 * Whether any of a message is unread.
 *
 * @param message The message.
 * @returns True while anything in it is.
 */
export function isUnread(message: Message): boolean {
  const unread = unreadOf(message)
  return unread.papers > 0 || unread.briefing
}

/**
 * The messages, a section per period, newest first; within one, the
 * messages newest first. A period the server hasn't listed (findings kept
 * before any) gets a section of its own.
 *
 * @param items The findings.
 * @param briefings The issues.
 * @param periods The periods, newest first.
 * @returns The sections that hold any message.
 */
export function sectioned(
  items: WatchItem[],
  briefings: WatchBriefing[],
  periods: WatchPeriod[],
): Section[] {
  const messages = new Map<string, Message>()
  const take = (ref: WatchMessageRef, name: string): Message => {
    const key = messageKey(ref)
    const found = messages.get(key) ?? {
      key,
      exploration_id: ref.exploration_id,
      period: ref.period,
      name,
      briefing: null,
      items: [],
    }
    messages.set(key, found)
    return found
  }
  for (const briefing of briefings) take(briefing, briefing.exploration_name).briefing = briefing
  for (const item of items) take(item, item.exploration_name).items.push(item)
  const known = new Map(periods.map((period) => [period.start, period]))
  for (const message of messages.values()) {
    if (!known.has(message.period))
      known.set(message.period, {
        start: message.period,
        since: message.period,
        until: null,
        glance: null,
      })
  }
  return [...known.values()]
    .sort((left, right) => right.start.localeCompare(left.start))
    .map((period) => ({
      period,
      messages: [...messages.values()]
        .filter((message) => message.period === period.start)
        .sort((left, right) => sentAt(right) - sentAt(left)),
    }))
    .filter((section) => section.messages.length > 0)
}

/**
 * A day, short: "Dec 19", with the year when it isn't this one.
 *
 * @param day An ISO day.
 * @param now Now (tests).
 * @returns The day in words.
 */
export function shortDay(day: string, now = new Date()): string {
  const [year, month, date] = day.split('-').map(Number)
  const when = new Date(year, month - 1, date)
  return when.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(year === now.getFullYear() ? {} : { year: 'numeric' }),
  })
}

/**
 * A period's dates, its section's title: "Dec 19 – today" while current,
 * "Dec 12 – 18" after.
 *
 * @param period The period.
 * @param now Now (tests).
 * @returns The title.
 */
export function periodTitle(period: WatchPeriod, now = new Date()): string {
  const since = shortDay(period.since, now)
  if (!period.until) return `${since} – today`
  const until = shortDay(period.until, now)
  // The month once when both days share it: "Dec 12 – 18".
  const [sinceMonth] = since.split(' ')
  const [untilMonth, ...rest] = until.split(' ')
  return `${since} – ${sinceMonth === untilMonth ? rest.join(' ') : until}`
}

/**
 * A message's time at its row's top right: how long ago in the current
 * period, its day after.
 *
 * @param message The message.
 * @param current Whether its period is the current one.
 * @param now Now, epoch milliseconds (tests).
 * @returns The time in words.
 */
export function rowTime(message: Message, current: boolean, now = Date.now()): string {
  const seconds = sentAt(message)
  if (current) return agoText(seconds, now)
  const when = new Date(seconds * 1000)
  const day = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(
    when.getDate(),
  ).padStart(2, '0')}`
  return shortDay(day, new Date(now))
}
