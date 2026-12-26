/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Saving one Skylab file as the reader works: a moment after the last change,
 * never over an edit made elsewhere. Shared by the note editor and (v9.19.0)
 * the notebook, which only differ in what their text is.
 *
 * Every save names the **version** the file was read or last saved at (its
 * modification time, kept as the string the server sent: as a number it was
 * rounded past 2^53 and every save was a false conflict). If the file changed
 * on disk in between, the server refuses with a 409 and the state becomes
 * `conflict`, until the reader keeps their version (`keepMine`, saving with
 * the version on disk) or loads the one on disk (`reload`). Saves wait while a
 * conflict is open.
 *
 * Leaving the file (unmount) sends a save that's still waiting. `flush` sends
 * it now (before a rename or move changes the path), and `discard` drops it
 * (before the file goes to the Trash), so a late save can't resurrect it.
 *
 * The saving itself is {@link Autosaver}, which needs no component: a
 * notebook's session (`notebook/session`) keeps saving the outputs of a run
 * that goes on after the notebook is closed (Skylab stage 5). A note's
 * editor uses it through {@link useAutosave}.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState, useSyncExternalStore } from 'react'
import { SkylabConflict, readSkylabNote, saveSkylabNote } from '../api'

/** How long after the last change a file saves, in milliseconds. */
export const SAVE_DELAY_MS = 700

/** Where a file's save stands, for its status line. */
export type SaveState = 'loading' | 'saved' | 'unsaved' | 'saving' | 'error' | 'conflict'

/** The status line's words for each state. */
export const STATUS_TEXT: Record<SaveState, string> = {
  loading: 'Opening…',
  saved: 'Saved',
  unsaved: 'Editing…',
  saving: 'Saving…',
  error: 'Couldn’t save',
  conflict: 'Changed elsewhere',
}

/** What an editor gets from {@link useAutosave}. */
export interface Autosave {
  state: SaveState
  /** The last failure's message, for `error`. */
  message: string
  /** The file was read: its text and version. */
  loaded: (content: string, version: string) => void
  /** Reading it failed. */
  failed: (message: string) => void
  /** The reader changed it: save this text soon. */
  changed: (content: string) => void
  /** Send a save still waiting, now. */
  flush: () => Promise<void>
  /** Drop a save still waiting. */
  discard: () => void
  /** In a conflict: overwrite what's on disk with this version. */
  keepMine: () => void
  /** In a conflict: throw this version away; resolves to the text on disk. */
  reload: () => Promise<string | null>
}

/** Where a save stands now, as {@link Autosaver.snapshot} gives it. */
export interface SaveStatus {
  state: SaveState
  /** The last failure's message, for `error`. */
  message: string
}

/**
 * Saving one file, a moment after each change, outside any component. The
 * path can change (a rename moves the file, and its saves follow).
 */
export class Autosaver {
  /** The file's workspace-relative path. */
  path: string
  private status: SaveStatus = { state: 'loading', message: '' }
  private latest = ''
  private version: string | null = null
  private timer: number | undefined = undefined
  private pending = false
  // The version on disk the server reported in a conflict: saving with it overwrites.
  private theirs: string | null = null
  private listeners = new Set<() => void>()

  /**
   * Save a file.
   *
   * @param path Its workspace-relative path.
   */
  constructor(path: string) {
    this.path = path
  }

  /**
   * Change the status, and tell whoever shows it.
   *
   * @param change The parts that change.
   */
  private set(change: Partial<SaveStatus>) {
    this.status = { ...this.status, ...change }
    for (const listener of this.listeners) listener()
  }

  /**
   * Subscribe to the status, for `useSyncExternalStore`.
   *
   * @param listener Called on every change.
   * @returns The unsubscribe.
   */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /**
   * The status now (the same object until it changes).
   *
   * @returns It.
   */
  snapshot = (): SaveStatus => this.status

  /**
   * Whether a change is still waiting to be saved, or being saved.
   *
   * @returns True while the file on disk is behind.
   */
  dirty(): boolean {
    return this.pending || ['unsaved', 'saving', 'conflict'].includes(this.status.state)
  }

  /**
   * Save the latest text, naming the version it was read or saved at.
   *
   * @param expected The version to name instead (a conflict's, to overwrite).
   */
  private async save(expected?: string | null) {
    window.clearTimeout(this.timer)
    this.pending = false
    this.set({ state: 'saving' })
    try {
      const saved = await saveSkylabNote(this.path, this.latest, expected ?? this.version)
      this.version = saved.version
      // A change during the request leaves it unsaved, with its own timer running.
      this.set({ state: this.pending ? 'unsaved' : 'saved' })
    } catch (error) {
      if (error instanceof SkylabConflict) {
        this.theirs = error.version
        this.set({ state: 'conflict' })
      } else {
        this.set({
          state: 'error',
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
  }

  /**
   * The file was read.
   *
   * @param content Its text.
   * @param read The version it was read at.
   */
  loaded = (content: string, read: string) => {
    this.latest = content
    this.version = read
    this.set({ state: 'saved' })
  }

  /**
   * Reading it failed.
   *
   * @param text Why.
   */
  failed = (text: string) => {
    this.set({ state: 'error', message: text })
  }

  /**
   * The text changed: save it soon.
   *
   * @param content The text now.
   */
  changed = (content: string) => {
    this.latest = content
    this.pending = true
    if (this.status.state !== 'conflict') this.set({ state: 'unsaved' })
    window.clearTimeout(this.timer)
    // A file in conflict waits for the reader's choice before saving again.
    this.timer = window.setTimeout(() => {
      if (this.theirs === null) void this.save()
    }, SAVE_DELAY_MS)
  }

  /**
   * Send a save still waiting, now.
   *
   * @returns Once it's sent and answered.
   */
  flush = async () => {
    if (this.pending && this.theirs === null) await this.save()
  }

  /** Drop a save still waiting. */
  discard = () => {
    this.pending = false
    window.clearTimeout(this.timer)
  }

  /** In a conflict: overwrite what's on disk with this version. */
  keepMine = () => {
    const overwrite = this.theirs
    this.theirs = null
    void this.save(overwrite)
  }

  /**
   * In a conflict: throw this version away.
   *
   * @returns The text on disk, or null when it can't be read.
   */
  reload = async (): Promise<string | null> => {
    this.theirs = null
    this.pending = false
    window.clearTimeout(this.timer)
    try {
      const note = await readSkylabNote(this.path)
      this.version = note.version
      this.latest = note.content
      this.set({ state: 'saved' })
      return note.content
    } catch (error) {
      this.set({ state: 'error', message: error instanceof Error ? error.message : String(error) })
      return null
    }
  }

  /** Leaving the file: a save still waiting goes now rather than being lost. */
  leave = () => {
    if (this.pending && this.theirs === null) void this.save()
    window.clearTimeout(this.timer)
  }
}

/**
 * Save one file as it changes, for an editor that is the file's only
 * holder (a note's): what's waiting is saved when it unmounts.
 *
 * @param path The file's workspace-relative path (the editor is mounted per path).
 * @returns The save's state and controls.
 */
export function useAutosave(path: string): Autosave {
  const [saver] = useState(() => new Autosaver(path))
  const { state, message } = useSyncExternalStore(saver.subscribe, saver.snapshot)
  // A save still waiting goes on the way out, rather than being lost.
  useEffect(() => () => saver.leave(), [saver])
  return {
    state,
    message,
    loaded: saver.loaded,
    failed: saver.failed,
    changed: saver.changed,
    flush: saver.flush,
    discard: saver.discard,
    keepMine: saver.keepMine,
    reload: saver.reload,
  }
}
