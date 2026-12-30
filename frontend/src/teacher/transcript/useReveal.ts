/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Reveal an answer at a readable pace, however it arrives (v10.41.1). Opus
 * and Sonnet send an answer that follows a tool call in one burst
 * (docs/bugs/), so the words would all appear at once. This holds back what
 * hasn't been shown and lets it out at about the pace Opus writes, whole
 * words at a time; an answer that streams steadily keeps up with its stream.
 *
 * Display only: the store holds the whole text the moment it arrives, so
 * saving, Stop and a chat in the background never wait for it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import { exitsCannotPlay } from '../../ui/usePresence'

/** The longest a burst takes to come out: a long one goes faster to make it. */
export const REVEAL_MS = 4000
/** The usual pace, in characters a second. Opus streams at about 400 to 500
 *  when it does stream, and a slower pace than that would fall behind it. */
const USUAL = 500
/** Time between steps: an answer's Markdown is parsed again at each. */
const STEP_MS = 40
/** Longer than the word's fade in teacher.css, so the last one finishes. */
const SETTLE_MS = 700
/** The longest unbroken run held back as an unfinished word. Text written
 *  without spaces (Chinese, a long URL) is cut anywhere instead. */
const LONGEST_WORD = 40

/** What the reveal has got to. */
interface Progress {
  identity: unknown
  text: string
  live: boolean
  /** How many characters are out, a fraction while it moves. */
  position: number
}

/** What to draw. */
export interface Reveal {
  /** The part of the text to show now. */
  shown: string
  /** Some of the text is still to come out. */
  revealing: boolean
  /** Words should fade in as they mount: while revealing, and just after. */
  fading: boolean
}

/**
 * Cut a text at the last whole word before a position.
 *
 * @param text The text.
 * @param position Where to cut, in characters.
 * @returns The text up to there, less a word it would break.
 */
export function wholeWords(text: string, position: number): string {
  const end = Math.floor(position)
  const cut = text.slice(0, end)
  if (end < text.length && /\s/.test(text[end])) return cut
  const tail = cut.search(/\S+$/)
  return tail === -1 || end - tail > LONGEST_WORD ? cut : cut.slice(0, tail)
}

/** The start of a `[n]`, `[Sn, p.N]` or link whose bracket hasn't closed. */
const OPEN_BRACKET = /\[[^\]\n]{0,30}$/
/** A heading still on its way, or a figure's `<<FIG n>>` marker: a lesson's
 *  last heading becomes a card and a marker an image, so neither shows in part. */
const OPEN_LINE = /(?:^|\n)#{1,6}(?: [^\n]*)?$|<<[^>\n]*$/

/**
 * Finish the Markdown a cut left open, so it is drawn as what it will be.
 *
 * Without this a ⟦quote⟧ or **bold** shows as plain words until its end comes
 * out, then is replaced, and its words flash as they fade in a second time.
 * An open one is closed where the cut fell; one with no words yet, and an
 * unfinished citation, heading or figure marker, are held back.
 *
 * @param cut The text up to the cut.
 * @returns The text to draw.
 */
export function closeMarkup(cut: string): string {
  // Inside a code block nothing is markup.
  if ((cut.match(/^ {0,3}```/gm)?.length ?? 0) % 2) return cut
  let text = cut.replace(OPEN_LINE, '').replace(OPEN_BRACKET, '')
  const block = text.slice(text.lastIndexOf('\n\n') + 1).replace(/`[^`\n]*`/g, '')
  const open: { mark: string; close: string; at: number }[] = []
  if (block.lastIndexOf('⟦') > block.lastIndexOf('⟧'))
    open.push({ mark: '⟦', close: '⟧', at: text.lastIndexOf('⟦') })
  if ((block.match(/\*\*/g)?.length ?? 0) % 2)
    open.push({ mark: '**', close: '**', at: text.lastIndexOf('**') })
  // The last opened closes first.
  for (const { mark, close } of open.sort((one, other) => other.at - one.at)) {
    text = text.trimEnd()
    text = text.endsWith(mark) ? text.slice(0, -mark.length) : text + close
  }
  return text
}

/**
 * Reveal a growing text at a readable pace.
 *
 * Only what arrives while it is live is paced. A text already there when it
 * mounts, a different answer in its place, and a rewritten text show whole
 * at once, as everything does under reduced motion.
 *
 * @param text The text so far.
 * @param live Whether it is still being written.
 * @param identity What tells this text from another drawn in its place.
 * @returns What to show, and whether it is still coming out or fading.
 */
export function useReveal(text: string, live: boolean, identity: unknown): Reveal {
  const [progress, setProgress] = useState<Progress>(() => ({
    identity,
    text,
    live,
    position: text.length,
  }))
  // The words keep their fade until the last has finished it.
  const [settling, setSettling] = useState(live)
  let current = progress
  if (progress.identity !== identity || progress.text !== text || progress.live !== live) {
    const grew =
      progress.identity === identity &&
      text.startsWith(progress.text) &&
      // The last of it can land together with the end of the stream.
      (live || progress.live || progress.position < progress.text.length)
    current = {
      identity,
      text,
      live,
      position: grew && !exitsCannotPlay() ? progress.position : text.length,
    }
    setProgress(current)
    // Another text in its place doesn't inherit the last one's fade.
    if (progress.identity !== identity) setSettling(live)
  }

  const behind = current.position < text.length
  // Characters a second, set as text arrives: a big burst goes faster.
  const pace = useRef(USUAL)
  const position = useRef(current.position)
  useEffect(() => {
    position.current = current.position
  })
  useEffect(() => {
    pace.current = Math.max(USUAL, ((text.length - position.current) / REVEAL_MS) * 1000)
  }, [text])
  useEffect(() => {
    if (!behind) return
    let last = performance.now()
    const timer = window.setInterval(() => {
      // By the clock, not by steps: a hidden tab's timers run seldom.
      const now = performance.now()
      const step = ((now - last) / 1000) * pace.current
      last = now
      setProgress((before) => ({
        ...before,
        position: Math.min(before.text.length, before.position + step),
      }))
    }, STEP_MS)
    return () => window.clearInterval(timer)
  }, [behind])

  const moving = live || behind
  if (moving && !settling) setSettling(true)
  useEffect(() => {
    if (moving || !settling) return
    const timer = window.setTimeout(() => setSettling(false), SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [moving, settling])

  if (exitsCannotPlay()) return { shown: text, revealing: false, fading: false }
  return {
    shown: moving ? closeMarkup(wholeWords(text, current.position)) : text,
    revealing: behind,
    fading: moving || settling,
  }
}
