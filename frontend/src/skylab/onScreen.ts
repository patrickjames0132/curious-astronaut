/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The note or notebook open in Skylab, for Nova (v9.21.0). The editor that
 * shows a file registers it here: its path, its text as it stands (unsaved
 * edits included), and for a notebook the cell in focus and the edits Nova's
 * proposals make once accepted (`proposals`: insert a cell, replace one, and
 * undo either; for a note, add to it or replace it). Nova's Skylab view reads it
 * (`useSkylabView`); a code block in an answer applies to it.
 *
 * A registry rather than props through the shell, as `tools/busy` is: the
 * editor lives deep in Skylab and Nova's panel at the shell's edge, and only
 * one file is ever on screen. Getters, not values, so whatever reads it gets
 * the text as it is at that moment.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useSyncExternalStore } from 'react'
import type { CellEvent } from '../api'

/** A notebook's cells, as Nova's answers can change them. */
export interface SkylabCells {
  /** A cell's source by id, or undefined when it's gone. */
  source: (cellId: string) => string | undefined
  /** A cell's 1-based number by id, or 0 when it's gone. */
  number: (cellId: string) => number
  /** The id of the cell with a 1-based number, or undefined past the end. */
  idAt: (number: number) => string | undefined
  /** Replace a cell's source. */
  replace: (cellId: string, source: string) => void
  /** Add a cell after one (or at the end, for null), code unless said, with
   *  the id given (Nova's, so later events find it) or a fresh one; returns
   *  its id. */
  insertAfter: (
    cellId: string | null,
    source: string,
    type?: 'code' | 'markdown',
    id?: string,
  ) => string
  /** Add a cell first, code unless said (Nova's `after=0`, the way into an
   *  empty notebook); returns its id. */
  insertFirst: (source: string, type?: 'code' | 'markdown', id?: string) => string
  /** Remove a cell (an inserted cell's Undo). */
  remove: (cellId: string) => void
  /** Show one step of a run Nova made in the kernel (Skylab stage 5): the
   *  cell's `*` from `start`, its outputs as they stream, back at the end. */
  novaRun: (cellId: string, event: CellEvent | { type: 'start' }) => void
}

/** A note's text, as Nova's answers can change it. */
export interface SkylabNote {
  /** Its text in the editor now. */
  text: () => string
  /** Replace its text, as an edit (saved like typing, undoable in the editor). */
  write: (text: string) => void
}

/** The file on screen in Skylab. */
export interface SkylabFile {
  /** Its workspace-relative path. */
  path: string
  /** Its text as the editor holds it now (a notebook's `.ipynb` JSON). */
  content: () => string
  /** The notebook cell in focus: its id and 0-based index, or null. */
  focus?: () => { id: string; index: number } | null
  /** A notebook's cells, for Nova's answers to change. */
  cells?: SkylabCells
  /** The notebook's kernel, once it has one, for Nova to run its cells in. */
  kernel?: () => string | null
  /** A note's text, for Nova's answers to change. */
  note?: SkylabNote
}

let current: SkylabFile | null = null
const listeners = new Set<() => void>()

/**
 * Put a file on screen (an editor mounting); returns how to take it off.
 *
 * @param file The file.
 * @returns Takes it off again, if it's still the one on screen.
 */
export function showFile(file: SkylabFile): () => void {
  current = file
  listeners.forEach((listener) => listener())
  return () => {
    if (current !== file) return
    current = null
    listeners.forEach((listener) => listener())
  }
}

/**
 * The file on screen now, read once (inside a thunk or a handler).
 *
 * @returns It, or null when no note or notebook is open.
 */
export function fileOnScreen(): SkylabFile | null {
  return current
}

/**
 * The file on screen, kept current in a component.
 *
 * @returns It, or null.
 */
export function useFileOnScreen(): SkylabFile | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
    () => null,
  )
}
