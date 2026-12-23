/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The active exploration's threads in two groups (v8.31.0): its
 * Chats and its Papers, each with a ＋, over the shared rail rows.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { useState } from 'react'
import { useAppDispatch, useAppSelector } from '../store'
import {
  deleteThread,
  newDockChat,
  newGeneralChat,
  openThread,
  resummarizeChat,
} from '../store/workspace'
import { threadRenamed, threadSourceId, type ThreadRecord } from '../store/explorations'
import { chatDeletable, dockChatId, isChat } from '../store/chats'
import { requestChatOpen } from '../mentions/spaceChats'
import SessionRow from './SessionRow'
import Fold from '../ui/Fold'

/**
 * One group's header: its name, a caret that folds it, and its ＋.
 *
 * @param props Component props.
 * @param props.name The group's name.
 * @param props.open Whether its rows show.
 * @param props.onToggle Fold or unfold it.
 * @param props.onAdd The ＋.
 * @param props.addLabel The ＋'s tooltip and accessible name.
 * @returns The header row.
 */
function GroupHead({
  name,
  open,
  onToggle,
  onAdd,
  addLabel,
}: {
  name: string
  open: boolean
  onToggle: () => void
  onAdd: () => void
  addLabel: string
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
        {name}
      </button>
      <button
        type="button"
        className="rail-more rail-add"
        onClick={onAdd}
        aria-label={addLabel}
        title={addLabel}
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
 * the Papers ＋ whose `@` is deleted was in Chats all along. Papers shows only
 * once there is one. Each group folds on its caret, easing open and shut
 * (`ui/Fold`).
 *
 * @param explorationId Parent owning these threads.
 * @param onNavigate Close a containing quick-navigation panel after selection.
 * @returns Thread navigation, or nothing for an inactive parent.
 */
export default function ThreadList({
  explorationId,
  onNavigate,
}: {
  explorationId: string
  onNavigate?: () => void
}) {
  const dispatch = useAppDispatch()
  const activeId = useAppSelector((state) => state.explorations.activeId)
  const record = useAppSelector((state) => state.explorations.byId[explorationId])
  const conversations = useAppSelector((state) => state.transcript.byKey)
  const [chatsOpen, setChatsOpen] = useState(true)
  const [papersOpen, setPapersOpen] = useState(true)
  if (activeId !== explorationId || !record) return null
  // A library source's space (v10.0.0, under its row in the rail's
  // Library): its chats talk beside the source, in Nova's panel, as the
  // dock's chat picker does, rather than full screen; its source's own
  // thread is the row itself, not a paper under it.
  const space = record.library
  const chats = record.threads.filter((thread) => !thread.identity)
  const papers = record.threads.filter((thread) => thread.identity && !threadSourceId(thread))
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
      active={thread.id === (space ? dockChatId(record) : record.activeThreadId)}
      working={!!conversations[thread.id]?.running.length}
      onOpen={() => {
        if (space)
          requestChatOpen(
            { id: record.id, name: record.title, sourceId: space.sourceId },
            thread.id,
          )
        else void dispatch(openThread(thread.id))
        onNavigate?.()
      }}
      onRename={(title) => dispatch(threadRenamed({ id: thread.id, title }))}
      onDelete={
        !isChat(thread) || chatDeletable({ byKey: conversations }, record, thread)
          ? () => void dispatch(deleteThread(thread.id))
          : undefined
      }
      onResummarize={thread.identity ? undefined : () => void dispatch(resummarizeChat(thread.id))}
    />
  )
  return (
    <nav className="thread-list" data-tour="rail-threads" aria-label={`Threads in ${record.title}`}>
      <GroupHead
        name="Chats"
        open={chatsOpen}
        onToggle={() => setChatsOpen((open) => !open)}
        onAdd={() => {
          if (space) void dispatch(newDockChat())
          else void dispatch(newGeneralChat())
        }}
        addLabel="Start a new chat"
      />
      <Fold open={chatsOpen}>
        <div className="thread-group">{chats.map((thread) => row(thread))}</div>
      </Fold>
      {papers.length > 0 && (
        <>
          <GroupHead
            name="Papers"
            open={papersOpen}
            onToggle={() => setPapersOpen((open) => !open)}
            onAdd={() => void dispatch(newGeneralChat({ forPaper: true }))}
            addLabel="Find a paper: a chat with @ typed, ready to search"
          />
          <Fold open={papersOpen}>
            <div className="thread-group">{papers.map((thread) => row(thread))}</div>
          </Fold>
        </>
      )}
    </nav>
  )
}
