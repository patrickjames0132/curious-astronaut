/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * ANSI colour codes, as IPython puts them in a traceback, turned into runs of
 * text with a colour and weight each. Only the SGR codes a traceback uses
 * (the 8 colours and their bright forms, bold, reset); every other escape
 * sequence is dropped rather than shown as junk.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** The colour names, by their code's last digit (30–37, 90–97). */
const COLOURS = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']

/** A run of text in one style. */
export interface AnsiRun {
  text: string
  /** A colour name (`red`, `bright-green`…), or none for the default. */
  colour?: string
  bold?: boolean
}

/** Any escape sequence: SGR (`…m`) is styled, the rest is dropped. */
const ESCAPE = /\u001b\[([0-9;?]*)([A-Za-z])/g

/**
 * Split ANSI-coloured text into styled runs.
 *
 * @param text The text, escape codes and all.
 * @returns Its runs, in order; adjacent text in the same style is one run.
 */
export function parseAnsi(text: string): AnsiRun[] {
  const runs: AnsiRun[] = []
  let colour: string | undefined
  let bold = false
  let cursor = 0
  const push = (chunk: string) => {
    if (!chunk) return
    const last = runs[runs.length - 1]
    if (last && last.colour === colour && Boolean(last.bold) === bold) last.text += chunk
    else runs.push({ text: chunk, ...(colour && { colour }), ...(bold && { bold }) })
  }
  for (const match of text.matchAll(ESCAPE)) {
    push(text.slice(cursor, match.index))
    cursor = (match.index ?? 0) + match[0].length
    if (match[2] !== 'm') continue
    const codes = match[1] === '' ? [0] : match[1].split(';').map(Number)
    for (const code of codes) {
      if (code === 0) {
        colour = undefined
        bold = false
      } else if (code === 1) bold = true
      else if (code === 22) bold = false
      else if (code === 39) colour = undefined
      else if (code >= 30 && code <= 37) colour = COLOURS[code - 30]
      else if (code >= 90 && code <= 97) colour = `bright-${COLOURS[code - 90]}`
    }
  }
  push(text.slice(cursor))
  return runs
}
