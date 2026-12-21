/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Frontier table's columns (v9.90.0): which ones the reader hid and the
 * widths they dragged, as in a spreadsheet (Patrick, 2026-12-20), kept in
 * the browser for every paper's card: it's how they like to read, not
 * something about one paper. Every column can be dragged, Paper included
 * (Patrick, 2026-12-21); Paper and the TL;DR share out the spare room until
 * they are, and Paper is never hidden nor left under {@link PAPER_MIN}.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** The table's columns, left to right. */
export type ColumnId = 'date' | 'paper' | 'venue' | 'cites' | 'summary'

/** Every column, in the table's order. */
export const COLUMN_ORDER: ColumnId[] = ['date', 'paper', 'venue', 'cites', 'summary']

/** The columns a reader can hide, with their names: all but Paper. */
export const OPTIONAL_COLUMNS: { id: Exclude<ColumnId, 'paper'>; label: string }[] = [
  { id: 'date', label: 'Date' },
  { id: 'venue', label: 'Venue' },
  { id: 'cites', label: 'Cites' },
  { id: 'summary', label: 'TL;DR' },
]

/** The reader's columns: dragged widths in pixels (a column with none keeps
 *  its stylesheet width, or shares out the room left) and the hidden ones. */
export interface ColumnSetup {
  widths: Partial<Record<ColumnId, number>>
  hidden: ColumnId[]
}

/** Every column shown, at its stylesheet width. */
export const DEFAULT_COLUMNS: ColumnSetup = { widths: {}, hidden: [] }

/** The narrowest a dragged column gets. */
export const COLUMN_MIN = 48

/** The narrowest the Paper column gets, dragged or squeezed. */
export const PAPER_MIN = 220

/** The narrowest the TL;DR column is left by a drag while it fills. */
export const SUMMARY_MIN = 160

/** The columns that share out the table's spare room until the reader
 *  drags them a width of their own, with the least each keeps. */
export const FILL_MIN: Partial<Record<ColumnId, number>> = {
  paper: PAPER_MIN,
  summary: SUMMARY_MIN,
}

/** The fixed columns' widths, as frontier.css sets them on the headers. */
export const DEFAULT_WIDTHS: Partial<Record<ColumnId, number>> = {
  date: 96,
  venue: 150,
  cites: 72,
}

/** The room a filling column needs to read comfortably: what the layout
 *  leaves it before folding another column away. */
export const FILL_COMFORT: Partial<Record<ColumnId, number>> = {
  paper: 320,
  summary: 240,
}

/** The columns a narrow card folds into the Paper cell, first to last. */
export const FOLD_ORDER: ColumnId[] = ['venue', 'summary', 'cites', 'date']

/** Where the setup is kept. */
export const COLUMNS_KEY = 'curious_astronaut.frontier.columns'

/** Where the Auto-summarize switch is kept. */
export const SUMMARIZE_KEY = 'curious_astronaut.frontier.autoSummarize'

/**
 * The reader's saved columns, or the default when there are none (or they
 * don't parse).
 *
 * @returns The setup.
 */
export function loadColumns(): ColumnSetup {
  try {
    const raw = localStorage.getItem(COLUMNS_KEY)
    if (!raw) return DEFAULT_COLUMNS
    const parsed = JSON.parse(raw) as Partial<ColumnSetup>
    const sized = new Set<string>(COLUMN_ORDER)
    const hideable = new Set<string>(OPTIONAL_COLUMNS.map((column) => column.id))
    const widths: Partial<Record<ColumnId, number>> = {}
    for (const [id, width] of Object.entries(parsed.widths ?? {}))
      if (sized.has(id) && typeof width === 'number' && width >= COLUMN_MIN)
        widths[id as ColumnId] = Math.round(width)
    const hidden = (parsed.hidden ?? []).filter((id) => hideable.has(id))
    return { widths, hidden }
  } catch {
    return DEFAULT_COLUMNS
  }
}

/**
 * Keep the reader's columns.
 *
 * @param setup The setup.
 */
export function saveColumns(setup: ColumnSetup) {
  try {
    localStorage.setItem(COLUMNS_KEY, JSON.stringify(setup))
  } catch {
    // Private mode or a full store: the columns last this session only.
  }
}

/**
 * Whether the reader wants the missing TL;DRs written (on unless they
 * turned it off).
 *
 * @returns The switch's state.
 */
export function loadAutoSummarize(): boolean {
  try {
    return localStorage.getItem(SUMMARIZE_KEY) !== 'off'
  } catch {
    return true
  }
}

/**
 * Keep the Auto-summarize switch.
 *
 * @param on Its state.
 */
export function saveAutoSummarize(on: boolean) {
  try {
    localStorage.setItem(SUMMARIZE_KEY, on ? 'on' : 'off')
  } catch {
    // As saveColumns.
  }
}

/**
 * Show a hidden column, or hide a shown one.
 *
 * @param setup The setup.
 * @param id The column.
 * @returns The new setup.
 */
export function toggleColumn(setup: ColumnSetup, id: ColumnId): ColumnSetup {
  if (id === 'paper') return setup
  const hidden = setup.hidden.includes(id)
    ? setup.hidden.filter((known) => known !== id)
    : [...setup.hidden, id]
  return { ...setup, hidden }
}

/** Which columns the table draws, which fold into the Paper cell, and the
 *  widths it applies. */
export interface ColumnLayout {
  shown: ColumnId[]
  folded: ColumnId[]
  widths: Partial<Record<ColumnId, number>>
}

/**
 * The room a column asks for: its dragged width, else its stylesheet one,
 * else (a filling column) what it needs to read comfortably.
 *
 * @param widths The dragged widths.
 * @param id The column.
 * @returns Its width in pixels.
 */
function need(widths: Partial<Record<ColumnId, number>>, id: ColumnId): number {
  return widths[id] ?? DEFAULT_WIDTHS[id] ?? FILL_COMFORT[id] ?? COLUMN_MIN
}

/**
 * Lay the columns out for the table's width. The hidden ones are gone. While
 * the rest don't fit, the next of {@link FOLD_ORDER} folds into the Paper
 * cell (Venue, then the TL;DR, then Cites, then Date), and if even Date and
 * Paper don't, the dragged widths are set aside for the defaults, so the
 * table never runs past the card. Decided here, not by CSS: a CSS-hidden
 * cell under a full-width section row left phantom columns (Patrick's "huge
 * space left over"), and fixed breakpoints ignored dragged widths, which
 * squeezed the TL;DR to a letter a line and scrolled sideways (2026-12-21).
 *
 * @param setup The reader's columns.
 * @param tableWidth The width the table has; null when unknown (taken as wide).
 * @returns The layout.
 */
export function layoutColumns(setup: ColumnSetup, tableWidth: number | null): ColumnLayout {
  const shown = COLUMN_ORDER.filter((id) => !setup.hidden.includes(id))
  if (tableWidth === null) return { shown, folded: [], widths: setup.widths }
  const total = () => shown.reduce((sum, id) => sum + need(setup.widths, id), 0)
  const folded: ColumnId[] = []
  for (const id of FOLD_ORDER) {
    if (total() <= tableWidth) break
    if (!shown.includes(id)) continue
    shown.splice(shown.indexOf(id), 1)
    folded.push(id)
  }
  return {
    shown,
    folded: COLUMN_ORDER.filter((id) => folded.includes(id)),
    widths: total() <= tableWidth ? setup.widths : {},
  }
}

/**
 * Whether a column shares out the spare room: Paper or TL;DR, without a
 * width of its own.
 *
 * @param widths The widths the layout applies.
 * @param id The column.
 * @returns True when it fills.
 */
export function fills(widths: Partial<Record<ColumnId, number>>, id: ColumnId): boolean {
  return id in FILL_MIN && widths[id] === undefined
}

/**
 * A column's width mid-drag, held between its least and the room the other
 * columns leave it.
 *
 * @param wanted Where the drag would put it.
 * @param least The least it may be ({@link FILL_MIN}, else {@link COLUMN_MIN}).
 * @param room The table's width less what the other columns keep.
 * @returns The width to use.
 */
export function clampWidth(wanted: number, least: number, room: number): number {
  return Math.round(Math.min(Math.max(wanted, least), Math.max(least, room)))
}
