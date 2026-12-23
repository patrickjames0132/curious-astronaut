/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Exploration navigation and serialized autosaves across background threads.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { useCallback, useEffect, useRef } from 'react'
import { fetchLibrarySpace, getSession, saveSession, titleForConversation } from '../api'
import { useAppDispatch, useAppSelector, useAppStore } from '../store'
import {
  awaitsTitle,
  explorationLoaded,
  explorationOpened,
  explorationRemoved,
  explorationRenamed,
  legacyTitled,
  newExploration,
  newLibrarySpace,
  threadRenamed,
  threadSummarized,
  threadSourceId,
  threadTool,
} from '../store/explorations'
import type { ExplorationRecord, ThreadRecord } from '../store/explorations'
import { explorationBody, migrateExploration } from '../store/threadPersistence'
import { loadGraph, errorSet, discoveryMerged } from '../store/workspace'
import { conversationHistory } from '../teacher/history'
import { conversationDropped, pendingDiscoveriesDrained } from '../store/transcript'
import { chatTurns, isChat } from '../store/chats'
import { splitAttached } from '../mentions/attachments'
import { ExplorationWrites } from './saveQueue'
import { useSessions } from './useSessions'

/** Own exploration navigation, keeping writes ordered per parent record.
 * @returns Exploration list and navigation actions for the shell.
 */
export function useExplorations() {
  const store = useAppStore()
  const dispatch = useAppDispatch()
  const records = useAppSelector((state) => state.explorations)
  const transcript = useAppSelector((state) => state.transcript)
  const workspace = useAppSelector((state) => state.workspace)
  const { sessions, refresh, remove: removeRow, rename: renameRow } = useSessions()
  const baselines = useRef(new Map<string, string>())
  const writes = useRef<ExplorationWrites | null>(null)
  writes.current ??= new ExplorationWrites((body, unloading) =>
    saveSession(body, { keepalive: unloading }),
  )
  const naming = useRef(new Set<string>())
  const navigation = useRef(0)
  const summaryAttempts = useRef(new Map<string, string>())
  const contentBaselines = useRef(new Map<string, string>())

  useEffect(() => {
    for (const body of writes.current!.recover()) {
      void writes
        .current!.enqueue(body)
        .then(() => refresh())
        .catch(() => {})
    }
  }, [refresh])

  const flush = useCallback(
    (unloading = false) => {
      const state = store.getState()
      for (const record of Object.values(state.explorations.byId)) {
        let body = explorationBody(state, record)
        if (
          !body.exploration?.threads.some(
            (thread) => thread.data.chat.length || (thread.identity && !threadSourceId(thread)),
          ) &&
          record.revision === 0 &&
          !baselines.current.has(record.id)
        )
          continue
        const content = JSON.stringify([
          record.revision,
          body.exploration?.threads.map((thread) => [
            thread.id,
            thread.data.chat,
            thread.data.discovered_nodes,
            thread.data.discovered_edges,
            thread.data.selectedNodeIds,
          ]),
        ])
        if (contentBaselines.current.get(record.id) === content) continue
        contentBaselines.current.set(record.id, content)
        const serialized = JSON.stringify(body)
        if (baselines.current.get(record.id) === serialized) continue
        baselines.current.set(record.id, serialized)
        // Naming is independent of saving: a slow model must never hold the
        // only copy of a completed answer in a pending Promise.
        if (body.name === 'Untitled exploration') {
          const turns = body.exploration!.threads.flatMap((thread) => thread.data.chat)
          const first =
            turns.find((turn) => turn.role === 'user')?.text ||
            record.threads.find((thread) => thread.identity)?.title ||
            'Untitled exploration'
          body = { ...body, name: first.slice(0, 80) }
          if (!unloading && !naming.current.has(record.id)) {
            naming.current.add(record.id)
            void titleForConversation(turns.slice(0, 4).map((turn) => turn.text))
              .then((title) => {
                if (
                  store.getState().explorations.byId[record.id]?.title === 'Untitled exploration'
                ) {
                  dispatch(
                    explorationRenamed({ id: record.id, title: title || first.slice(0, 80) }),
                  )
                }
              })
              .catch(() => {})
          }
        }
        void writes
          .current!.enqueue(body, unloading)
          .then(() => refresh())
          .catch(() => {
            baselines.current.delete(record.id)
            contentBaselines.current.delete(record.id)
          })
      }
    },
    [refresh, dispatch, store],
  )

  useEffect(() => {
    const timer = window.setTimeout(() => flush(), 1500)
    return () => window.clearTimeout(timer)
  }, [
    records,
    transcript,
    workspace.graph,
    workspace.discoveredNodes,
    workspace.layout,
    workspace.selectedNodeIds,
    flush,
  ])
  // Name each new chat from its first question (v8.31.0), once its first
  // answer (or search) has landed: the same titler an exploration's first save
  // uses, falling back to the question itself. One try per chat, and only
  // while it still wears `New chat`, so a reader's own rename always wins.
  // An old exploration's `General` is named the same way (v9.3.0), but only
  // after an exchange in this sitting: naming it on opening would rewrite a
  // save nobody touched. An answer has to land past its turns when first seen.
  const titling = useRef(new Set<string>())
  const legacyTurns = useRef(new Map<string, number>())
  useEffect(() => {
    const placeholder = (thread: ThreadRecord) => awaitsTitle(thread) || legacyTitled(thread)
    for (const record of Object.values(records.byId)) {
      for (const thread of record.threads) {
        if (!placeholder(thread) || titling.current.has(thread.id)) continue
        const turns = chatTurns(transcript, thread)
        if (legacyTitled(thread)) {
          const seen = legacyTurns.current.get(thread.id)
          if (seen === undefined) legacyTurns.current.set(thread.id, turns.length)
          const answered = turns
            .slice(seen ?? turns.length)
            .some((turn) => turn.role === 'assistant' && turn.text)
          if (!answered) continue
        }
        // Answered and settled: a search writes its list while it runs, and a
        // title read off half a list would name the wrong thing.
        if (!turns.some((turn) => turn.role === 'assistant' && turn.text)) continue
        if (transcript.byKey[thread.id]?.running.length) continue
        titling.current.add(thread.id)
        const question = turns.find((turn) => turn.role === 'user')
        // The question as typed, without the `@` attachments line.
        const fallback = question
          ? splitAttached(question.text).body.split('\n')[0].slice(0, 60)
          : ''
        void titleForConversation(turns.slice(0, 4).map((turn) => turn.text))
          .catch(() => null)
          .then((title) => {
            const now = Object.values(store.getState().explorations.byId)
              .flatMap((item) => item.threads)
              .find((item) => item.id === thread.id)
            const name = title || fallback
            if (name && now && placeholder(now))
              dispatch(threadRenamed({ id: thread.id, title: name }))
          })
      }
    }
  }, [records, transcript, dispatch, store])

  useEffect(() => {
    const hide = () => flush(true)
    const visibility = () => {
      if (document.visibilityState === 'hidden') hide()
    }
    window.addEventListener('pagehide', hide)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('pagehide', hide)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [flush])

  // Each chat keeps a rolling summary for the sibling index, refreshed once
  // it settles (`store/chats`; papers hold no chat since v9.0.0).
  useEffect(() => {
    for (const record of Object.values(records.byId))
      for (const thread of record.threads.filter(isChat)) {
        const key = thread.id
        const conversation = transcript.byKey[key]
        if (!conversation?.chat.length) {
          summaryAttempts.current.delete(key)
          continue
        }
        if (conversation.running.length) continue
        const through = conversation.chat.length
        if (
          (thread.summarizedThrough ?? 0) >= through ||
          summaryAttempts.current.get(key) === JSON.stringify(conversation.chat)
        )
          continue
        summaryAttempts.current.set(key, JSON.stringify(conversation.chat))
        const turns = conversationHistory(conversation.chat).map(
          (turn) => `${turn.role}: ${turn.content}`,
        )
        if (!turns.length) continue
        void fetch('/api/sessions/summary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ previous: thread.summary ?? '', turns }),
        })
          .then((response) => (response.ok ? response.json() : null))
          .then((result: { summary?: string } | null) => {
            if (
              result?.summary &&
              store.getState().transcript.byKey[key]?.chat === conversation.chat
            ) {
              dispatch(
                threadSummarized({
                  explorationId: record.id,
                  id: thread.id,
                  summary: result.summary,
                  through,
                }),
              )
            }
          })
          .catch(() => {})
      }
  }, [records, transcript, dispatch, store])

  /**
   * Note a record just read from its save as already saved, so the next
   * flush doesn't write it straight back, nor summarize its chats again.
   *
   * @param record The record, as read.
   */
  const seedBaselines = useCallback(
    (record: ExplorationRecord) => {
      const body = explorationBody(store.getState(), record)
      baselines.current.set(record.id, JSON.stringify(body))
      contentBaselines.current.set(
        record.id,
        JSON.stringify([
          record.revision,
          body.exploration?.threads.map((thread) => [
            thread.id,
            thread.data.chat,
            thread.data.discovered_nodes,
            thread.data.discovered_edges,
            thread.data.selectedNodeIds,
          ]),
        ]),
      )
      for (const thread of record.threads)
        summaryAttempts.current.set(thread.id, JSON.stringify(thread.data.chat))
    },
    [store],
  )
  const open = useCallback(
    async (id: string) => {
      if (store.getState().explorations.activeId === id) return
      try {
        flush()
        const request = ++navigation.current
        const state = store.getState()
        const existing = state.explorations.byId[id]
        if (!existing) await writes.current!.idle(id)
        const record = existing ?? migrateExploration(await getSession(id))
        if (request !== navigation.current) return
        // Park the active canvas before replacing the parent exploration.
        const latest = store.getState()
        const current = latest.explorations.byId[latest.explorations.activeId]
        const parked = {
          ...current,
          threads: current.threads.map((thread) =>
            thread.id === latest.transcript.activeKey
              ? { ...thread, workspace: latest.workspace }
              : thread,
          ),
        }
        dispatch(explorationOpened(parked))
        dispatch(explorationOpened(record))
        if (!existing) seedBaselines(record)
        const thread = record.threads.find((item) => item.id === record.activeThreadId)!
        const pending = store.getState().transcript.byKey[thread.id]?.pendingDiscoveries
        if (pending?.nodes.length && store.getState().workspace.graph) {
          dispatch(discoveryMerged(pending))
          dispatch(pendingDiscoveriesDrained(thread.id))
        }
        // A paper thread saved on its cards reopens there, unbuilt.
        if (threadTool(thread) === 'graph' && !thread.workspace?.graph && thread.data.graph_ref) {
          await dispatch(
            loadGraph({ seed: thread.data.graph_ref.seed_ref, provider: thread.data.provider }),
          )
        }
      } catch (error) {
        dispatch(errorSet(error instanceof Error ? error.message : 'Could not open exploration'))
      }
    },
    [dispatch, flush, seedBaselines, store],
  )
  /**
   * Leave the active exploration for one not saved yet: park its canvas,
   * then open the new one.
   *
   * @param record The new exploration.
   */
  const openUnsaved = useCallback(
    (record: ExplorationRecord) => {
      flush()
      ++navigation.current
      const state = store.getState()
      const current = state.explorations.byId[state.explorations.activeId]
      dispatch(
        explorationOpened({
          ...current,
          threads: current.threads.map((thread) =>
            thread.id === state.transcript.activeKey
              ? { ...thread, workspace: state.workspace }
              : thread,
          ),
        }),
      )
      dispatch(explorationOpened(record))
    },
    [dispatch, flush, store],
  )
  const create = useCallback(() => openUnsaved(newExploration()), [openUnsaved])

  // A library source's space (v9.31.0): its chats, and since 2026-12-22 its
  // source thread (the source's home and Reader). Opened as the active
  // exploration when Nova moves into it, so Nova's dock, its chat picker and
  // `@` work there as anywhere; closing the source goes back to the
  // exploration it was opened from.
  const spaceReturn = useRef<string | null>(null)
  /**
   * Open a library source's space: the one in memory, else its save, else
   * a new one (saved with its first question).
   *
   * @param source The source: its id and title.
   */
  /**
   * Hold a library source's space in memory without moving into it
   * (2026-12-22): the one there, else its save, else a new one (saved once
   * it has something in it). The source's home works on the space's source
   * thread, and is shown beside whichever exploration Nova is in.
   *
   * @param source The source: its id and title.
   * @returns The space's id.
   */
  const loadSpace = useCallback(
    async (source: { id: string; title: string }): Promise<string> => {
      const inMemory = () =>
        Object.values(store.getState().explorations.byId).find(
          (record) => record.library?.sourceId === source.id,
        )
      const known = inMemory()
      if (known) return known.id
      const saved = await fetchLibrarySpace(source.id)
      if (saved) await writes.current!.idle(saved)
      const record = saved ? migrateExploration(await getSession(saved)) : newLibrarySpace(source)
      // Loaded meanwhile by another ask for it: that one stands.
      const raced = inMemory()
      if (raced) return raced.id
      if (saved) seedBaselines(record)
      dispatch(explorationLoaded(record))
      return record.id
    },
    [dispatch, seedBaselines, store],
  )
  const openSpace = useCallback(
    async (source: { id: string; title: string }) => {
      const state = store.getState()
      const active = state.explorations.byId[state.explorations.activeId]
      if (active?.library?.sourceId === source.id) return
      if (!active?.library) spaceReturn.current = state.explorations.activeId
      try {
        await open(await loadSpace(source))
      } catch (error) {
        dispatch(errorSet(error instanceof Error ? error.message : 'Could not open the source'))
      }
    },
    [dispatch, loadSpace, open, store],
  )
  /** Leave a space for the exploration it was opened from (a new one, should
   *  that have been deleted since). */
  const closeSpace = useCallback(async () => {
    const back = spaceReturn.current
    spaceReturn.current = null
    const state = store.getState()
    const known = back && (state.explorations.byId[back] || sessions.some((row) => row.id === back))
    if (known) await open(back)
    else create()
  }, [create, open, sessions, store])
  /**
   * Forget a removed source's space (the server deletes its save with the
   * source), leaving it first when it's open.
   *
   * @param sourceId The removed source's id.
   */
  const dropSpace = useCallback(
    async (sourceId: string) => {
      const state = store.getState()
      const spaces = Object.values(state.explorations.byId).filter(
        (record) => record.library?.sourceId === sourceId,
      )
      if (spaces.some((record) => record.id === state.explorations.activeId)) await closeSpace()
      for (const record of spaces) {
        dispatch(explorationRemoved(record.id))
        for (const thread of record.threads) dispatch(conversationDropped(thread.id))
        await writes.current!.remove(record.id)
      }
    },
    [closeSpace, dispatch, store],
  )
  const remove = useCallback(
    async (id: string) => {
      const state = store.getState()
      const record = state.explorations.byId[id]
      dispatch(explorationRemoved(id))
      for (const thread of record?.threads ?? []) dispatch(conversationDropped(thread.id))
      if (state.explorations.activeId === id) dispatch(explorationOpened(newExploration()))
      await writes.current!.remove(id)
      await removeRow(id)
    },
    [removeRow, dispatch, store],
  )
  const rename = useCallback(
    async (id: string, title: string) => {
      dispatch(explorationRenamed({ id, title }))
      await writes.current!.idle(id)
      await renameRow(id, title)
    },
    [renameRow, dispatch],
  )
  /**
   * Name an exploration again from what it holds now (v8.16.0). The first-save
   * title only sees the opening turns, so it goes stale as an exploration
   * wanders. This one sends the papers opened and every question asked, in
   * thread order (the route keeps the head of it). An exploration that isn't
   * loaded is read from its save. A null title leaves the name alone.
   * @param id The exploration to rename.
   * @returns The new title, or null when none could be written.
   */
  const resummarize = useCallback(
    async (id: string) => {
      const state = store.getState()
      const loaded = state.explorations.byId[id]
      const threads = loaded
        ? (explorationBody(state, loaded).exploration?.threads ?? [])
        : migrateExploration(await getSession(id)).threads
      const papers = threads
        .filter((thread) => thread.identity && !threadSourceId(thread))
        .map((thread) => thread.title)
      const questions = threads
        .flatMap((thread) => thread.data.chat)
        .filter((turn) => turn.role === 'user')
        .map((turn) => turn.text)
      const title = await titleForConversation([
        ...(papers.length ? [`Papers opened: ${papers.join('; ')}`] : []),
        ...questions,
      ])
      if (title) await rename(id, title)
      return title
    },
    [rename, store],
  )
  // Still answering, split by where it shows: an exploration's in the rail
  // (its row's dots, the folded 🔭's sparkles), a library space's on the
  // Library heading and, since v10.0.0, its source's row (Patrick,
  // 2026-12-17; spaces aren't Explorations rows).
  const answering = Object.values(records.byId).filter((record) =>
    record.threads.some((thread) => transcript.byKey[thread.id]?.running.length),
  )
  const working = answering.filter((record) => !record.library).map((record) => record.id)
  const libraryAnswering = answering.some((record) => !!record.library)
  // Which sources, for their rows in the rail's Library (v10.0.0).
  const answeringSources = answering.flatMap((record) =>
    record.library ? [record.library.sourceId] : [],
  )
  return {
    sessions,
    activeId: records.activeId,
    open,
    create,
    remove,
    rename,
    resummarize,
    working,
    libraryAnswering,
    answeringSources,
    loadSpace,
    openSpace,
    closeSpace,
    dropSpace,
  }
}
