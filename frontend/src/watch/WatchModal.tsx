/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Sentinel's inbox as a modal (Nova keeps watch, v10.10.0): centred, in the
 * house dialog's shell and header (`ui/DialogHeader`, its round ✕), as the
 * Library and Skills are (Patrick: the rail's popover sat awkwardly, with
 * no way out but a click elsewhere). One height whatever it holds; the
 * findings scroll inside it. Escape, the ✕ or the scrim close it. Portalled
 * to the body, so the rail's own stacking can't clip it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import DialogHeader from '../ui/DialogHeader'
import { usePresence } from '../ui/usePresence'
import { refresh } from './useWatch'
import SentinelGlyph from './SentinelGlyph'
import WatchInbox from './WatchInbox'

/**
 * Render the inbox modal.
 *
 * @param props Component props.
 * @param props.open Whether it is shown.
 * @param props.onClose Close it.
 * @returns The modal, or null while closed.
 */
export default function WatchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  // Read afresh on every open: the rail item keeps the store polling, so
  // opening alone wouldn't ask (v10.14.0).
  useEffect(() => {
    if (open) void refresh()
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, onClose])

  // Fades out rather than vanishing (ui/usePresence).
  const presence = usePresence(open)
  if (!presence.present) return null

  return createPortal(
    <div
      className={`watch-backdrop${presence.closing ? ' closing' : ''}`}
      onClick={onClose}
      onAnimationEnd={presence.onAnimationEnd}
    >
      <section
        className="watch-modal"
        role="dialog"
        aria-label="Sentinel"
        onClick={(event) => event.stopPropagation()}
      >
        <DialogHeader
          icon={<SentinelGlyph size={18} />}
          title="Sentinel"
          subtitle="New papers around the explorations you’ve opened lately"
          onClose={onClose}
        />
        <div className="dialog-body watch-body">
          <WatchInbox onClose={onClose} />
        </div>
      </section>
    </div>,
    document.body,
  )
}
