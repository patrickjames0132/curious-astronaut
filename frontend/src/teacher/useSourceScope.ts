/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Which library sources an assistant may search, for the 📚 Sources filter
 * under its ask bar (the Library filter until v10.7.0). Shared by both
 * assistants since v8.25.0 (the Knowledge Graph's had no picker at first).
 * Each panel keeps its own choice.
 *
 * **Only the sources the exploration Nova is in holds** (v10.7.0, Patrick):
 * a source is in an exploration by its thread there, as a paper is, and
 * Nova reads nothing else. So the scope is **always sent as a list**, the
 * checked sources, and an empty one (none held, or all unchecked) searches
 * nothing. Until then the default sent no scope, the whole library.
 *
 * Tracked by **exclusion**, so a source added after the reader last touched
 * the filter is searched by default; a removed source's lingering id is
 * inert. The library itself is read live from the store, so the filter
 * appears the moment a source joins.
 *
 * **Per chat, saved with it** (Patrick, 2026-12-24): the exclusions are the
 * chat's `choices.excludedSources` (`store/explorations`' `ChatChoices`).
 * In the view's own state they were forgotten on every switch of view or
 * exploration that remounted it, and on a reload.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useMemo } from 'react'
import { useAppDispatch, useAppSelector } from '../store'
import { chatChoices, chatChoicesSet, explorationSourceIds } from '../store/explorations'
import { loadLibrary, selectLibrary } from '../store/library'

/** No source unchecked: one array, so a selector's answer is stable. */
const NONE: string[] = []

/**
 * Hold an assistant's source scope, over the exploration Nova is in.
 *
 * @param chatId The chat the filter is for: each keeps its own.
 * @returns The exploration's sources (as the library lists them, in the
 *   order they were added), whether the library has loaded, the checked ids,
 *   the scope to send (the checked ids, empty for none), and the filter's
 *   handlers.
 */
export function useSourceScope(chatId: string) {
  const dispatch = useAppDispatch()
  const { sources: library, loaded } = useAppSelector(selectLibrary)
  const held = useAppSelector((state) =>
    explorationSourceIds(state.explorations.byId[state.explorations.activeId]).join('\n'),
  )
  const excluded = useAppSelector(
    (state) => chatChoices(state.explorations, chatId).excludedSources,
  )
  const setExcluded = (update: (previous: string[]) => string[]) => {
    const next = update(excluded ?? NONE)
    dispatch(
      chatChoicesSet({ id: chatId, choices: { excludedSources: next.length ? next : null } }),
    )
  }
  // The first reader fetches; the loaded flag keeps remounts from re-fetching.
  useEffect(() => {
    if (!loaded) dispatch(loadLibrary())
  }, [loaded, dispatch])
  const items = useMemo(
    () =>
      (held ? held.split('\n') : []).flatMap((sourceId) => {
        const source = library.find((each) => each.id === sourceId)
        return source ? [source] : []
      }),
    [held, library],
  )
  const checkedIds = items
    .filter((source) => !excluded?.includes(source.id))
    .map((source) => source.id)
  return {
    items,
    loaded,
    checkedIds,
    scope: checkedIds,
    toggle: (id: string) =>
      setExcluded((previous) =>
        previous.includes(id) ? previous.filter((other) => other !== id) : [...previous, id],
      ),
    selectAll: () => setExcluded(() => []),
    deselectAll: () => setExcluded(() => items.map((source) => source.id)),
  }
}
