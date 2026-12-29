/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Nova keeps watch's inbox panel (stage 1, v10.10.0): what Sentinel found
 * around the explorations opened recently; Check now starts a check and
 * shows its progress. Since v10.23.0 it reads as mail (Patrick, 2026-12-25:
 * "that sort of Outlook email feel"), and keeps what it was told (2026-12-26):
 *
 * - **A section per schedule period**, newest first, its dates as its title
 *   ("Dec 19 – today", then "Dec 12 – 18"), folding (animated, `ui/Fold`;
 *   the current one open, older ones folded). Inside, the period's **At a
 *   glance** across every exploration, then its messages, newest first.
 * - **A message per exploration per period** (`MessageRow`): its issue's
 *   briefing and the picks found in that period. Check now inside a period
 *   updates the period's messages rather than adding new ones.
 * - **The reading pane** shows the message the reader opens (none on its
 *   own: opening is the reader's to do; `MessagePane`), until its ✕ or a
 *   second click on its row; then Nova waits there. The line between
 *   them drags (`useSplit`).
 * - **Selecting several** (Patrick: as Outlook does): a row's checkbox, ⌘-
 *   or Ctrl-click to toggle, Shift-click for a range, a section's checkbox
 *   for its whole period. With any selected, the status line gives way to
 *   how many, **Mark as ▾** (read or unread), **Delete** and ✕ to clear.
 * - **Delete is soft**, as mail's (Patrick, 2026-12-26, after a test
 *   Delete dismissed every pick for good): the messages leave the inbox and
 *   **Undo** shows in the status line a while (`UNDO_MS`); only a paper's ×
 *   dismisses it for good.
 *
 * Only the body: `WatchModal` gives it its shell and header.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import Fold from '../ui/Fold'
import { usePresence } from '../ui/usePresence'
import WorkingDots from '../ui/WorkingDots'
import '../ui/workingRing.css'
import { agoText, untilText } from './ago'
import MessagePane from './MessagePane'
import MessageRow, { markMessage, type Pick } from './MessageRow'
import { isUnread, periodTitle, sectioned, type Message, type Section } from './messages'
import { columns, useSplit } from './useSplit'
import {
  checkNow,
  deleteMessages,
  forgetDelete,
  markRead,
  stopCheck,
  undoDelete,
  useDeleted,
  useWatch,
} from './useWatch'
import { WatchOverview } from './WatchBriefing'
import './watch.css'

/** How long Undo stays after a Delete. */
export const UNDO_MS = 10_000

/**
 * Undo, in the status line a while after a Delete.
 *
 * @param props Component props.
 * @param props.count How many messages went.
 * @returns The line.
 */
function UndoLine({ count }: { count: number }) {
  useEffect(() => {
    const timer = window.setTimeout(forgetDelete, UNDO_MS)
    return () => window.clearTimeout(timer)
  }, [count])
  return (
    <span className="watch-undo" role="status">
      {count === 1 ? 'Message deleted' : `${count} messages deleted`}
      <button type="button" className="watch-mark-all" onClick={() => void undoDelete()}>
        Undo
      </button>
    </span>
  )
}

/**
 * How often the schedule checks, in words.
 *
 * @param days The period, in days.
 * @returns E.g. "every day", "every week".
 */
function scheduleWords(days: number): string {
  if (days === 1) return 'every day'
  if (days === 7) return 'every week'
  if (days === 14) return 'every two weeks'
  return `every ${days} days`
}

/**
 * A checkbox that can show "some": a section's, or the selection bar's.
 *
 * @param props Component props.
 * @param props.checked Every one is selected.
 * @param props.some Some, not all, are.
 * @param props.label Its name.
 * @param props.onToggle Select every one, or none.
 * @returns The checkbox.
 */
function SomeCheckbox({
  checked,
  some,
  label,
  onToggle,
}: {
  checked: boolean
  some: boolean
  label: string
  onToggle: () => void
}) {
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (box.current) box.current.indeterminate = some && !checked
  }, [some, checked])
  return (
    <input
      ref={box}
      type="checkbox"
      className="watch-check-box"
      aria-label={label}
      checked={checked}
      onChange={onToggle}
    />
  )
}

/**
 * A period's section: its dates folding its At a glance and its messages.
 *
 * @param props Component props.
 * @param props.section The period and its messages.
 * @param props.current Whether it's the current period.
 * @param props.open Whether it's unfolded.
 * @param props.onToggle Fold or unfold it.
 * @param props.chosen The selected messages' keys.
 * @param props.openKey The message the reading pane shows.
 * @param props.onPick A click on one of its messages, and what it meant.
 * @param props.onSelectAll Select its every message, or none of them.
 * @returns The section.
 */
function PeriodSection({
  section,
  current,
  open,
  onToggle,
  chosen,
  openKey,
  onPick,
  onSelectAll,
}: {
  section: Section
  current: boolean
  open: boolean
  onToggle: () => void
  chosen: Set<string>
  openKey: string | null
  onPick: (message: Message, pick: Pick) => void
  onSelectAll: (select: boolean) => void
}) {
  const title = periodTitle(section.period)
  const count = section.messages.length
  const unread = section.messages.filter(isUnread).length
  const picked = section.messages.filter((message) => chosen.has(message.key)).length
  const glance = section.period.glance
  return (
    <section className={`watch-period${open ? ' open' : ''}`} aria-label={title}>
      <div className="watch-period-head">
        <SomeCheckbox
          checked={picked === count}
          some={picked > 0}
          label={`Select ${title}`}
          onToggle={() => onSelectAll(picked !== count)}
        />
        <button
          type="button"
          className="watch-period-toggle"
          aria-expanded={open}
          aria-label={open ? `Fold ${title}` : `Open ${title}`}
          onClick={onToggle}
        >
          <span className="watch-period-title">{title}</span>
          <span className="watch-period-meta">
            {count} {count === 1 ? 'message' : 'messages'}
            {unread > 0 && <span className="watch-period-unread"> · {unread} unread</span>}
          </span>
          <span className={`briefing-caret${open ? ' open' : ''}`} aria-hidden="true" />
        </button>
      </div>
      <Fold open={open}>
        <div className="watch-period-body">
          {glance && <WatchOverview summary={glance.summary} writtenAt={glance.written_at} />}
          <ul className="watch-rows" aria-label={`Messages, ${title}`}>
            {section.messages.map((message, index) => (
              <MessageRow
                key={message.key}
                message={message}
                index={index}
                current={current}
                open={message.key === openKey}
                checked={chosen.has(message.key)}
                selecting={chosen.size > 0}
                onPick={(pick) => onPick(message, pick)}
              />
            ))}
          </ul>
        </div>
      </Fold>
    </section>
  )
}

/**
 * With messages selected: how many, Mark as ▾, Delete, and ✕ to clear.
 *
 * @param props Component props.
 * @param props.chosen The selected messages.
 * @param props.total How many messages there are.
 * @param props.onSelectAll Select every message, or none.
 * @param props.onClear Clear the selection.
 * @returns The bar.
 */
function SelectionBar({
  chosen,
  total,
  onSelectAll,
  onClear,
}: {
  chosen: Message[]
  total: number
  onSelectAll: (select: boolean) => void
  onClear: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menu = usePresence(menuOpen)
  const mark = (read: boolean) => {
    setMenuOpen(false)
    for (const message of chosen) markMessage(message, read)
  }
  return (
    <div className="watch-selection" role="toolbar" aria-label="Selected messages">
      <SomeCheckbox
        checked={chosen.length === total}
        some={chosen.length > 0}
        label="Select every message"
        onToggle={() => onSelectAll(chosen.length !== total)}
      />
      <span className="watch-selection-count">{chosen.length} selected</span>
      <span className="watch-selection-mark">
        <button
          type="button"
          className="watch-selection-action"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((was) => !was)}
        >
          Mark as <span aria-hidden="true">▾</span>
        </button>
        {menu.present && (
          <>
            {menuOpen && <div className="rail-menu-scrim" onClick={() => setMenuOpen(false)} />}
            <div
              className={`rail-menu watch-selection-menu${menu.closing ? ' closing' : ''}`}
              role="menu"
              onAnimationEnd={menu.onAnimationEnd}
            >
              <button type="button" role="menuitem" onClick={() => mark(true)}>
                Mark as read
              </button>
              <button type="button" role="menuitem" onClick={() => mark(false)}>
                Mark as unread
              </button>
            </div>
          </>
        )}
      </span>
      <button
        type="button"
        className="watch-selection-action danger"
        title="They leave the inbox; Undo brings them back"
        onClick={() => {
          void deleteMessages(
            chosen.map((message) => ({
              exploration_id: message.exploration_id,
              period: message.period,
            })),
          )
          onClear()
        }}
      >
        Delete
      </button>
      <button
        type="button"
        className="watch-selection-clear"
        aria-label="Clear the selection"
        title="Clear the selection"
        onClick={onClear}
      >
        ✕
      </button>
    </div>
  )
}

/**
 * The inbox panel's body.
 *
 * @param props Component props.
 * @param props.onClose Close whatever shows it (after opening a finding).
 * @returns The panel.
 */
export default function WatchInbox({ onClose }: { onClose: () => void }) {
  const { inbox, error } = useWatch()
  const deleted = useDeleted()
  const checking = inbox?.checking
  const running = Boolean(checking?.running)
  const sections = sectioned(inbox?.items ?? [], inbox?.briefings ?? [], inbox?.periods ?? [])
  const order = sections.flatMap((section) => section.messages)
  const current = inbox?.periods[0]?.start ?? null
  // The message the reading pane shows: only the reader's pick (Patrick:
  // opening one on its own read the inbox for them).
  const [openKey, setOpenKey] = useState<string | null>(null)
  const opened = order.find((message) => message.key === openKey)
  // Which sections are folded or open, the reader's choice over the default
  // (the newest open).
  const [folds, setFolds] = useState<Record<string, boolean>>({})
  // The selection, and where a Shift-click's range starts.
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [anchor, setAnchor] = useState<string | null>(null)
  const chosen = order.filter((message) => picked.has(message.key))
  const chosenKeys = new Set(chosen.map((message) => message.key))
  // The line between the list and the reading pane, dragged (useSplit).
  const mail = useRef<HTMLDivElement>(null)
  const { split, dragging, handle } = useSplit(mail)

  const onPick = (message: Message, pick: Pick) => {
    if (pick === 'open') {
      // The open one again puts it away (Patrick, 2026-12-28).
      setOpenKey(message.key === openKey ? null : message.key)
      setAnchor(message.key)
      return
    }
    const next = new Set(chosenKeys)
    if (pick === 'range' && anchor) {
      const from = order.findIndex((each) => each.key === anchor)
      const to = order.findIndex((each) => each.key === message.key)
      if (from >= 0 && to >= 0) {
        for (const each of order.slice(Math.min(from, to), Math.max(from, to) + 1))
          next.add(each.key)
        setPicked(next)
        return
      }
    }
    if (next.has(message.key)) next.delete(message.key)
    else next.add(message.key)
    setPicked(next)
    setAnchor(message.key)
  }
  const selectAll = (messages: Message[], select: boolean) => {
    const next = new Set(chosenKeys)
    for (const message of messages) {
      if (select) next.add(message.key)
      else next.delete(message.key)
    }
    setPicked(next)
  }

  const progress = checking?.current
    ? `Checking ${checking.current}, ${Math.min(checking.done + 1, checking.total)} of ${checking.total}`
    : 'Checking'
  return (
    <div className="watch-inbox" data-tour="watch-inbox">
      <div className="watch-head">
        {chosen.length > 0 ? (
          <SelectionBar
            chosen={chosen}
            total={order.length}
            onSelectAll={(select) => selectAll(order, select)}
            onClear={() => setPicked(new Set())}
          />
        ) : (
          <p className="watch-status">
            <span>
              {inbox?.last_checked
                ? `Last checked ${agoText(inbox.last_checked)}`
                : inbox
                  ? 'Not checked yet'
                  : 'Loading…'}
              {/* The schedule's next check (v10.14.0); nothing with it off. */}
              {inbox && !running && inbox.next_check !== null && (
                <span
                  className="watch-next"
                  title={`Lookout checks on its own ${scheduleWords(inbox.every_days)} while the app runs (Settings → Lookout)`}
                >
                  {' · next check '}
                  {untilText(inbox.next_check)}
                </span>
              )}
            </span>
            <span className="watch-head-actions">
              {deleted && (
                <UndoLine
                  key={deleted.map((ref) => ref.exploration_id + ref.period).join()}
                  count={deleted.length}
                />
              )}
              {inbox && inbox.unread > 0 && (
                <button type="button" className="watch-mark-all" onClick={() => void markRead()}>
                  Mark all read
                </button>
              )}
            </span>
          </p>
        )}
        {running && checking?.stopping ? (
          <span
            className="watch-check watch-checking working-ring"
            role="status"
            aria-label="Stopping"
          >
            Stopping
            <WorkingDots />
          </span>
        ) : running ? (
          // Check now while it runs (Patrick, 2026-12-23): the same pill in
          // the working ring (ui/workingRing.css), saying Checking with the
          // app's animated dots, and Stop under the pointer. Both labels
          // share one grid cell, so hovering never changes its width (the
          // visuals' lesson, v10.5.1). Which exploration, and how far, is
          // its tooltip.
          <button
            type="button"
            className="watch-check watch-checking watch-stoppable working-ring"
            aria-label={`Stop: ${progress}`}
            title={`${progress}. Stop: the explorations already checked keep what was found`}
            onClick={() => void stopCheck()}
          >
            <span className="watch-working" aria-hidden="true">
              Checking
              <WorkingDots />
            </span>
            <span className="watch-stop" aria-hidden="true">
              <span className="watch-stop-glyph" />
              Stop
            </span>
          </button>
        ) : (
          <button
            type="button"
            className="watch-check"
            onClick={() => void checkNow()}
            title="Look for new papers around every watched exploration now (provider calls, and a model call each). Inside a period, it updates the period’s messages"
          >
            Check now
          </button>
        )}
      </div>
      {inbox && !inbox.sentinel_ready && (
        <p className="watch-note">
          No model is set up for Sentinel, so these are ranked without its picks and say no why.
          Settings → Agents → Agent Settings → Sentinel.
        </p>
      )}
      {/* A check with nothing to watch ends at once; without this it looked
          like Check now did nothing (Patrick, 2026-12-23). */}
      {inbox && !running && checking?.nothing_to_watch && (
        <p className="watch-note" role="status">
          Nothing to watch yet. Lookout watches the papers you’ve opened in explorations saved in
          the last {inbox.recent_days} {inbox.recent_days === 1 ? 'day' : 'days'}: open a paper in
          one, then Check now.
        </p>
      )}
      {(error || checking?.error) && <p className="watch-error">{checking?.error || error}</p>}
      {inbox &&
        (sections.length === 0 ? (
          !checking?.nothing_to_watch && (
            <p className="watch-empty">
              {inbox.last_checked
                ? 'Nothing new that matters yet. Lookout looks again on Check now.'
                : 'Nothing yet. Check now has Lookout look for new papers around the papers you’ve opened in your recent explorations.'}
            </p>
          )
        ) : (
          <div
            ref={mail}
            className={`watch-mail${dragging ? ' dragging' : ''}`}
            style={{ gridTemplateColumns: columns(split) }}
          >
            <div className="watch-groups">
              {sections.map((section, index) => (
                <PeriodSection
                  key={section.period.start}
                  section={section}
                  current={section.period.start === current}
                  open={folds[section.period.start] ?? index === 0}
                  onToggle={() =>
                    setFolds((was) => ({
                      ...was,
                      [section.period.start]: !(was[section.period.start] ?? index === 0),
                    }))
                  }
                  chosen={chosenKeys}
                  openKey={opened?.key ?? null}
                  onPick={onPick}
                  onSelectAll={(select) => selectAll(section.messages, select)}
                />
              ))}
            </div>
            <div
              className="watch-split"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize the message list"
              aria-valuenow={split}
              tabIndex={0}
              title="Drag to resize. Double-click to reset"
              {...handle}
            />
            <div className="watch-reading">
              {opened && (
                <MessagePane
                  key={opened.key}
                  message={opened}
                  onOpened={onClose}
                  onClose={() => setOpenKey(null)}
                />
              )}
              {!opened && (
                <div className="nova-waiting watch-reading-empty">
                  <img className="watch-nova" src="/nova-lookout.webp" alt="" />
                  <p>Pick a message to read it.</p>
                </div>
              )}
            </div>
          </div>
        ))}
    </div>
  )
}
