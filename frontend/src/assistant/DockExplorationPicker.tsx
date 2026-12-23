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
 * The explorations sit under 🔭, the rail's own mark for them, in a scroll
 * whose header sticks as it passes, and ＋ New exploration is fixed below
 * it. (v9.65.0–v10.6 listed the library's sources over them, each source's
 * own space of chats; since v10.7.0 a source is in an exploration, under its
 * Sources, so there is only the one list.)
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import type { SavedSessionMeta } from '../api'
import { useAppSelector } from '../store'
import { usePresence } from '../ui/usePresence'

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
  const { sessions, activeId, onOpen, onNew } = explorations
  // A new exploration isn't in the saved list until its first save; its own
  // record still has a title, so it can head the breadcrumb (and the menu).
  const recordTitle = useAppSelector((state) => state.explorations.byId[activeId]?.title)
  const saved = sessions.find((session) => session.id === activeId)
  const label = saved?.name || recordTitle || 'New exploration'
  const rows = saved ? sessions : [{ id: activeId, name: label }, ...sessions]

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
        title="The exploration Nova talks in: click to move to another"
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
                    checked={row.id === activeId}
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
