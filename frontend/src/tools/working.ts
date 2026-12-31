/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description:
 * A tool at work, in words (v10.31.0): the word and colour each tool goes by
 * on the rail, the prefix its work registers under in `tools/busy`, and the
 * finer words its card's pill uses. The card home and the rail read the same
 * table, so a paper's row and its card always agree.
 *
 * **One word per card on the rail** (Patrick): Drawing and Briefing happen in
 * more than one card, so they'd say what without saying where. They're the
 * pill's, on the card they're happening in.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { documentRef } from '../reader/askReader'
import type { ThreadRecord, ThreadTool } from '../store/explorations'
import type { TurningWord } from '../ui/TurningWords'

/** A tool with a card. */
export type CardTool = Exclude<ThreadTool, 'cards'>

/** What a tool is called while it works. */
interface Working {
  word: string
  /** Its card's colour (`tools.css`'s `--card-accent`). */
  ink: string
  /** What it means, for a tooltip. */
  detail: string
  /** Finer words for its pill, by what follows its prefix in a busy key;
   *  any other key is the tool's own word. */
  finer?: { starts: string; word: string }[]
}

/** Every tool at work, in the cards' order. */
export const WORKING: Record<CardTool, Working> = {
  graph: { word: 'Building', ink: '--accent', detail: 'Building the Citation Graph' },
  knowledge: {
    word: 'Teaching',
    ink: '--seed-ref',
    detail: 'Writing the Knowledge Graph',
    finer: [{ starts: 'visual:', word: 'Drawing' }],
  },
  reader: { word: 'Reading', ink: '--reader-ink', detail: 'Opening it for the Reader' },
  reviews: {
    word: 'Reviewing',
    ink: '--criticisms-ink',
    detail: 'Gathering criticisms',
    finer: [{ starts: 'briefing', word: 'Briefing' }],
  },
  frontier: {
    word: 'Looking',
    ink: '--frontier-ink',
    detail: 'Looking at the Frontier',
    finer: [{ starts: 'briefing:', word: 'Briefing' }],
  },
}

/**
 * Where a thread's tools register their work in `tools/busy`. The Knowledge
 * Graph's is the thread's own; Criticisms and Frontier go by the paper's id,
 * the one they fetch for; the Reader by the ref it reads by. The graph's
 * build isn't here: its card reads the workspace's `loading`, and the rail
 * `graph:<thread id>:` as well (`store/workspace`'s `loadGraph`).
 *
 * @param thread The paper's or source's thread.
 * @returns Each tool's key prefix, or null when it has none.
 */
export function busyPrefixes(
  thread: ThreadRecord,
): Record<Exclude<CardTool, 'graph'>, string | null> {
  const paperId = thread.paper?.id ?? thread.data.graph_ref?.seed.id
  const readRef = documentRef(thread)
  return {
    knowledge: `knowledge:${thread.id}:`,
    reader: readRef ? `reader:${readRef}:` : null,
    reviews: paperId ? `reviews:${paperId}:` : null,
    frontier: paperId ? `frontier:${paperId}:` : null,
  }
}

/**
 * What a card's pill says: each kind of work going on in it, once.
 *
 * @param tool The card.
 * @param prefix Its prefix ({@link busyPrefixes}).
 * @param busyKeys Every key held now.
 * @returns The words, the tool's own first; none when it isn't working.
 */
export function pillWords(
  tool: CardTool,
  prefix: string | null,
  busyKeys: string[],
): TurningWord[] {
  const { word: own, finer = [] } = WORKING[tool]
  const found = new Set(
    busyKeys
      .filter((key) => prefix && key.startsWith(prefix))
      .map((key) => {
        const rest = key.slice(prefix!.length)
        return finer.find((each) => rest.startsWith(each.starts))?.word ?? own
      }),
  )
  return [own, ...finer.map((each) => each.word)]
    .filter((word) => found.has(word))
    .map((word) => ({ id: word, word }))
}
