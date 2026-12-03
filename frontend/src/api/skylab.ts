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

import { readSSE } from './sse'

/** One entry in the workspace tree. */
export interface SkylabEntry {
  name: string
  /** Relative to the Skylab folder, `/`-separated. */
  path: string
  /** A folder, a Markdown note, a notebook (`.ipynb`, v9.19.0), or any other file (listed only). */
  kind: 'folder' | 'note' | 'notebook' | 'file'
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

// --- Notebooks (v9.19.0): the notebooks' Python, and one kernel per open notebook ---

/** Where the notebooks' own Python stands (`GET /api/skylab/python`). */
export interface SkylabPython {
  state: 'missing' | 'building' | 'ready' | 'failed'
  /** What went wrong, for `failed`. */
  detail: string
  packages: string[]
  /** False on an install without the `lab` extra, which can't build it at all. */
  lab: boolean
}

/** A kernel request the server refused, with what the notebook should do about it. */
export class KernelRequestError extends Error {
  status: number
  /** The notebooks' Python isn't built yet (409). */
  notReady: boolean
  /** The install lacks the `lab` extra (503). */
  missingExtra: boolean

  /**
   * @param message The server's message.
   * @param status The HTTP status.
   * @param notReady The Python isn't built.
   * @param missingExtra The `lab` extra is missing.
   */
  constructor(message: string, status: number, notReady: boolean, missingExtra: boolean) {
    super(message)
    this.name = 'KernelRequestError'
    this.status = status
    this.notReady = notReady
    this.missingExtra = missingExtra
  }
}

/**
 * Send one kernel request and read its JSON.
 *
 * @param url The endpoint.
 * @param body The JSON body, for a POST; a GET when undefined.
 * @returns The parsed response.
 * @throws {KernelRequestError} With the server's message and what it means.
 */
async function kernelCall<Result>(url: string, body?: unknown): Promise<Result> {
  const res = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok)
    throw new KernelRequestError(
      data.error || `Request failed (${res.status})`,
      res.status,
      Boolean(data.notReady),
      data.extra === 'lab',
    )
  return data as Result
}

/**
 * Where the notebooks' Python stands.
 *
 * @returns Its state.
 */
export function fetchSkylabPython(): Promise<SkylabPython> {
  return kernelCall('/api/skylab/python')
}

/**
 * Start building the notebooks' Python (in the background).
 *
 * @returns Its state, normally `building`.
 */
export function buildSkylabPython(): Promise<SkylabPython> {
  return kernelCall('/api/skylab/python', {})
}

/**
 * Start a new, empty notebook ("Untitled", numbered if taken).
 *
 * @param folder The folder it goes in ("" for the top).
 * @returns The new notebook.
 */
export function createSkylabNotebook(folder: string): Promise<SkylabNote> {
  return call('/api/skylab/notebooks', { method: 'POST', body: { folder } })
}

/**
 * Start a kernel for a notebook, in the notebook's folder.
 *
 * @param path The notebook's path.
 * @returns The kernel's id.
 */
export async function startSkylabKernel(path: string): Promise<string> {
  return (await kernelCall<{ kernel: string }>('/api/skylab/kernels', { path })).kernel
}

/** One thing a running cell sends back, in order. */
export type CellEvent =
  | { type: 'count'; execution_count: number }
  | { type: 'output'; output: NotebookOutput }
  | { type: 'clear'; wait: boolean }
  | { type: 'done' }
  | { type: 'gone' }

/** A cell's output, in `.ipynb` form. */
export type NotebookOutput =
  | { output_type: 'stream'; name: string; text: string | string[] }
  | {
      output_type: 'display_data' | 'execute_result'
      data: Record<string, string | string[] | unknown>
      metadata?: Record<string, unknown>
      execution_count?: number | null
    }
  | { output_type: 'error'; ename: string; evalue: string; traceback: string[] }

/**
 * Run a cell and stream its output back as it happens.
 *
 * @param kernel The notebook's kernel.
 * @param code The cell's source.
 * @param onEvent Called with each event, in order, ending with `done` or `gone`.
 * @returns Once the cell has finished.
 */
export async function runSkylabCell(
  kernel: string,
  code: string,
  onEvent: (event: CellEvent) => void,
): Promise<void> {
  const { cell } = await kernelCall<{ cell: string }>(
    `/api/skylab/kernels/${encodeURIComponent(kernel)}/execute`,
    { code },
  )
  const res = await fetch(
    `/api/skylab/kernels/${encodeURIComponent(kernel)}/cells/${encodeURIComponent(cell)}`,
  )
  await readSSE(res, (event, data) => {
    if (event !== 'ping') onEvent({ type: event, ...(data as object) } as CellEvent)
  })
}

/**
 * Stop the running cell; the kernel keeps its variables.
 *
 * @param kernel The notebook's kernel.
 * @returns Once it's asked.
 */
export function interruptSkylabKernel(kernel: string): Promise<unknown> {
  return kernelCall(`/api/skylab/kernels/${encodeURIComponent(kernel)}/interrupt`, {})
}

/**
 * Restart a kernel: every variable goes.
 *
 * @param kernel The notebook's kernel.
 * @returns Once it answers again.
 */
export function restartSkylabKernel(kernel: string): Promise<unknown> {
  return kernelCall(`/api/skylab/kernels/${encodeURIComponent(kernel)}/restart`, {})
}

/**
 * Stop a kernel: its notebook closed. Uses `keepalive`, so it still goes out
 * when the page itself is closing.
 *
 * @param kernel The notebook's kernel.
 */
export function shutdownSkylabKernel(kernel: string): void {
  void fetch(`/api/skylab/kernels/${encodeURIComponent(kernel)}/shutdown`, {
    method: 'POST',
    keepalive: true,
  }).catch(() => {})
}
