/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Sentinel's inbox as a modal (Nova keeps watch, v10.10.0): centred, in the
 * house dialog's shell and header (`ui/DialogHeader`, its round ✕), as the
 * Library and Skills are (Patrick: the rail's popover sat awkwardly, with
 * no way out but a click elsewhere). One height whatever it holds; the
 * findings scroll inside it. Since v10.23.0 it's wide enough for the
 * inbox's message list and reading pane side by side. Escape, the ✕ or the scrim close it. Portalled
 * to the body, so the rail's own stacking can't clip it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import DialogHeader from '../ui/DialogHeader'
import { usePresence } from '../ui/usePresence'
import { refresh } from './useWatch'
import SentinelGlyph from './SentinelGlyph'
import WatchInbox from './WatchInbox'
import WatchWatching from './WatchWatching'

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
  // Two tabs (v10.19.0): the inbox, and what's watched with its pins. Each
  // open starts on the inbox.
  const [tab, setTab] = useState<'inbox' | 'watching'>('inbox')
  useEffect(() => {
    if (!open) return
    void refresh()
    setTab('inbox')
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
        aria-label="Lookout"
        onClick={(event) => event.stopPropagation()}
      >
        <DialogHeader
          icon={<SentinelGlyph size={18} />}
          art="/nova-lookout.webp"
          title="Lookout"
          subtitle="New papers around the explorations you’ve opened lately, or what you pin"
          onClose={onClose}
        />
        <div className="watch-tabs" role="tablist" aria-label="Lookout">
          {(
            [
              ['inbox', 'Inbox'],
              ['watching', 'Watching'],
            ] as const
          ).map(([name, label]) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              className={`watch-tab${tab === name ? ' active' : ''}`}
              onClick={() => setTab(name)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="dialog-body watch-body">
          {tab === 'inbox' ? <WatchInbox onClose={onClose} /> : <WatchWatching />}
        </div>
      </section>
    </div>,
    document.body,
  )
}
