/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Whether the place a question was asked is still there to ask it in
 * (2026-12-29, Patrick): an edited question goes back to its tag's view, and
 * one whose view has gone is asked where the reader is instead, taking a new
 * tag. Gone means no longer in this exploration (a paper or source taken
 * out, a course never built on it), or in Skylab a file that can't be read.
 *
 * Unlike a click on the tag (`workspace.openTag`), an edit never brings a
 * paper or a source back: the click says it will, an edit doesn't.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { readSkylabNote, type TurnTag } from '../api'
import { documentRef } from '../reader/askReader'
import { paperTag, tagThread } from '../store/chats'
import type { ExplorationRecord } from '../store/explorations'

/**
 * Find a tag's place as it stands now.
 *
 * @param record The exploration on screen.
 * @param tag The tag; undefined for General, which is always there.
 * @returns The place, its tag naming the paper's thread of today (it may
 *   have been opened again since), or null when it has gone.
 */
export async function tagPlace(
  record: Pick<ExplorationRecord, 'threads'> | undefined,
  tag: TurnTag | undefined,
): Promise<{ tag: TurnTag | undefined } | null> {
  if (!tag) return { tag }
  if (tag.tool === 'skylab') {
    if (!tag.path) return null
    try {
      await readSkylabNote(tag.path)
      return { tag }
    } catch {
      return null
    }
  }
  if (tag.tool === 'across') {
    const held = new Set(record?.threads.map((thread) => thread.id))
    return (tag.papers ?? [tag]).every((paper) => held.has(paper.threadId)) ? { tag } : null
  }
  const thread = tagThread(record, tag)
  if (!thread) return null
  const tool =
    tag.tool === 'library' ? (tag.sourceTool === 'knowledge' ? 'knowledge' : 'reader') : tag.tool
  if (tool === 'knowledge' && !thread.knowledge) return null
  if (tool === 'reader' && !documentRef(thread)) return null
  return { tag: paperTag(thread, tool) }
}
