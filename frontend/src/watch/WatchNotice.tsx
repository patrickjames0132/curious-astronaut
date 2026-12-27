/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * "Lookout found 3 new papers / for Quantum" in the window's top-right
 * corner (v10.26.0, Patrick, 2026-12-26: a toast with the badge's pop, new
 * picks only), as the Opening… toasts sit there: in Lookout's blue, its
 * beacon in a tile beside two lines, what was found and where. Each stays
 * until its ✕ (Patrick, 2026-12-27: a notice that fades can go unseen), and
 * they pile up as macOS's do: the newest in front, a sliver of each one
 * behind showing under it, the pile spreading into a list on hover or
 * focus. Clicking one opens the inbox, which puts them all away, and none
 * shows while the inbox is open. Mounted by the rail's Lookout item, which
 * owns the inbox.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { CSSProperties } from 'react'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import SentinelGlyph from './SentinelGlyph'
import { dismissNotice, useNotices, type WatchNotice as Notice } from './useWatch'

/**
 * A notice's two lines.
 *
 * @param notice The notice.
 * @returns What was found ("Lookout found 3 new papers") and where ("for
 *   Quantum", "for Quantum and Deep RL", "for Quantum, Deep RL and 2 more").
 */
export function noticeLines(notice: Notice): { title: string; body: string } {
  const papers = notice.count === 1 ? '1 new paper' : `${notice.count} new papers`
  const [first, second, ...rest] = notice.names
  const where =
    second === undefined
      ? first
      : rest.length === 0
        ? `${first} and ${second}`
        : `${first}, ${second} and ${rest.length} more`
  return { title: `Lookout found ${papers}`, body: `for ${where}` }
}

/**
 * A notice's words, in one line.
 *
 * @param notice The notice.
 * @returns E.g. "Lookout found 3 new papers for Quantum".
 */
export function noticeText(notice: Notice): string {
  const { title, body } = noticeLines(notice)
  return `${title} ${body}`
}

/**
 * The corner's pile of new-paper notices.
 *
 * @param props Component props.
 * @param props.inboxShown Whether the inbox is open (then no notices).
 * @param props.onOpen Open the inbox.
 * @returns The pile, or nothing.
 */
export default function WatchNotice({
  inboxShown,
  onOpen,
}: {
  inboxShown: boolean
  onOpen: () => void
}) {
  const notices = useNotices()
  const newest = notices[0]?.id
  // The inbox shows them itself; notices over it would say it twice.
  useEffect(() => {
    if (inboxShown) dismissNotice()
  }, [inboxShown, newest])
  if (notices.length === 0 || inboxShown) return null
  return createPortal(
    <div
      className="watch-notice-corner"
      role="status"
      aria-live="polite"
      style={{ '--count': notices.length } as CSSProperties}
    >
      {notices.map((notice, index) => {
        const { title, body } = noticeLines(notice)
        return (
          <div
            key={notice.id}
            className={`watch-notice${index === 0 ? ' is-front' : ''}`}
            style={{ '--index': index, zIndex: notices.length - index } as CSSProperties}
          >
            <button
              type="button"
              className="watch-notice-open"
              title="Open Lookout’s inbox"
              aria-label={noticeText(notice)}
              onClick={onOpen}
            >
              <span className="watch-notice-glyph" aria-hidden="true">
                <SentinelGlyph size={17} transmitting={false} />
              </span>
              <span className="watch-notice-lines">
                <span className="watch-notice-title">{title}</span>
                <span className="watch-notice-body">{body}</span>
              </span>
            </button>
            <button
              type="button"
              className="watch-notice-close"
              aria-label="Dismiss"
              title="Dismiss"
              onClick={() => dismissNotice(notice.id)}
            >
              ✕
            </button>
          </div>
        )
      })}
    </div>,
    document.body,
  )
}
