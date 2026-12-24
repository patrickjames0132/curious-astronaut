/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The tags a chat's questions wear (v9.0.0): where each was asked, `General`
 * or a paper and its tool, as a link back there (`store/chats`), on the one
 * assistant's turns (`teacher/Teacher`), full screen or docked. A bridge
 * question, about several papers at once, wears General (`shownPlace`): the
 * papers it is about are cited in its answer.
 *
 * **Every question wears one** (Patrick, 2026-10-30). Until then tags waited
 * for a chat to cross views, on the reading that a `General` on every bubble
 * of an all-General chat would say nothing; but a chat's first question
 * asked beside a paper then tagged every question at once, earlier ones
 * included, and until it came none said where it was asked.
 *
 * **A tag clicked keeps its place** (Patrick). Going there opens another
 * view, which remounts the panel (it is keyed on the workspace epoch), and a
 * fresh panel follows the bottom of its chat; so the click leaves the
 * question it was on as an anchor (`takeTurnAnchor`), which the panel
 * scrolls back into view instead.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback } from 'react'
import type { ChatMsg } from '../api'
import { useAppDispatch, useAppSelector } from '../store'
import { placePhrase, shownPlace, tagLabel, tagReopening, tagThread } from '../store/chats'
import { selectLibrary } from '../store/library'
import { openTag } from '../store/workspace'

/** The question whose tag was just clicked, for the panel to keep in view. */
let anchor: { chatKey: string; index: number; at: number } | null = null
/** How long an anchor waits for the panel, ms: a tag that goes nowhere new
 *  remounts nothing, and a stale anchor must not move the chat later. */
const ANCHOR_LIFE = 3000

/**
 * Leave a turn to keep in view when the panel next shows its chat: a tag, or
 * an answer's link to another view (v9.0.0), clicked just before going there.
 *
 * @param chatKey The chat.
 * @param index The turn's index in it.
 */
export function anchorTurn(chatKey: string, index: number): void {
  anchor = { chatKey, index, at: Date.now() }
}

/**
 * Take the question a tag click left to keep in view, once.
 *
 * @param chatKey The chat on screen; an anchor in another is left alone.
 * @returns Its index in the chat, or null when there is none.
 */
export function takeTurnAnchor(chatKey: string): number | null {
  if (!anchor || anchor.chatKey !== chatKey) return null
  const { index, at } = anchor
  anchor = null
  return Date.now() - at < ANCHOR_LIFE ? index : null
}

/** What a question's bubble shows of its tag (`ChatMessage`'s props). */
export interface TurnTagProps {
  tagLabel?: string
  /** The tag's tooltip: where it was asked, and where a click goes. */
  tagHint?: string
  onTagOpen?: () => void
}

/**
 * The tag props for each turn of a chat.
 *
 * @param chatKey The chat's key: where a General tag leads.
 * @param fullScreen The chat is shown full screen, where a General tag
 *   leads, so there it goes nowhere.
 * @param onLeave Told before a tag is followed away (the full-screen chat
 *   keeps itself in view, `keepChatInView`).
 * @returns For a turn and its index, its tag's label and where a click goes;
 *   nothing for an answer.
 */
export function useTurnTags(
  chatKey: string,
  fullScreen: boolean,
  onLeave?: () => void,
): (message: ChatMsg, index: number) => TurnTagProps {
  const dispatch = useAppDispatch()
  const record = useAppSelector((state) => state.explorations.byId[state.explorations.activeId])
  // Absent in a store without the library (a test's): read as not loaded.
  const library = useAppSelector(selectLibrary) as ReturnType<typeof selectLibrary> | undefined
  return useCallback(
    (message: ChatMsg, index: number) => {
      if (message.role !== 'user') return {}
      const tag = shownPlace(message.tag)
      const go = (target: typeof tag) => () => {
        onLeave?.()
        anchorTurn(chatKey, index)
        void dispatch(openTag({ tag: target, chatId: chatKey }))
      }
      const label = tagLabel(record, tag)
      // The tooltip says where it was asked, then where a click goes, in
      // words rather than the label again (Patrick, 2026-10-30).
      if (!tag)
        return fullScreen
          ? { tagLabel: label, tagHint: 'Asked as a general question.' }
          : {
              tagLabel: label,
              tagHint: 'Asked as a general question. Click to open this chat full screen.',
              onTagOpen: go(tag),
            }
      const asked = `Asked about ${placePhrase(record, tag)}.`
      // A Skylab question names a file, not a paper (v9.21.0): a click opens
      // Skylab at it.
      if (tag.tool === 'skylab')
        return { tagLabel: label, tagHint: `${asked} Click to open it there.`, onTagOpen: go(tag) }
      // A library question (v9.31.0) names a source: a click opens it again,
      // on the view it was asked in. Taken out of this exploration since, the
      // click adds it back, and the tooltip says so (v10.12.0, Patrick: it
      // used to add it back without a word). Gone from the library, it keeps
      // its label but goes nowhere.
      if (tag.tool === 'library') {
        const known = !library?.loaded || library.sources.some((each) => each.id === tag.sourceId)
        if (!known)
          return { tagLabel: label, tagHint: `${asked} That source has since been deleted.` }
        if (!tagThread(record, tag))
          return {
            tagLabel: label,
            tagHint: `${asked} It's no longer in this exploration: click to add it back and open it there.`,
            onTagOpen: go(tag),
          }
        return { tagLabel: label, tagHint: `${asked} Click to open it there.`, onTagOpen: go(tag) }
      }
      // A paper deleted since: its tag finds the paper opened again, by its
      // keys (v10.12.0, `tagThread`), and else a click opens it here again by
      // the id it stamped (`tagReopening`). A tag from before keys names no
      // paper, and goes nowhere.
      if (!tagThread(record, tag))
        return tagReopening(tag)
          ? {
              tagLabel: label,
              tagHint: `${asked} It's no longer in this exploration: click to open it here again.`,
              onTagOpen: go(tag),
            }
          : { tagLabel: label, tagHint: `${asked} That paper has since been deleted.` }
      return { tagLabel: label, tagHint: `${asked} Click to go there.`, onTagOpen: go(tag) }
    },
    [chatKey, fullScreen, dispatch, record, library, onLeave],
  )
}
