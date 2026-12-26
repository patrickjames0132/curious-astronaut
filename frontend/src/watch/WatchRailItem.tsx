/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Sentinel's way in, in the rail (Nova keeps watch, v10.10.0): an item with
 * the unread count on its beacon (transmitting, and a Checking… pill
 * beside it while the rail is open, while a check runs), opening
 * the inbox in a centred modal (`WatchModal`), as the Library and Skills
 * open theirs. **This is the badge**, and the rail is its place (Patrick,
 * 2026-12-24): the ticket first put it in the app's top-right, which has no
 * top bar and where Nova's astronaut sits.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useState } from 'react'
import { setInboxShown, WATCH_INBOX_EVENT } from './openFinding'
import SentinelGlyph from './SentinelGlyph'
import { useWatch } from './useWatch'
import WatchModal from './WatchModal'

/**
 * The rail's Sentinel item and its inbox.
 *
 * @param props Component props.
 * @param props.railOpen Whether the rail is open (its label shows).
 * @returns The item and its modal.
 */
export default function WatchRailItem({ railOpen }: { railOpen: boolean }) {
  const { inbox } = useWatch()
  const [shown, setShown] = useState(false)
  const close = useCallback(() => setShown(false), [])
  // Welcome back's "read the new papers" opens it (v10.16.0), and waits
  // for it to close before showing itself.
  useEffect(() => {
    const open = () => setShown(true)
    window.addEventListener(WATCH_INBOX_EVENT, open)
    return () => window.removeEventListener(WATCH_INBOX_EVENT, open)
  }, [])
  useEffect(() => setInboxShown(shown), [shown])
  const unread = inbox?.unread ?? 0
  const running = Boolean(inbox?.checking.running)
  const label = running
    ? 'Sentinel — checking your explorations'
    : unread
      ? // The picks and, since v10.23.0, the briefings not yet opened.
        `Sentinel — ${unread} unread`
      : 'Sentinel — new papers around your explorations'
  return (
    <>
      <button
        type="button"
        className="rail-item"
        data-tour="watch-btn"
        aria-label={label}
        aria-haspopup="dialog"
        title={`${label}: Nova keeps watch over the explorations you’ve opened lately`}
        onClick={() => setShown(true)}
      >
        <span className="rail-glyph rail-glyph-in watch-glyph" aria-hidden="true">
          <SentinelGlyph size={17} transmitting={running} />
          {!running && unread > 0 && (
            <span className="watch-count">{unread > 99 ? '99+' : unread}</span>
          )}
        </span>
        {railOpen && <span className="rail-label">Sentinel</span>}
        {/* While a check runs, open: Skylab's running pill, as the Library
            wears it, in Sentinel's blue (v10.14.0, Patrick); folded, the
            transmitting beacon says it alone. */}
        {railOpen && running && (
          <span className="rail-skylab-running rail-watch-working" role="status">
            <span className="spin" aria-hidden="true" />
            Checking…
          </span>
        )}
      </button>
      <WatchModal open={shown} onClose={close} />
    </>
  )
}
