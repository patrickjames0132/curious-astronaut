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
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useRef, useState } from 'react'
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
  conflict: 'Changed on disk',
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

/**
 * Save one file as it changes.
 *
 * @param path The file's workspace-relative path (the editor is mounted per path).
 * @returns The save's state and controls.
 */
export function useAutosave(path: string): Autosave {
  const [state, setState] = useState<SaveState>('loading')
  const [message, setMessage] = useState('')
  const latest = useRef('')
  const version = useRef<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const pending = useRef(false)
  // The version on disk the server reported in a conflict: saving with it overwrites.
  const theirs = useRef<string | null>(null)

  const save = useCallback(
    async (expected?: string | null) => {
      window.clearTimeout(timer.current)
      pending.current = false
      setState('saving')
      try {
        const saved = await saveSkylabNote(path, latest.current, expected ?? version.current)
        version.current = saved.version
        // A change during the request leaves it unsaved, with its own timer running.
        setState(pending.current ? 'unsaved' : 'saved')
      } catch (error) {
        if (error instanceof SkylabConflict) {
          theirs.current = error.version
          setState('conflict')
        } else {
          setMessage(error instanceof Error ? error.message : String(error))
          setState('error')
        }
      }
    },
    [path],
  )

  const loaded = useCallback((content: string, read: string) => {
    latest.current = content
    version.current = read
    setState('saved')
  }, [])

  const failed = useCallback((text: string) => {
    setMessage(text)
    setState('error')
  }, [])

  const changed = useCallback(
    (content: string) => {
      latest.current = content
      pending.current = true
      setState((prev) => (prev === 'conflict' ? prev : 'unsaved'))
      window.clearTimeout(timer.current)
      // A file in conflict waits for the reader's choice before saving again.
      timer.current = window.setTimeout(() => {
        if (theirs.current === null) void save()
      }, SAVE_DELAY_MS)
    },
    [save],
  )

  const flush = useCallback(async () => {
    if (pending.current && theirs.current === null) await save()
  }, [save])

  const discard = useCallback(() => {
    pending.current = false
    window.clearTimeout(timer.current)
  }, [])

  const keepMine = useCallback(() => {
    const overwrite = theirs.current
    theirs.current = null
    void save(overwrite)
  }, [save])

  const reload = useCallback(async () => {
    theirs.current = null
    pending.current = false
    window.clearTimeout(timer.current)
    try {
      const note = await readSkylabNote(path)
      version.current = note.version
      latest.current = note.content
      setState('saved')
      return note.content
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
      setState('error')
      return null
    }
  }, [path])

  // A save still waiting goes on the way out, rather than being lost.
  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(
    () => () => {
      if (pending.current && theirs.current === null) void saveRef.current()
      window.clearTimeout(timer.current)
    },
    [],
  )

  return { state, message, loaded, failed, changed, flush, discard, keepMine, reload }
}
