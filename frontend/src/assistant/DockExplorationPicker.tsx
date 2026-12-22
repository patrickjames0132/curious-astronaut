/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The exploration half of the dock's breadcrumb, `Exploration ▾ › Chat ▾`
 * (v9.24.0, Patrick): which exploration the docked chat belongs to, and a
 * menu to switch to another, or start a new one, without opening the rail.
 * It is the rail's list (`useExplorations`, newest-updated first) and does
 * what the rail's rows do, so the two can't disagree about where a click
 * lands: opening an exploration goes to the thread it was left on, and
 * ＋ New exploration to the landing chat. Deleting or renaming one stays in
 * the rail's ⋮ menu; the 🗑 beside the breadcrumb deletes the chat only.
 *
 * **The library's sources head it, in a section of their own** (v9.65.0,
 * Patrick): under a 📚 Library header, every source's own space, then the
 * rail's explorations under 🔭, the rail's own mark for them, the two sharing one scroll whose
 * headers stick as it passes, and ＋ New exploration fixed below it, since
 * only explorations are made here (a source's space comes with the
 * source). Picking a source opens it (its home, or its Reader where it was
 * left) with Nova in its chats, from anywhere; beside an open source,
 * picking an exploration keeps the source on screen. The spaces never join
 * the rail. (v9.63.0 listed just the source on screen, pinned over the
 * explorations, and only beside the library's viewer, since gone.)
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import type { SavedSessionMeta } from '../api'
import { useAppSelector } from '../store'
import { usePresence } from '../ui/usePresence'

/** The library's sources as the dock's menu lists them (v9.65.0). */
export interface DockLibrary {
  /** The library's sources, in the library's order. */
  sources: { id: string; title: string }[]
  /** The source whose own space Nova is in now, if any. */
  activeId: string | null
  /** Open a source with Nova in its own chats. */
  onOpen: (sourceId: string) => void
}

/** What the dock needs from the shell's explorations (`useExplorations`). */
export interface DockExplorations {
  /** The saved explorations, newest-updated first, as the rail lists them. */
  sessions: SavedSessionMeta[]
  /** The exploration on screen. */
  activeId: string
  /** Open another exploration, as its rail row does. */
  onOpen: (id: string) => void
  /** Start a new exploration, as the rail's ＋ does. */
  onNew: () => void
  /** The library's sources, listed over the explorations (v9.65.0). */
  library?: DockLibrary
}

/**
 * Render the exploration's name and its menu.
 *
 * @param props Component props.
 * @param props.explorations The shell's explorations and how to move between them.
 * @returns The picker.
 */
export default function DockExplorationPicker({
  explorations,
}: {
  explorations: DockExplorations
}) {
  const { sessions, activeId, onOpen, onNew, library } = explorations
  // A new exploration isn't in the saved list until its first save; its own
  // record still has a title, so it can head the breadcrumb (and the menu).
  const recordTitle = useAppSelector((state) => state.explorations.byId[activeId]?.title)
  const saved = sessions.find((session) => session.id === activeId)
  const books = library?.sources ?? []
  const book = library?.activeId
    ? books.find((source) => source.id === library.activeId)
    : undefined
  const inBook = !!library?.activeId
  const label = inBook
    ? `📚 ${book?.title ?? recordTitle ?? 'Library source'}`
    : saved?.name || recordTitle || 'New exploration'
  // A book's space is its own row, never one of the explorations'.
  const rows = saved || inBook ? sessions : [{ id: activeId, name: label }, ...sessions]

  const [open, setOpen] = useState(false)
  const popover = usePresence(open)
  const wrapRef = useRef<HTMLDivElement>(null)
  // A menu, so a click anywhere else or Esc puts it away.
  useEffect(() => {
    if (!open) return
    const away = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return (
    <div className="scope-wrap teacher-exploration" ref={wrapRef} data-tour="dock-exploration">
      <button
        type="button"
        className="teacher-chat-btn"
        onClick={() => setOpen(!open)}
        aria-haspopup="true"
        aria-expanded={open}
        title="Where Nova talks: a library source's own chats, or an exploration's"
      >
        <strong>{label}</strong>
        <span className="teacher-chat-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {popover.present && (
        <div
          className={`scope-pop teacher-chat-pop teacher-exploration-pop${popover.closing ? ' closing' : ''}`}
          onAnimationEnd={popover.onAnimationEnd}
          role="group"
          aria-label="Where Nova talks"
        >
          <button
            type="button"
            className="link-btn teacher-exploration-close"
            onClick={() => setOpen(false)}
            aria-label="Close the exploration picker"
          >
            ✕
          </button>
          <div className="teacher-exploration-scroll">
            {library && books.length > 0 && (
              <section aria-label="Library">
                <div className="scope-pop-head teacher-exploration-head">
                  <span>
                    <span aria-hidden="true">📚 </span>Library
                  </span>
                </div>
                {books.map((source) => (
                  <label key={source.id} className="scope-item">
                    <input
                      type="radio"
                      name="dock-exploration"
                      checked={source.id === library.activeId}
                      onChange={() => {
                        setOpen(false)
                        library.onOpen(source.id)
                      }}
                    />
                    <span
                      className="scope-item-title"
                      title={`${source.title}: open it, with Nova in its own chats`}
                    >
                      {source.title}
                    </span>
                  </label>
                ))}
              </section>
            )}
            <section aria-label="Explorations">
              <div className="scope-pop-head teacher-exploration-head">
                <span>
                  <span aria-hidden="true">🔭 </span>Explorations
                </span>
              </div>
              {rows.map((row) => (
                <label key={row.id} className="scope-item">
                  <input
                    type="radio"
                    name="dock-exploration"
                    checked={!inBook && row.id === activeId}
                    onChange={() => {
                      setOpen(false)
                      onOpen(row.id)
                    }}
                  />
                  <span className="scope-item-title" title={row.name}>
                    {row.name}
                  </span>
                </label>
              ))}
            </section>
          </div>
          <button
            type="button"
            className="teacher-chat-new"
            onClick={() => {
              setOpen(false)
              onNew()
            }}
          >
            ＋ New exploration
          </button>
        </div>
      )}
    </div>
  )
}
