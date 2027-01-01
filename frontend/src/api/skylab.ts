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

import { request } from './fetch'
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
  /** The folder on disk, for display (`~/skylab`). */
  root: string
  /** The folder's full path on disk, for copying (v9.21.0). */
  root_path?: string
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
  /** No Jupyter server is set, so Skylab has nowhere to work (v10.25.0). */
  noServer: boolean

  /**
   * @param message The server's message, for the reader.
   * @param status The HTTP status.
   * @param noServer No Jupyter server is set.
   */
  constructor(message: string, status: number, noServer = false) {
    super(message)
    this.name = 'SkylabRequestError'
    this.status = status
    this.noServer = noServer
  }
}

/**
 * Whether a failed Skylab request failed for want of a Jupyter server.
 *
 * @param error What was thrown.
 * @returns True when Skylab needs a server set first.
 */
export function needsServer(error: unknown): boolean {
  return (
    (error instanceof SkylabRequestError || error instanceof KernelRequestError) && error.noServer
  )
}

/**
 * Whether a failed Skylab request failed at the Jupyter server: it can't be
 * reached, refused the token, or broke.
 *
 * @param error What was thrown.
 * @returns True when Skylab's server is set but not working.
 */
export function serverDown(error: unknown): boolean {
  return error instanceof SkylabRequestError && error.status === 502
}

/** A save the server refused because the note changed since it was read. */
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
  const res = await request(url, {
    method: init.method ?? 'GET',
    headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 409 && data.conflict) throw new SkylabConflict(data.error, data.version)
  if (!res.ok)
    throw new SkylabRequestError(
      data.error || `Skylab request failed (${res.status})`,
      res.status,
      Boolean(data.noServer),
    )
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
 * Copy a file or folder into a folder (v9.54.0), numbered if its name is
 * taken there.
 *
 * @param path What to copy.
 * @param to The folder the copy goes into ("" for the top).
 * @returns The copy's path.
 */
export function copySkylabEntry(path: string, to: string): Promise<{ path: string }> {
  return call('/api/skylab/copy', { method: 'POST', body: { path, to } })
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
 * @param paper The paper, for its own subfolder; `ref` is what Nova reads it
 *   by (its arXiv id when it has one), kept in the folder's marker (v9.21.0).
 * @returns The folder's path.
 */
export function locateSkylabFolder(
  exploration: { id: string; name: string },
  paper?: { id: string; title: string; ref?: string },
): Promise<{ path: string }> {
  return call('/api/skylab/locate', { method: 'POST', body: { exploration, paper } })
}

/**
 * Find, or make, a library source's folder (2026-12-22): `Library/<source>`,
 * named after its title as it is.
 *
 * @param source The source.
 * @param source.id Its id.
 * @param source.title Its title now, for a new folder and for Nova.
 * @returns The folder's path.
 */
export function locateSourceFolder(source: {
  id: string
  title: string
}): Promise<{ path: string }> {
  return call('/api/skylab/locate', { method: 'POST', body: { source } })
}

/**
 * Where a question asked outside Skylab would continue in it (the hand-off,
 * 2026-12-27): the folder's owner, as the paper's Skylab card names it. Sent
 * with the question, so Nova can see the notebooks already there, and kept
 * on its offer, so the button opens the folder the question was about.
 * Nothing named (an exploration with no paper in view) is the exploration's
 * own folder; no exploration either is Skylab's top.
 */
export interface SkylabHome {
  exploration?: { id: string; name: string }
  paper?: { id: string; title: string; ref?: string }
  source?: { id: string; title: string }
}

/**
 * The notebook a "Continue in Skylab" button opens (2026-12-27): the one
 * Nova named in the home's folder, or a new one by that name, the folder
 * made the first time as the paper's card makes it.
 *
 * @param home The folder's owner.
 * @param notebook The notebook Nova named: its path below the folder, or a
 *   new name.
 * @returns The notebook's path, and whether it was just made.
 */
export function handoffSkylabNotebook(
  home: SkylabHome,
  notebook: string,
): Promise<{ path: string; created: boolean }> {
  return call('/api/skylab/handoff', { method: 'POST', body: { ...home, notebook } })
}

/** The paper a Skylab folder belongs to. */
export interface SkylabPaper {
  id: string
  /** What it's read by: its arXiv id when known. */
  ref: string
  title: string
  /** The exploration whose folder it's in, when known. */
  exploration?: string
  /** A library source's folder (2026-12-22): the source's id; `id` and
   *  `ref` are then its `source:<id>`. */
  source?: string
}

/**
 * The paper a file's folder belongs to (v9.21.0): what a section Nova names
 * in an answer about the file links to.
 *
 * @param path The file's workspace-relative path.
 * @returns The paper, or null outside a paper's folder.
 */
export async function fetchSkylabPaper(path: string): Promise<SkylabPaper | null> {
  const { paper } = await call<{ paper: SkylabPaper | null }>(
    `/api/skylab/paper?path=${encodeURIComponent(path)}`,
  )
  return paper
}

/** An exploration whose chats asked Nova about a file. */
export interface SkylabChats {
  id: string
  name: string
  /** The questions it asked beside the file. */
  questions: number
  /** The chat that asked most, shown when following there. */
  chat?: string | null
}

/** A file's chats, and the exploration it was made in. */
export interface SkylabFileChats {
  /** The explorations whose chats asked Nova about it. */
  explorations: SkylabChats[]
  /** The one whose folder it's in, saved: where it was made. */
  home: { id: string; name: string; chat: string | null } | null
}

/**
 * The explorations whose chats asked Nova about a file (v9.21.0): Skylab is
 * global but chats are each exploration's, so this is how Nova's panel
 * points back to a file's earlier conversation.
 *
 * @param path The file's workspace-relative path.
 * @returns They, most recently updated first, and the one it was made in.
 */
export async function fetchSkylabChats(path: string): Promise<SkylabFileChats> {
  const { explorations, home } = await call<SkylabFileChats>(
    `/api/skylab/chats?path=${encodeURIComponent(path)}`,
  )
  return { explorations, home: home ?? null }
}

// --- Notebooks (v9.19.0): one kernel per open notebook, on the Jupyter server ---

/** The Jupyter server Skylab works on (`GET /api/skylab/server`, v10.25.0). */
export interface SkylabServer {
  /** Its `host:port`, or null when none is set: Skylab is off until one is. */
  server: string | null
  /** False on an install without the `lab` extra, which can't run code. */
  lab: boolean
}

/** What a Jupyter server said when Settings checked it. */
export interface KernelServerCheck {
  /** Its default kernel (`python3`). */
  kernel: string
  /** Its `host:port`. */
  host: string
  /**
   * Whether it keeps hidden files (v10.25.0): Skylab marks whose each folder
   * is with one, so a server that refuses them needs
   * `--ContentsManager.allow_hidden=True`.
   */
  hidden: boolean
  /** Why the address isn't safe (plain http off this machine), or null. */
  warning: string | null
}

/** A kernel request the server refused, with what the notebook should do about it. */
export class KernelRequestError extends Error {
  status: number
  /** No Jupyter server is set (409, v10.25.0). */
  noServer: boolean
  /** The install lacks the `lab` extra (503). */
  missingExtra: boolean

  /**
   * @param message The server's message.
   * @param status The HTTP status.
   * @param noServer No Jupyter server is set.
   * @param missingExtra The `lab` extra is missing.
   */
  constructor(message: string, status: number, noServer: boolean, missingExtra: boolean) {
    super(message)
    this.name = 'KernelRequestError'
    this.status = status
    this.noServer = noServer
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
  const res = await request(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok)
    throw new KernelRequestError(
      data.error || `Request failed (${res.status})`,
      res.status,
      Boolean(data.noServer),
      data.extra === 'lab',
    )
  return data as Result
}

/**
 * The Jupyter server Skylab works on, if one is set.
 *
 * @returns The server's `host:port` (or null), and whether code can run.
 */
export function fetchSkylabServer(): Promise<SkylabServer> {
  return kernelCall('/api/skylab/server')
}

/**
 * Whether a Jupyter server answers and takes its token, before Settings
 * saves it (v10.18.0).
 *
 * @param url Its address, as typed or pasted (a `?token=` in it counts).
 * @param token Its token.
 * @returns What it said.
 * @throws {KernelRequestError} When it can't be reached or refuses the token.
 */
export function checkKernelServer(url: string, token: string): Promise<KernelServerCheck> {
  return kernelCall('/api/skylab/kernel-server/check', { url, token })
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
  const res = await request(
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

// --- IDE intelligence (v9.20.0): squiggles, completion, docs, and opening in an IDE ---

/** One problem ruff found in a notebook, placed in its cell. */
export interface LintDiagnostic {
  /** 0-based index among all the notebook's cells, Markdown included. */
  cell: number
  /** 1-based row and column inside the cell. */
  start: { row: number; column: number }
  end: { row: number; column: number }
  code: string
  message: string
  severity: 'error' | 'warning'
}

/**
 * Lint a notebook's code cells (ruff), as the editor holds it.
 *
 * @param content The notebook's `.ipynb` text, unsaved edits included.
 * @returns Its problems, by cell.
 */
export async function lintSkylabNotebook(content: string): Promise<LintDiagnostic[]> {
  return (await kernelCall<{ diagnostics: LintDiagnostic[] }>('/api/skylab/lint', { content }))
    .diagnostics
}

/** What the kernel suggests at the cursor. */
export interface KernelCompletion {
  matches: string[]
  /** The span of the code the suggestions replace. */
  start: number
  end: number
  /** Each suggestion's kind where the kernel says (`function`, `class`…). */
  types: Record<string, string>
}

/**
 * What could be typed at the cursor, from the notebook's live kernel.
 *
 * @param kernel The notebook's kernel.
 * @param code The cell's source.
 * @param cursor The cursor's offset in it.
 * @returns The suggestions.
 */
export function completeSkylabCode(
  kernel: string,
  code: string,
  cursor: number,
): Promise<KernelCompletion> {
  return kernelCall(`/api/skylab/kernels/${encodeURIComponent(kernel)}/complete`, { code, cursor })
}

/**
 * The docs for the name at the cursor, from the notebook's live kernel.
 *
 * @param kernel The notebook's kernel.
 * @param code The cell's source.
 * @param cursor The cursor's offset in it.
 * @returns The signature and docstring (ANSI-coloured), or null.
 */
export async function inspectSkylabCode(
  kernel: string,
  code: string,
  cursor: number,
): Promise<string | null> {
  return (
    await kernelCall<{ text: string | null }>(
      `/api/skylab/kernels/${encodeURIComponent(kernel)}/inspect`,
      { code, cursor },
    )
  ).text
}
