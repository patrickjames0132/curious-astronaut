/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Sentinel's way in, in the rail (Nova keeps watch, v10.10.0): an item with
 * the unread count on its beacon (a spinner while a check runs), opening
 * the inbox in a centred modal (`WatchModal`), as the Library and Skills
 * open theirs. **A stand-in**:
 * the ticket settled a badge in the app's top-right, and where exactly is
 * Patrick's to decide (2026-12-22), so the panel is its own component and
 * only this file says where it shows.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useState } from 'react'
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
  const unread = inbox?.unread ?? 0
  const running = Boolean(inbox?.checking.running)
  const label = running
    ? 'Sentinel — checking your explorations'
    : unread
      ? `Sentinel — ${unread} new ${unread === 1 ? 'paper' : 'papers'}`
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
          <SentinelGlyph size={17} />
          {running ? (
            <span className="spin" />
          ) : (
            unread > 0 && <span className="watch-count">{unread > 99 ? '99+' : unread}</span>
          )}
        </span>
        {railOpen && <span className="rail-label">Sentinel</span>}
      </button>
      <WatchModal open={shown} onClose={close} />
    </>
  )
}
