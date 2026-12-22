/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The line under a docked panel's title: which chat it talks in, and a menu
 * to switch (v9.0.0). Every view's dock shares the chat you were last in
 * (`store/chats`); this picks another, or starts one, without leaving the
 * view (Patrick, at 2a's browser test: switching here rather than a button
 * between full screen and docked). The rail still opens a chat full screen.
 *
 * Since v9.24.0 the line is a breadcrumb, `Exploration ▾ › Chat ▾`
 * (Patrick): `DockExplorationPicker` names the exploration before the chat
 * and switches between explorations as the rail does. The ⋮ stays after
 * the chat, the thing it acts on; an exploration is deleted from the rail.
 *
 * A ⋮ after the chat's name opens the rail's own menu for it (v9.31.0,
 * Patrick: a library source's space has no rail, and every dock is better
 * for it): ✎ Rename edits the name in place, ↻ Re-summarize names it again
 * from its questions (once it has some), and 🗑 Delete deletes it and all
 * its messages, the dock falling back to the first chat left. The last
 * chat's Delete leaves the exploration with none, beside a paper (since
 * 2026-12-18; in an exploration that's only that chat it starts it over as
 * a `New chat`, so there it shows only once talked in, v9.3.0). With no
 * chat, the line reads `No chat ▾` and its menu is an empty Chats list with
 * ＋ New chat. Opening the menu is the first of the
 * two clicks, as on the rail; until v9.31.0 a lone 🗑 here asked "Delete
 * this chat?" itself.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import { useAppDispatch, useAppSelector } from '../store'
import { chatDeletable, chatTurns, explorationChats } from '../store/chats'
import { dockChatSet, threadRenamed } from '../store/explorations'
import { deleteThread, newDockChat, resummarizeChat } from '../store/workspace'
import { usePresence } from '../ui/usePresence'
import DockExplorationPicker, { type DockExplorations } from './DockExplorationPicker'

/**
 * Render the dock's chat and its picker.
 *
 * @param props Component props.
 * @param props.chatId The dock's chat, its key.
 * @param props.explorations The shell's explorations, for the breadcrumb's
 *                           first half; absent, the line names the chat only.
 * @returns The line, or nothing when the chat isn't found.
 */
export default function DockChatPicker({
  chatId,
  explorations,
}: {
  chatId: string
  explorations?: DockExplorations
}) {
  const dispatch = useAppDispatch()
  const record = useAppSelector((state) => state.explorations.byId[state.explorations.activeId])
  const chats = record ? explorationChats(record) : []
  const current = chats.find((chat) => chat.key === chatId)
  // Delete shows while another chat remains, or once the last one has been
  // talked in (`chatDeletable`): an empty last chat is already new.
  const deletable = useAppSelector(
    (state) => !!record && !!current && chatDeletable(state.transcript, record, current.thread),
  )
  const [open, setOpen] = useState(false)
  const popover = usePresence(open)
  const wrapRef = useRef<HTMLDivElement>(null)
  // The ⋮ menu: Rename, Re-summarize, Delete.
  const [optionsOpen, setOptionsOpen] = useState(false)
  const options = usePresence(optionsOpen)
  // Esc puts the menu away, and only the menu, not the panel or an open source.
  useEffect(() => {
    if (!optionsOpen) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      event.preventDefault()
      setOptionsOpen(false)
    }
    document.addEventListener('keydown', escape, true)
    return () => document.removeEventListener('keydown', escape, true)
  }, [optionsOpen])
  // ✎: the name being typed, in place of the name.
  const [renaming, setRenaming] = useState<string | null>(null)
  // A different chat docked is a different chat's menu and name.
  useEffect(() => {
    setRenaming(null)
    setOptionsOpen(false)
  }, [chatId])
  const hasQuestions = useAppSelector(
    (state) =>
      !!current && chatTurns(state.transcript, current.thread).some((turn) => turn.role === 'user'),
  )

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

  // No chats at all (2026-12-18): the line stays, its menu offering ＋ New chat.
  // A chat key that isn't found for any other reason shows nothing.
  if (!current && chats.length) return null
  /**
   * Dock a chat and put the menu away.
   *
   * @param key The chat's key.
   */
  const choose = (key: string) => {
    dispatch(dockChatSet(key))
    setOpen(false)
  }
  return (
    <div className="teacher-chat">
      <div className="teacher-chat-row">
        {/* A breadcrumb, `Exploration ▾ › Chat ▾` (v9.24.0, Patrick): each
            half its own menu, anchored under its own name. */}
        {explorations && (
          <>
            <DockExplorationPicker explorations={explorations} />
            <span className="teacher-chat-sep" aria-hidden="true">
              ›
            </span>
          </>
        )}
        <div className="scope-wrap teacher-chat-pick" ref={wrapRef} data-tour="dock-chat">
          {renaming !== null ? (
            <input
              className="teacher-chat-rename"
              aria-label="Chat name"
              value={renaming}
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => setRenaming(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
                else if (event.key === 'Escape') {
                  // Puts the name back, not the panel or an open source away.
                  event.preventDefault()
                  event.stopPropagation()
                  setRenaming(null)
                }
              }}
              onBlur={() => {
                const name = renaming.trim()
                if (current && name && name !== current.label)
                  dispatch(threadRenamed({ id: current.key, title: name }))
                setRenaming(null)
              }}
            />
          ) : (
            <button
              type="button"
              className="teacher-chat-btn"
              onClick={() => setOpen(!open)}
              aria-haspopup="true"
              aria-expanded={open}
              title="The chat Nova talks in, beside every view: switch to another, or start one"
            >
              {current ? (
                <>
                  {!explorations && 'In '}
                  <strong>{current.label}</strong>
                </>
              ) : (
                <span className="teacher-chat-none">No chat</span>
              )}
              <span className="teacher-chat-caret" aria-hidden="true">
                ▾
              </span>
            </button>
          )}
          {popover.present && (
            <div
              className={`scope-pop teacher-chat-pop${popover.closing ? ' closing' : ''}`}
              onAnimationEnd={popover.onAnimationEnd}
              role="group"
              aria-label="Chats"
            >
              <div className="scope-pop-head">
                <span>Chats</span>
                <span className="scope-pop-actions">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setOpen(false)}
                    aria-label="Close the chat picker"
                  >
                    ✕
                  </button>
                </span>
              </div>
              {chats.map((chat) => (
                <label key={chat.key} className="scope-item" title={chat.label}>
                  <input
                    type="radio"
                    name="dock-chat"
                    checked={chat.key === chatId}
                    onChange={() => choose(chat.key)}
                  />
                  <span className="scope-item-title">{chat.label}</span>
                </label>
              ))}
              <button
                type="button"
                className="teacher-chat-new"
                onClick={() => {
                  void dispatch(newDockChat())
                  setOpen(false)
                }}
              >
                ＋ New chat
              </button>
            </div>
          )}
        </div>
        {renaming === null && current && (
          <div className="teacher-chat-options">
            <button
              type="button"
              className="rail-more"
              data-tour="dock-chat-options"
              onClick={() => setOptionsOpen((prev) => !prev)}
              aria-label={`Options for ${current.label}`}
              aria-expanded={optionsOpen}
              title="Rename, re-summarize or delete this chat"
            >
              ⋮
            </button>
            {options.present && (
              <>
                {optionsOpen && (
                  <div className="rail-menu-scrim" onClick={() => setOptionsOpen(false)} />
                )}
                <div
                  className={`rail-menu${options.closing ? ' closing' : ''}`}
                  role="menu"
                  onAnimationEnd={options.onAnimationEnd}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOptionsOpen(false)
                      setRenaming(current.label)
                    }}
                  >
                    ✎ Rename
                  </button>
                  {hasQuestions && (
                    <button
                      type="button"
                      role="menuitem"
                      title="Name it again from everything asked in it"
                      onClick={() => {
                        setOptionsOpen(false)
                        void dispatch(resummarizeChat(current.key))
                      }}
                    >
                      ↻ Re-summarize
                    </button>
                  )}
                  {deletable && (
                    <button
                      type="button"
                      role="menuitem"
                      className="danger"
                      title={
                        (record?.threads.length ?? 0) > 1
                          ? 'Delete this chat and all its messages. This cannot be undone.'
                          : 'Delete this chat and all its messages, leaving a new empty chat. This cannot be undone.'
                      }
                      onClick={() => {
                        setOptionsOpen(false)
                        void dispatch(deleteThread(current.key))
                      }}
                    >
                      🗑 Delete
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
