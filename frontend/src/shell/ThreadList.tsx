/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The active exploration's threads in groups (v8.31.0): its
 * Chats, its Papers and (v10.7.0) its Sources, each with a ＋ and its mark,
 * over the shared rail rows.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { useState } from 'react'
import { useAppDispatch, useAppSelector } from '../store'
import { deleteThread, newGeneralChat, openThread, resummarizeChat } from '../store/workspace'
import {
  dockChatSet,
  sourceLeft,
  threadRenamed,
  threadSourceId,
  type ThreadRecord,
} from '../store/explorations'
import { chatDeletable, isChat } from '../store/chats'
import { needsExtra, useExtraReady } from '../setup/readiness'
import { requestLibrary, requestSourceClose, requestSourceHome } from '../library/sourceRequest'
import { isPinned, togglePin, usePins } from '../watch/useWatch'
import SessionRow from './SessionRow'
import ActivityStatus from './ActivityStatus'
import { chatWorking, useActivity, type Activity } from './activity'
import { useBusyKeys } from '../tools/busy'
import Fold from '../ui/Fold'

/**
 * One group's header: its name, a caret that folds it, and its ＋.
 *
 * @param props Component props.
 * @param props.name The group's name.
 * @param props.glyph Its mark, before the name (v10.7.0).
 * @param props.open Whether its rows show.
 * @param props.onToggle Fold or unfold it.
 * @param props.onAdd The ＋.
 * @param props.addLabel The ＋'s tooltip and accessible name.
 * @param props.locked Why its ＋ can't be used, when it can't: greyed, saying so.
 * @param props.activities What its rows are doing, given while they're folded away.
 * @returns The header row.
 */
function GroupHead({
  name,
  glyph,
  open,
  onToggle,
  onAdd,
  addLabel,
  locked,
  activities = [],
}: {
  name: string
  glyph: string
  open: boolean
  onToggle: () => void
  onAdd: () => void
  addLabel: string
  locked?: string
  activities?: Activity[]
}) {
  return (
    <div className="thread-group-head">
      <button
        type="button"
        className="thread-group-toggle"
        aria-expanded={open}
        aria-label={`${open ? 'Collapse' : 'Expand'} ${name}`}
        onClick={onToggle}
      >
        <svg
          viewBox="0 0 16 16"
          aria-hidden="true"
          style={{ transform: open ? 'rotate(90deg)' : undefined }}
        >
          <path d="m6 3 5 5-5 5" />
        </svg>
        {/* Still, the rail's top-level marks' style (Patrick: none of them
            animate). */}
        <span className="thread-group-glyph" aria-hidden="true">
          {glyph}
        </span>
        {name}
        <ActivityStatus activities={activities} label={name} />
      </button>
      <button
        type="button"
        className={`rail-more rail-add${locked ? ' is-locked' : ''}`}
        // `aria-disabled`, not `disabled`, so the tooltip still shows on hover.
        aria-disabled={locked ? true : undefined}
        onClick={() => {
          if (!locked) onAdd()
        }}
        aria-label={addLabel}
        title={locked ?? addLabel}
      >
        ＋
      </button>
    </div>
  )
}

/** Show only the active exploration's children, grouped, using the shared rail controls.
 *
 * **Chats, then Papers** (Patrick, v8.31.0). Once an exploration could hold
 * several chats, a flat list mixing them with paper threads stopped saying
 * which row was which. A thread's group is what it *is* — no paper, a chat;
 * a paper, a paper thread — never what was typed in it, so a chat opened by
 * the Papers ＋ whose `@` is deleted was in Chats all along. Each group folds
 * on its caret, easing open and shut (`ui/Fold`).
 *
 * **All three groups always show**, empty or not (Patrick, 2026-12-29): each
 * heading's ＋ is the way to add the first one. Papers used to wait for a
 * paper, and Sources for the `sources` extra.
 *
 * **Then Sources** (v10.7.0, Patrick): the library sources the exploration
 * holds, a thread each, as a paper is. Its ＋ opens the Library modal,
 * picking for this exploration; without the `sources` extra it is greyed,
 * its tooltip saying what to install. A source's row opens its home in front of the
 * shell, which no chat row is lit behind; a chat's row puts the source away.
 * Its ⋮ takes it out of this exploration, the library keeping it.
 *
 * @param explorationId Parent owning these threads.
 * @param onNavigate Close a containing quick-navigation panel after selection.
 * @param sourceOnScreenId The library source in front of the shell, if any.
 * @returns Thread navigation, or nothing for an inactive parent.
 */
export default function ThreadList({
  explorationId,
  onNavigate,
  sourceOnScreenId = null,
}: {
  explorationId: string
  onNavigate?: () => void
  sourceOnScreenId?: string | null
}) {
  const dispatch = useAppDispatch()
  const activeId = useAppSelector((state) => state.explorations.activeId)
  const record = useAppSelector((state) => state.explorations.byId[explorationId])
  const conversations = useAppSelector((state) => state.transcript.byKey)
  const library = useAppSelector((state) => state.library.sources)
  const libraryReady = useExtraReady('sources')
  const [chatsOpen, setChatsOpen] = useState(true)
  const [papersOpen, setPapersOpen] = useState(true)
  const [sourcesOpen, setSourcesOpen] = useState(true)
  // Pinned for Sentinel (v10.19.0): papers, not chats or sources (not yet).
  const pins = usePins()
  const activityOf = useActivity()
  // A visual still drawing in a chat keeps its dots going.
  const drawing = useBusyKeys('chat-visual:')
  // A pinned exploration covers everything in it: greyed pins below.
  const wholePinned = isPinned(pins, {
    exploration_id: explorationId,
    kind: 'exploration',
    ref: '',
  })
  if (activeId !== explorationId || !record) return null
  const chats = record.threads.filter((thread) => !thread.identity)
  const papers = record.threads.filter((thread) => thread.identity && !threadSourceId(thread))
  const sources = record.threads.filter((thread) => threadSourceId(thread))
  const sourceInFront = sourceOnScreenId !== null
  /**
   * One thread's row.
   *
   * A paper's row always offers Delete; a chat's does while another chat
   * remains, or once the last one holds a conversation, whose Delete starts
   * it over as a `New chat` (v9.3.0, `chatDeletable`).
   *
   * @param thread The thread.
   * @returns The row.
   */
  const row = (thread: ThreadRecord) => (
    <SessionRow
      key={thread.id}
      session={{ name: thread.title }}
      active={thread.id === record.activeThreadId && !sourceInFront}
      working={chatWorking(conversations[thread.id], drawing)}
      activities={activityOf([thread])}
      onOpen={() => {
        // The source steps aside even when this chat is already the one
        // underneath, which no thread change would say; Nova's panel is
        // pointed at it first, or the source closing would put back the
        // chat the panel had last (`App`'s in-front effect).
        if (sourceInFront) {
          if (isChat(thread)) dispatch(dockChatSet(thread.id))
          requestSourceClose()
        }
        void dispatch(openThread(thread.id))
        onNavigate?.()
      }}
      onRename={(title) => dispatch(threadRenamed({ id: thread.id, title }))}
      onDelete={
        !isChat(thread) || chatDeletable({ byKey: conversations }, record, thread)
          ? () => void dispatch(deleteThread(thread.id))
          : undefined
      }
      onResummarize={thread.identity ? undefined : () => void dispatch(resummarizeChat(thread.id))}
      {...(thread.identity
        ? {
            pinned: isPinned(pins, { exploration_id: record.id, kind: 'paper', ref: thread.id }),
            pinInherited: wholePinned,
            onPin: () =>
              togglePin({ exploration_id: record.id, kind: 'paper', ref: thread.id }, wholePinned),
          }
        : {})}
    />
  )
  /**
   * A library source's row: a PDF opens on its home, a web page (which has
   * no home here yet, v9.102.0) in the browser.
   *
   * @param thread The source's thread.
   * @returns The row.
   */
  const sourceRow = (thread: ThreadRecord) => {
    const sourceId = threadSourceId(thread)!
    const source = library.find((each) => each.id === sourceId)
    const title = source?.title ?? thread.title
    return (
      <SessionRow
        key={thread.id}
        session={{ name: title }}
        active={sourceId === sourceOnScreenId}
        activities={activityOf([thread])}
        tooltip={
          source?.kind === 'url'
            ? `${title}\nOpen the page in your browser (a web page has no home here yet)`
            : `${title}\nOpen its home: read it, with Nova beside it`
        }
        onOpen={() => {
          if (source?.kind === 'url' && source.origin)
            window.open(source.origin, '_blank', 'noopener')
          else requestSourceHome(sourceId)
          onNavigate?.()
        }}
        menu={[
          {
            label: '✕ Remove',
            title:
              'Take it out of this exploration: Nova stops searching it here. It stays in your library, and in any other exploration holding it.',
            onSelect: () => dispatch(sourceLeft({ explorationId: record.id, sourceId })),
            danger: true,
          },
        ]}
      />
    )
  }
  return (
    <nav className="thread-list" data-tour="rail-threads" aria-label={`Threads in ${record.title}`}>
      <GroupHead
        name="Chats"
        glyph="💬"
        open={chatsOpen}
        onToggle={() => setChatsOpen((open) => !open)}
        onAdd={() => {
          requestSourceClose()
          void dispatch(newGeneralChat())
        }}
        addLabel="Start a new chat"
      />
      <Fold open={chatsOpen}>
        <div className="thread-group">{chats.map((thread) => row(thread))}</div>
      </Fold>
      {/* Empty, a heading's ＋ says enough (Patrick). */}
      <GroupHead
        name="Papers"
        glyph="📄"
        open={papersOpen}
        onToggle={() => setPapersOpen((open) => !open)}
        onAdd={() => void dispatch(newGeneralChat({ forPaper: true }))}
        addLabel="Find a paper: a chat with @ typed, ready to search"
        activities={papersOpen ? [] : activityOf(papers)}
      />
      <Fold open={papersOpen}>
        <div className="thread-group">{papers.map((thread) => row(thread))}</div>
      </Fold>
      <GroupHead
        name="Sources"
        glyph="📚"
        open={sourcesOpen}
        onToggle={() => setSourcesOpen((open) => !open)}
        onAdd={() => {
          requestLibrary(true)
          onNavigate?.()
        }}
        addLabel="Add a source: a book, PDF or web page from your library, or a new one"
        locked={libraryReady ? undefined : needsExtra('sources', 'Your library')}
        activities={sourcesOpen ? [] : activityOf(sources)}
      />
      <Fold open={sourcesOpen}>
        {/* Without the extra a source can't be opened: the heading alone. */}
        <div className="thread-group">
          {libraryReady && sources.map((thread) => sourceRow(thread))}
        </div>
      </Fold>
    </nav>
  )
}
