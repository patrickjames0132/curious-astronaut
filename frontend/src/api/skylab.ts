/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Skylab (v9.17.0): the reader's workspace of plain files on disk, a folder
 * per exploration and a subfolder per paper. Every `path` is relative to the
 * Skylab folder; the server keeps it inside.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** One entry in the workspace tree. */
export interface SkylabEntry {
  name: string
  /** Relative to the Skylab folder, `/`-separated. */
  path: string
  /** A folder, a Markdown note (opens in the editor), or any other file (listed only). */
  kind: 'folder' | 'note' | 'file'
  children?: SkylabEntry[]
}

/** The whole workspace, as `GET /api/skylab/tree` lists it. */
export interface SkylabTree {
  /** The folder on disk, for display (`~/Documents/Skylab`). */
  root: string
  entries: SkylabEntry[]
  /** The listing stopped at the server's cap. */
  truncated: boolean
}

/** One note's text, and the version it was read or saved at. */
export interface SkylabNote {
  path: string
  content: string
  /**
   * The file's modification time in nanoseconds, sent back with a save so the
   * server can refuse to clobber an edit made elsewhere. **A string, never a
   * number**: 19 digits is past what a JavaScript number holds exactly
   * (2^53), and a rounded time made every save a false conflict.
   */
  version: string
}

/** A request Skylab refused, with its HTTP status (404: it isn't there any more). */
export class SkylabRequestError extends Error {
  status: number

  /**
   * @param message The server's message, for the reader.
   * @param status The HTTP status.
   */
  constructor(message: string, status: number) {
    super(message)
    this.name = 'SkylabRequestError'
    this.status = status
  }
}

/** A save the server refused because the note changed on disk since it was read. */
export class SkylabConflict extends Error {
  /** The file's version now: saving with it overwrites deliberately. */
  version: string

  /**
   * @param message What happened, for the reader.
   * @param version The file's current version.
   */
  constructor(message: string, version: string) {
    super(message)
    this.name = 'SkylabConflict'
    this.version = version
  }
}

/**
 * Send one Skylab request and read its JSON, throwing the server's message on failure.
 *
 * @param url The endpoint.
 * @param init The request options; a `body` object is sent as JSON.
 * @param init.method The HTTP method (GET when absent).
 * @param init.body The JSON body, if any.
 * @returns The parsed response.
 * @throws {SkylabConflict} On a 409 conflict from a note save.
 * @throws {SkylabRequestError} With the server's message and status on any other failure.
 */
async function call<Result>(
  url: string,
  init: { method?: string; body?: unknown } = {},
): Promise<Result> {
  const res = await fetch(url, {
    method: init.method ?? 'GET',
    headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 409 && data.conflict) throw new SkylabConflict(data.error, data.version)
  if (!res.ok)
    throw new SkylabRequestError(data.error || `Skylab request failed (${res.status})`, res.status)
  return data as Result
}

/**
 * List the whole workspace.
 *
 * @returns The tree, folders first.
 */
export function fetchSkylabTree(): Promise<SkylabTree> {
  return call('/api/skylab/tree')
}

/**
 * Read one note.
 *
 * @param path The note's path.
 * @returns Its text and modification time.
 */
export function readSkylabNote(path: string): Promise<SkylabNote> {
  return call(`/api/skylab/note?path=${encodeURIComponent(path)}`)
}

/**
 * Save a note.
 *
 * @param path The note's path.
 * @param content Its whole text.
 * @param version The version it was read at; null overwrites whatever is there.
 * @returns The note as saved.
 */
export function saveSkylabNote(
  path: string,
  content: string,
  version: string | null,
): Promise<SkylabNote> {
  return call('/api/skylab/note', { method: 'PUT', body: { path, content, version } })
}

/**
 * Start a new, empty note ("Untitled", numbered if taken).
 *
 * @param folder The folder it goes in ("" for the top).
 * @returns The new note.
 */
export function createSkylabNote(folder: string): Promise<SkylabNote> {
  return call('/api/skylab/notes', { method: 'POST', body: { folder } })
}

/**
 * Make a folder ("New folder", numbered if taken).
 *
 * @param parent The folder it goes in ("" for the top).
 * @returns The new folder's path.
 */
export function createSkylabFolder(parent: string): Promise<{ path: string }> {
  return call('/api/skylab/folders', { method: 'POST', body: { parent } })
}

/**
 * Rename a file or folder where it sits.
 *
 * @param path What to rename.
 * @param name Its new name.
 * @returns Its new path.
 */
export function renameSkylabEntry(path: string, name: string): Promise<{ path: string }> {
  return call('/api/skylab/rename', { method: 'POST', body: { path, name } })
}

/**
 * Move a file or folder into another folder, keeping its name.
 *
 * @param path What to move.
 * @param to The folder it goes into ("" for the top).
 * @returns Its new path.
 */
export function moveSkylabEntry(path: string, to: string): Promise<{ path: string }> {
  return call('/api/skylab/move', { method: 'POST', body: { path, to } })
}

/**
 * Move a file or folder to the system Trash.
 *
 * @param path What to throw away.
 * @returns Confirmation.
 */
export function trashSkylabEntry(path: string): Promise<{ trashed: boolean }> {
  return call('/api/skylab/trash', { method: 'POST', body: { path } })
}

/**
 * Find, or make, the folder an exploration (or one of its papers) owns.
 *
 * @param exploration The saved exploration.
 * @param exploration.id Its id.
 * @param exploration.name Its name now, for a new folder.
 * @param paper The paper, for its own subfolder.
 * @returns The folder's path.
 */
export function locateSkylabFolder(
  exploration: { id: string; name: string },
  paper?: { id: string; title: string },
): Promise<{ path: string }> {
  return call('/api/skylab/locate', { method: 'POST', body: { exploration, paper } })
}
