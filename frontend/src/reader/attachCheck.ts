/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Is this PDF the paper? (v9.27.0) Before a PDF is attached to a paper for
 * its Reader, its first pages are read in the browser and searched for the
 * paper's title, so the wrong file (another paper, a whole book) is caught
 * before the upload spends minutes embedding it. A warning, never a block:
 * the reader can attach it anyway.
 *
 * Neither size nor page count could do this job. One of the arXiv PDFs in the
 * cache, a real paper, runs 698 pages, and a six-page paper full of figures
 * can outweigh a textbook. The title is what tells the paper from another file.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { pdfjs } from './pdf'

/** The pages searched for the title: a publisher's cover page can come first. */
const FIRST_PAGES = 3

/** A title this short squashed ("GANs") is found by chance; it isn't judged. */
const SHORTEST_TITLE = 8

/** How much of the first page the warning quotes. */
const OPENING_CHARS = 90

/** What the browser read of a PDF before it's attached. */
export interface PdfCheck {
  /** Its page count. */
  pages: number
  /** Whether the paper's title is on its first pages; null when that can't
   *  be told (no title, a title too short, or no text: a scanned PDF). */
  matches: boolean | null
  /** The start of its first page's text, to show what it is instead. */
  opening: string
}

/**
 * Lowercased letters and digits only, so line breaks, punctuation, and
 * ligatures (ﬁ, decomposed to "fi") don't hide a match.
 *
 * @param text Any text.
 * @returns The squashed text.
 */
function squash(text: string): string {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/**
 * A PDF's text as words a person can read: the symbols its text layer spells
 * as junk (private-use glyphs, "⎵" for a logo) dropped, the spacing collapsed.
 *
 * @param text Text from pdf.js.
 * @returns The readable text.
 */
export function readable(text: string): string {
  return text
    .replace(/[^\p{L}\p{N}\p{P}\p{Zs}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Whether a paper's title appears in a PDF's text.
 *
 * @param title The paper's title.
 * @param text The text of the PDF's first pages.
 * @returns True or false, or null when it can't be judged: a title too
 *          short to mean anything alone, or no text at all.
 */
export function titleFound(title: string, text: string): boolean | null {
  const wanted = squash(title)
  const haystack = squash(text)
  if (wanted.length < SHORTEST_TITLE || !haystack) return null
  return haystack.includes(wanted)
}

/**
 * Read a chosen PDF's first pages and look for the paper's title in them.
 *
 * @param file The PDF the reader chose.
 * @param title The paper's title.
 * @returns What was found, or null when pdf.js couldn't open the file (the
 *          upload goes ahead, and the server says what's wrong with it).
 */
export async function checkPdf(file: File, title: string): Promise<PdfCheck | null> {
  try {
    const lib = await pdfjs()
    const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
    try {
      const pdf = await task.promise
      const texts: string[] = []
      for (let number = 1; number <= Math.min(FIRST_PAGES, pdf.numPages); number++) {
        const content = await (await pdf.getPage(number)).getTextContent()
        texts.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '))
      }
      const opening = readable(texts[0] ?? '')
      return {
        pages: pdf.numPages,
        matches: titleFound(title, texts.join(' ')),
        opening: opening.length > OPENING_CHARS ? `${opening.slice(0, OPENING_CHARS)}…` : opening,
      }
    } finally {
      void task.destroy()
    }
  } catch {
    return null
  }
}
