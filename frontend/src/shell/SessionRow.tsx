/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Shared exploration, thread and library-source rows, with consistent ⋮ menus.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { SavedSessionMeta } from '../api'
import { usePresence } from '../ui/usePresence'
import ActivityStatus from './ActivityStatus'
import type { Activity } from './activity'
/** The least room, in px, the menu keeps from the window's bottom edge. */
const MENU_MARGIN = 8

/** One entry of a row's own ⋮ menu (v10.0.0: a library source's Re-chunk and Remove). */
export interface RowMenuItem {
  label: string
  title?: string
  danger?: boolean
  disabled?: boolean
  onSelect: () => void
}

/** Props for {@link SessionRow}. */
interface SessionRowProps {
  session: Pick<SavedSessionMeta, 'name'>
  active: boolean
  /** This exploration still has a stream running (here or in the background). */
  working?: boolean
  /** What its paper or source is doing beyond the chat (v10.31.0): the status words. */
  activities?: Activity[]
  editable?: boolean
  expanded?: boolean
  onToggle?: () => void
  onOpen: () => void
  /** Commit a new name; the ⋮ menu's Rename (not offered with `menu`). */
  onRename?: (name: string) => void
  /** The row's own ⋮ menu, in place of Rename / Re-summarize / Delete. */
  menu?: RowMenuItem[]
  /** The open button's tooltip, when the name alone isn't it. */
  tooltip?: string
  /** Ask for a fresh title; the item only shows when this is given. */
  onResummarize?: () => void
  /** Remove it; the item only shows when this is given. */
  onDelete?: () => void
  /** Pinned for Sentinel to watch (v10.19.0): a 📌 by the name. */
  pinned?: boolean
  /** Pin or unpin it for Sentinel; the menu's first item, shown when given. */
  onPin?: () => void
  /** Its exploration is pinned, which covers it: a greyed 📌; the menu's
   *  Unpin unpins the exploration, the rest staying pinned. */
  pinInherited?: boolean
}

/**
 * One saved exploration in the rail: a click opens it, a ⋮ menu renames or
 * deletes it.
 *
 * Rename edits **in place** rather than in a modal — the row is the label, so
 * editing it where it sits is both shorter and clearer about what is being
 * named. Enter commits, Escape abandons, and blur commits too (a click
 * elsewhere reads as "done", not "cancel").
 *
 * @param session The saved exploration's metadata row.
 * @param active  This exploration is the one currently open.
 * @param working This exploration still has a stream running.
 * @param activities What its paper or source is doing beyond the chat.
 * @param editable Whether rename and delete are available.
 * @param expanded Whether child threads are shown.
 * @param onToggle Toggle child threads.
 * @param onOpen  Restore this exploration.
 * @param onRename Commit a new name.
 * @param onResummarize Ask the summarizer for a fresh title (explorations, and chats since v8.31.0).
 * @param onDelete Remove it (absent: the menu offers no Delete).
 * @param menu    The row's own menu, replacing the three above (a library source's).
 * @param tooltip The open button's tooltip (default: the name).
 * @param pinned  Pinned for Sentinel: a 📌 by the name.
 * @param onPin   Pin or unpin it for Sentinel (the menu's first item).
 * @param pinInherited Covered by its exploration's pin: a greyed 📌.
 * @returns The rendered row.
 */
export default function SessionRow({
  session,
  active,
  working = false,
  activities = [],
  editable = true,
  expanded,
  onToggle,
  onOpen,
  onRename,
  onResummarize,
  onDelete,
  menu: ownMenu,
  tooltip,
  pinned = false,
  onPin,
  pinInherited = false,
}: SessionRowProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  // Stays mounted through its exit fade after the menu closes (ui/usePresence).
  const menu = usePresence(menuOpen)
  const rowRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  // Where the open menu sits on screen. The menu is `position: fixed`, so the
  // list it belongs to can't clip it: the Explorations dialog and the rail's
  // sessions band both scroll (`overflow: auto`), and an absolutely placed
  // menu on their last row was cut off at their bottom edge (Patrick). Hidden
  // until measured, which happens before the first paint.
  const [placement, setPlacement] = useState<CSSProperties | null>(null)

  useLayoutEffect(() => {
    const row = rowRef.current
    const menuBox = menuRef.current
    if (!menuOpen || !row || !menuBox) return
    const rowRect = row.getBoundingClientRect()
    // Under the row as before, its right edge 4px in from the row's; above
    // it when the window has no room below for the whole menu.
    const right = window.innerWidth - rowRect.right + 4
    const fitsBelow = rowRect.bottom + menuBox.offsetHeight + MENU_MARGIN <= window.innerHeight
    setPlacement(
      fitsBelow
        ? { top: rowRect.bottom, right, transformOrigin: 'top right' }
        : { bottom: window.innerHeight - rowRect.top, right, transformOrigin: 'bottom right' },
    )
  }, [menuOpen])

  // Fixed means it no longer rides along when its list scrolls or the window
  // resizes, so either closes it rather than leave it floating off its row.
  // Only a scroll that moves the row counts: a chat streaming in elsewhere
  // scrolls too, and mustn't snatch the menu away.
  useEffect(() => {
    if (!menuOpen) return
    const close = () => setMenuOpen(false)
    const closeIfRowMoves = (event: Event) => {
      const row = rowRef.current
      if (row && event.target instanceof Node && event.target.contains(row)) close()
    }
    window.addEventListener('scroll', closeIfRowMoves, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', closeIfRowMoves, true)
      window.removeEventListener('resize', close)
    }
  }, [menuOpen])
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(session.name)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing) inputRef.current?.select()
  }, [editing])

  /** Commit the edited name, unless it's unchanged. */
  const commit = () => {
    setEditing(false)
    const next = draft.trim()
    if (next && next !== session.name) onRename?.(next)
    else setDraft(session.name)
  }

  if (editing) {
    return (
      <div className="rail-item rail-session editing">
        <input
          ref={inputRef}
          className="rail-rename"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit()
            // Escape abandons — and stops here, or the graph's own Escape
            // handler would clear the canvas selection behind the rail.
            if (event.key === 'Escape') {
              event.stopPropagation()
              setDraft(session.name)
              setEditing(false)
            }
          }}
          onBlur={commit}
          aria-label={`Rename ${session.name}`}
        />
      </div>
    )
  }

  return (
    <div
      ref={rowRef}
      className={`rail-item rail-session${active ? ' active' : ''}`}
      data-tour={active ? 'session-row' : undefined}
    >
      {onToggle && (
        <button
          type="button"
          className="rail-caret"
          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${session.name}`}
          aria-expanded={expanded}
          onClick={onToggle}
        >
          <svg
            viewBox="0 0 16 16"
            aria-hidden="true"
            style={{ transform: expanded ? 'rotate(90deg)' : undefined }}
          >
            <path d="m6 3 5 5-5 5" />
          </svg>
        </button>
      )}
      <button
        type="button"
        className="rail-session-open"
        onClick={onOpen}
        title={tooltip ?? session.name}
      >
        {!onToggle && <span className="rail-dot" aria-hidden="true" />}
        <span className="rail-label">{session.name}</span>
        {pinInherited ? (
          <span
            className="rail-pin inherited"
            title="Pinned with its exploration: Lookout watches it"
            aria-label="Pinned with its exploration"
          >
            📌
          </span>
        ) : (
          pinned && (
            <span className="rail-pin" title="Pinned: Lookout watches it" aria-label="Pinned">
              📌
            </span>
          )
        )}
        {/* A paper's or source's own work, in words (v10.31.0). */}
        <ActivityStatus activities={activities} label={session.name} />
        {/* Nova answering, which keeps its dots. Neither is chatter about
            saving: they're what a reader cannot otherwise know once they
            have walked away from running work. */}
        {working && (
          <span className="rail-working" role="status" aria-label="Still working">
            <span className="rail-working-dot" />
            <span className="rail-working-dot" />
            <span className="rail-working-dot" />
          </span>
        )}
      </button>
      {editable && (
        <button
          type="button"
          className="rail-more"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label={`Options for ${session.name}`}
          aria-expanded={menuOpen}
        >
          ⋮
        </button>
      )}
      {menu.present && (
        <>
          {/* A click anywhere else closes it — cheaper and more reliable than
              a document listener, and it can't leak past unmount. Gone the
              moment the menu starts closing, so the exit fade never swallows
              the reader's next click. */}
          {menuOpen && <div className="rail-menu-scrim" onClick={() => setMenuOpen(false)} />}
          <div
            ref={menuRef}
            className={`rail-menu rail-menu-floating${menu.closing ? ' closing' : ''}`}
            style={placement ?? { visibility: 'hidden' }}
            role="menu"
            onAnimationEnd={menu.onAnimationEnd}
          >
            {onPin && pinInherited && (
              <button
                type="button"
                role="menuitem"
                title="Pinned with its exploration. Unpinning this unpins the exploration; everything else in it stays pinned."
                onClick={() => {
                  setMenuOpen(false)
                  onPin()
                }}
              >
                📌 Unpin
              </button>
            )}
            {onPin && !pinInherited && (
              <button
                type="button"
                role="menuitem"
                title={
                  pinned
                    ? 'Stop watching it for Lookout. With no pins left, Lookout watches every recent exploration again.'
                    : 'Lookout watches only what you pin: pinned, this is watched however long ago you used it.'
                }
                onClick={() => {
                  setMenuOpen(false)
                  onPin()
                }}
              >
                {pinned ? '📌 Unpin' : '📌 Pin for Lookout'}
              </button>
            )}
            {ownMenu?.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className={item.danger ? 'danger' : undefined}
                title={item.title}
                disabled={item.disabled}
                onClick={() => {
                  setMenuOpen(false)
                  item.onSelect()
                }}
              >
                {item.label}
              </button>
            ))}
            {!ownMenu && onRename && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  setDraft(session.name)
                  setEditing(true)
                }}
              >
                ✎ Rename
              </button>
            )}
            {!ownMenu && onResummarize && (
              <button
                type="button"
                role="menuitem"
                title="Name it again from the papers and questions it holds now"
                onClick={() => {
                  setMenuOpen(false)
                  onResummarize()
                }}
              >
                ↻ Re-summarize
              </button>
            )}
            {!ownMenu && onDelete && (
              <button
                type="button"
                role="menuitem"
                className="danger"
                onClick={() => {
                  setMenuOpen(false)
                  onDelete()
                }}
              >
                🗑 Delete
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
