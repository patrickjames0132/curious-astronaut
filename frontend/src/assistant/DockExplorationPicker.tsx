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
        title="The exploration this chat belongs to: switch to another, or start one"
      >
        <strong>{label}</strong>
        <span className="teacher-chat-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {popover.present && (
        <div
          className={`scope-pop teacher-chat-pop${popover.closing ? ' closing' : ''}`}
          onAnimationEnd={popover.onAnimationEnd}
          role="group"
          aria-label="Explorations"
        >
          <div className="scope-pop-head">
            <span>Explorations</span>
            <span className="scope-pop-actions">
              <button
                type="button"
                className="link-btn"
                onClick={() => setOpen(false)}
                aria-label="Close the exploration picker"
              >
                ✕
              </button>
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
