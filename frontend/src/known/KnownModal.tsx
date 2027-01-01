/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Memory, as a modal (2026-12-30, renamed from "What You Know" 2026-12-31):
 * one shared list of what the reader already knows, gathered across every
 * course's check-offs and whatever they've told Nova directly in chat — the
 * rail's "Memory" opens it, in the house dialog shell the Library/Skills/Lookout modals wear
 * (`ui/DialogHeader`, `usePresence`). Reading this is how an answer decides
 * *how* to explain, never *what* is true: it is never cited, so there is
 * nothing here to resolve a disagreement with — only to peruse and correct.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { addKnownItem, fetchKnownItems, removeKnownItem, type KnownItem } from '../api'
import ChipGlyph from '../ui/ChipGlyph'
import DialogHeader from '../ui/DialogHeader'
import NovaWaiting from '../ui/NovaWaiting'
import { usePresence } from '../ui/usePresence'
import './known.css'

/**
 * An item's source, in a few words.
 *
 * @param item The item.
 * @returns What to show under its title; '' for a manual addition, which
 *   needs no caption — it's plainly the reader's own.
 */
function caption(item: KnownItem): string {
  if (item.kind === 'course')
    return item.course_title ? `from “${item.course_title}”` : 'from a course'
  if (item.kind === 'chat') return 'told to Nova in chat'
  return ''
}

/**
 * Render the Memory modal.
 *
 * @param props Component props.
 * @param props.open Whether it is shown.
 * @param props.onClose Close it.
 * @returns The modal, or null while closed.
 */
export default function KnownModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  // null: not yet fetched this mount. Kept across a close/reopen (the modal
  // stays mounted, only `open` toggles) so a reopen shows last time's list at
  // once rather than blanking it while the quiet refetch is in flight — that
  // used to make the header's Nova cameo flash off and back on every open.
  const [items, setItems] = useState<KnownItem[] | null>(null)
  const [courses, setCourses] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [adding, setAdding] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)

  // Read afresh on every open: a course check-off or a chat statement made
  // since the last open should show without a reload.
  useEffect(() => {
    if (!open) return
    setError(null)
    fetchKnownItems()
      .then((list) => {
        setItems(list.items)
        setCourses(list.courses)
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : String(caught)))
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

  const submitDraft = (event: FormEvent) => {
    event.preventDefault()
    const title = draft.trim()
    if (!title || adding) return
    setAdding(true)
    addKnownItem(title)
      .then((item) => {
        setItems((prev) => [item, ...(prev ?? []).filter((other) => other.id !== item.id)])
        setDraft('')
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : String(caught)))
      .finally(() => setAdding(false))
  }

  const remove = (itemId: string) => {
    setRemovingId(itemId)
    removeKnownItem(itemId)
      .then(() => setItems((prev) => (prev ?? []).filter((item) => item.id !== itemId)))
      .catch((caught) => setError(caught instanceof Error ? caught.message : String(caught)))
      .finally(() => setRemovingId(null))
  }

  // Fades out rather than vanishing (ui/usePresence).
  const presence = usePresence(open)
  if (!presence.present) return null

  const chatCount = items?.filter((item) => item.kind !== 'course').length ?? 0
  const summary = items?.length
    ? `${items.length} item${items.length === 1 ? '' : 's'}` +
      (courses ? `, from ${courses} course${courses === 1 ? '' : 's'}` : '') +
      (chatCount ? ` and ${chatCount} told directly` : '')
    : 'Nothing yet'
  // Not before the first load: an empty one would have Nova flash by the ✕
  // (mirrors Skills' `novaInHeader`).
  const novaInHeader = !!items?.length

  return createPortal(
    <div
      className={`known-backdrop${presence.closing ? ' closing' : ''}`}
      onClick={onClose}
      onAnimationEnd={presence.onAnimationEnd}
    >
      <section
        className="known-modal"
        role="dialog"
        aria-label="Memory"
        onClick={(event) => event.stopPropagation()}
      >
        <DialogHeader
          icon={<ChipGlyph size={18} />}
          art={novaInHeader ? '/nova-known.webp' : undefined}
          title="Memory"
          subtitle={summary}
          onClose={onClose}
        />
        <div className="dialog-body known-body">
          <form className="known-add" onSubmit={submitDraft}>
            <input
              type="text"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Add what you know — “linear algebra”, “backpropagation”…"
              maxLength={300}
              disabled={adding}
            />
            <button type="submit" disabled={adding || !draft.trim()}>
              Add
            </button>
          </form>
          {error && <p className="known-error">{error}</p>}
          <div className="known-room">
            {items === null ? null : items.length === 0 ? (
              <NovaWaiting picture="/nova-known.webp" className="dialog-empty">
                Check off a concept in a course, tell Nova what you know in chat, or add it above.
              </NovaWaiting>
            ) : (
              <ul className="known-list">
                {items.map((item) => (
                  <li key={item.id} className="known-item">
                    <div className="known-item-text">
                      <span className="known-item-title">{item.title}</span>
                      {caption(item) && <span className="known-item-caption">{caption(item)}</span>}
                    </div>
                    <button
                      type="button"
                      className="known-remove"
                      aria-label={`Remove ${item.title}`}
                      disabled={removingId === item.id}
                      onClick={() => remove(item.id)}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>,
    document.body,
  )
}
