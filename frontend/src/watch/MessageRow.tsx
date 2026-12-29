/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A message's row in the inbox's list (v10.23.0): the exploration as its
 * sender, "Briefing · N picked for you" as its subject, the briefing's words
 * as its preview, its time at the top right; bold with a blue dot while any
 * of it is unread. A checkbox selects it (Patrick, 2026-12-26: several at
 * once, as Outlook does), showing under the pointer and on every row once
 * any is selected; ⌘- or Ctrl-click toggles it and Shift-click selects a
 * range, a plain click opens it. Its ⋯ (over its time under the pointer)
 * marks it read or unread, or deletes it (softly: Undo brings it back).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState, type CSSProperties, type MouseEvent } from 'react'
import { usePresence } from '../ui/usePresence'
import { isUnread, rowTime, unreadOf, updated, type Message } from './messages'
import { deleteMessages, markRead, markUnread } from './useWatch'
import { BRIEFING, plainText } from './WatchBriefing'

/** How a click on a row or its checkbox was meant. */
export type Pick = 'open' | 'toggle' | 'range'

/**
 * What a click meant: Shift a range, ⌘ or Ctrl a toggle, else open.
 *
 * @param event The click.
 * @returns Its meaning.
 */
export function pickOf(event: MouseEvent): Pick {
  if (event.shiftKey) return 'range'
  if (event.metaKey || event.ctrlKey) return 'toggle'
  return 'open'
}

/**
 * Mark a message read or unread: its issue and its findings.
 *
 * @param message The message.
 * @param read Read (true) or unread.
 */
export function markMessage(message: Message, read: boolean) {
  const ids = message.items.map((item) => item.id)
  const refs = message.briefing
    ? [{ exploration_id: message.exploration_id, period: message.period }]
    : []
  void (read ? markRead(ids, refs) : markUnread(ids, refs))
}

/**
 * A message's row.
 *
 * @param props Component props.
 * @param props.message The message.
 * @param props.index Its place, for the stagger as the list appears.
 * @param props.current Whether its period is the current one (its time as
 *   how long ago, else its day).
 * @param props.open Whether the reading pane shows it.
 * @param props.checked Whether it's selected.
 * @param props.selecting Whether any message is selected (every checkbox shows).
 * @param props.onPick A click on it or its checkbox, and what it meant.
 * @returns Its row.
 */
export default function MessageRow({
  message,
  index,
  current,
  open,
  checked,
  selecting,
  onPick,
}: {
  message: Message
  index: number
  current: boolean
  open: boolean
  checked: boolean
  selecting: boolean
  onPick: (pick: Pick) => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menu = usePresence(menuOpen)
  const unread = isUnread(message)
  const papers = message.items.length
  const subject = [
    message.briefing ? BRIEFING : null,
    papers ? `${papers} picked for you` : null,
    updated(message) ? 'updated' : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const preview = message.briefing
    ? plainText(message.briefing.summary)
    : message.items.map((item) => item.paper.title).join(' · ')
  const classes = [
    'watch-row-item',
    menuOpen ? 'menu-open' : '',
    selecting ? 'selecting' : '',
    checked ? 'checked' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <li className={classes} style={{ '--index': index } as CSSProperties}>
      <button
        type="button"
        className={`watch-row${unread ? ' unread' : ''}${open ? ' selected' : ''}`}
        aria-current={open || undefined}
        aria-label={`${message.name}${unread ? ', unread' : ''}`}
        onClick={(event) => {
          const pick = pickOf(event)
          // A double-click opens it, rather than opening and closing it.
          if (pick === 'open' && event.detail > 1) return
          onPick(pick)
        }}
      >
        <span className="watch-row-dot" aria-hidden="true" />
        <span className="watch-row-line">
          <span className="watch-row-sender">{message.name}</span>
          <span className="watch-row-time">{rowTime(message, current)}</span>
        </span>
        <span className="watch-row-line">
          <span className="watch-row-subject">{subject}</span>
          {unreadOf(message).papers > 0 && (
            <span className="watch-row-count" title="Picks you haven’t read">
              {unreadOf(message).papers}
            </span>
          )}
        </span>
        <span className="watch-row-preview">{preview}</span>
      </button>
      {/* Its checkbox, over the dot: a click toggles it (Shift, a range). */}
      <input
        type="checkbox"
        className="watch-row-check"
        aria-label={`Select ${message.name}`}
        checked={checked}
        onChange={() => {}}
        onClick={(event) => onPick(event.shiftKey ? 'range' : 'toggle')}
      />
      <button
        type="button"
        className="watch-row-more"
        aria-label={`Options for ${message.name}`}
        aria-expanded={menuOpen}
        title="More"
        onClick={() => setMenuOpen((was) => !was)}
      >
        ⋯
      </button>
      {menu.present && (
        <>
          {menuOpen && <div className="rail-menu-scrim" onClick={() => setMenuOpen(false)} />}
          <div
            className={`rail-menu watch-row-menu${menu.closing ? ' closing' : ''}`}
            role="menu"
            onAnimationEnd={menu.onAnimationEnd}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false)
                markMessage(message, unread)
              }}
            >
              {unread ? 'Mark as read' : 'Mark as unread'}
            </button>
            <button
              type="button"
              role="menuitem"
              className="danger"
              title="It leaves the inbox; Undo brings it back"
              onClick={() => {
                setMenuOpen(false)
                void deleteMessages([
                  { exploration_id: message.exploration_id, period: message.period },
                ])
              }}
            >
              Delete
            </button>
          </div>
        </>
      )}
    </li>
  )
}
