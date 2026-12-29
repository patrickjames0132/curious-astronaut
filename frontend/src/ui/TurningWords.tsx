/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description:
 * A status word that takes turns with others (v10.31.0): the rail's
 * `Teaching…` on a paper's row, and the pill on a working card. With several
 * things at once a word shows every {@link CYCLE_MS} (Patrick chose that over
 * a count or a list). As the word changes, the old one fades out where it
 * stands while the new one fades in from below.
 *
 * Only the words: whoever shows them says in its own label and tooltip what
 * is going on, so these are hidden from screen readers, which would otherwise
 * be told every turn.
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState, type CSSProperties } from 'react'
import './turningWords.css'

/** How long each word shows before the next, when there are several. */
export const CYCLE_MS = 2400
/** How long the word leaving stays to fade out (its CSS animation's length). */
export const LEAVE_MS = 600

/** One word. */
export interface TurningWord {
  id: string
  word: string
  /** The CSS colour variable it wears (`--word-ink`), when each has its own. */
  ink?: string
}

/**
 * The word on show, and the one before it while it fades.
 *
 * @param props Component props.
 * @param props.words The words, in order.
 * @returns The words, or nothing for none.
 */
export default function TurningWords({ words }: { words: TurningWord[] }) {
  const [turnId, setTurnId] = useState<string | null>(null)
  const [onShow, setOnShow] = useState<TurningWord | null>(null)
  const [leaving, setLeaving] = useState<TurningWord | null>(null)
  // By id, not by position, so work starting or ending elsewhere in the list
  // doesn't change the word out of turn.
  const shown = words.find((each) => each.id === turnId) ?? words[0] ?? null
  // Whatever changed the word, its turn or its work ending, the old one stays
  // to fade. Set while rendering, not in an effect: an effect runs after the
  // old word has already left the page, and its fade would be a new copy's.
  if (shown?.id !== onShow?.id) {
    setLeaving(shown ? onShow : null)
    setOnShow(shown)
    setTurnId(shown?.id ?? null)
  }
  const ids = words.map((each) => each.id).join(' ')

  useEffect(() => {
    const order = ids.split(' ')
    if (order.length < 2) return
    const timer = window.setInterval(
      () => setTurnId((now) => order[(order.indexOf(now ?? '') + 1) % order.length]),
      CYCLE_MS,
    )
    return () => window.clearInterval(timer)
  }, [ids])

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => setLeaving(null), LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [leaving])

  if (!shown) return null
  const going = leaving && leaving.id !== shown.id ? leaving : null
  return (
    <span className="turning-words" aria-hidden="true">
      {/* Every word, unseen, in the one cell: it's as wide as the widest, so
          nothing beside it shifts as they change. */}
      {words.map((each) => (
        <span key={`room-${each.id}`} className="turning-word-room" data-word={each.word} />
      ))}
      {/* One keyed list, so the word leaving is the same element that was on
          show, fading from where it was rather than starting again. */}
      {(going ? [going, shown] : [shown]).map((each) => (
        <span
          key={each.id}
          className={`turning-word ${each === going ? 'is-leaving' : 'is-entering'}`}
          style={each.ink ? ({ '--word-ink': `var(${each.ink})` } as CSSProperties) : undefined}
        >
          <span className="turning-word-text">{each.word}</span>
        </span>
      ))}
    </span>
  )
}
