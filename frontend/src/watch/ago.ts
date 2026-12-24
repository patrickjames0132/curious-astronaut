/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * How long ago, and how long until, in words: the inbox's "Last checked"
 * (Nova keeps watch, v10.10.0) and "next check" (the schedule, v10.14.0).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/**
 * When something happened, said plainly.
 *
 * @param seconds The time, epoch seconds.
 * @param now Now, epoch milliseconds (tests).
 * @returns E.g. "just now", "12 minutes ago", "3 days ago".
 */
export function agoText(seconds: number, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now / 1000 - seconds) / 60))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
  const days = Math.round(hours / 24)
  return `${days} ${days === 1 ? 'day' : 'days'} ago`
}

/**
 * When something will happen, said plainly; the schedule's next check.
 *
 * @param seconds The time, epoch seconds.
 * @param now Now, epoch milliseconds (tests).
 * @returns E.g. "soon" (due, or under a minute), "in 40 minutes", "in 6 days".
 */
export function untilText(seconds: number, now = Date.now()): string {
  const minutes = Math.round((seconds - now / 1000) / 60)
  if (minutes < 1) return 'soon'
  if (minutes < 60) return `in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `in ${hours} ${hours === 1 ? 'hour' : 'hours'}`
  const days = Math.round(hours / 24)
  return `in ${days} ${days === 1 ? 'day' : 'days'}`
}
