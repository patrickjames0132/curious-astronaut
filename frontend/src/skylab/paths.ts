/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Small pure rules over Skylab's workspace-relative paths (`/`-separated, ""
 * for the top): parents, ancestors, the folder a new note goes in, finding an
 * entry in the tree, and the name a row shows.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { SkylabEntry } from '../api'

/**
 * The folder a path sits in.
 *
 * @param path A workspace-relative path.
 * @returns Its parent ("" at the top).
 */
export function parentOf(path: string): string {
  const cut = path.lastIndexOf('/')
  return cut < 0 ? '' : path.slice(0, cut)
}

/**
 * Every folder above a path and the path itself, outermost first: what has to
 * be expanded for it to show in the tree.
 *
 * @param path A workspace-relative path.
 * @returns `a`, `a/b`, `a/b/c` for `a/b/c`; nothing for the top.
 */
export function lineage(path: string): string[] {
  const parts = path.split('/').filter(Boolean)
  return parts.map((_, index) => parts.slice(0, index + 1).join('/'))
}

/**
 * The entry at a path, anywhere in the tree.
 *
 * @param entries The tree.
 * @param path The path to find.
 * @returns The entry, or undefined when nothing is there.
 */
export function findEntry(entries: SkylabEntry[], path: string): SkylabEntry | undefined {
  for (const entry of entries) {
    if (entry.path === path) return entry
    if (entry.children && path.startsWith(`${entry.path}/`)) {
      const found = findEntry(entry.children, path)
      if (found) return found
    }
  }
  return undefined
}

/**
 * Where "New note" and "New folder" put things: the selected folder, else the
 * folder the selected note is in, else the top.
 *
 * @param entries The tree.
 * @param selected The selected path, if any.
 * @returns The target folder's path.
 */
export function targetFolder(entries: SkylabEntry[], selected: string | null): string {
  if (!selected) return ''
  const entry = findEntry(entries, selected)
  if (!entry) return ''
  return entry.kind === 'folder' ? entry.path : parentOf(entry.path)
}

/**
 * The name a row shows: a note without its `.md`, a notebook without its
 * `.ipynb`, anything else as it is.
 *
 * @param entry The entry.
 * @returns Its label.
 */
export function rowName(entry: SkylabEntry): string {
  if (entry.kind === 'note') return entry.name.replace(/\.md$/i, '')
  if (entry.kind === 'notebook') return entry.name.replace(/\.ipynb$/i, '')
  return entry.name
}

/**
 * Whether a path is an entry itself or sits somewhere beneath it.
 *
 * @param path The path to test (null is never within).
 * @param entry The entry's path.
 * @returns True for the entry and everything inside it.
 */
export function isWithin(path: string | null, entry: string): boolean {
  return path !== null && (path === entry || path.startsWith(`${entry}/`))
}

/**
 * Where a path moves to when something above it is renamed.
 *
 * @param path The path that may sit under the renamed entry.
 * @param from The renamed entry's old path.
 * @param to Its new path.
 * @returns The path, rewritten if it was `from` or under it.
 */
export function movedPath(path: string, from: string, to: string): string {
  if (path === from) return to
  return path.startsWith(`${from}/`) ? `${to}${path.slice(from.length)}` : path
}

/**
 * The rows on screen, top to bottom: every entry, and a folder's children
 * only while it's unfolded. A ⇧-click picks a run of these (v9.54.0).
 *
 * @param entries The tree.
 * @param expanded The unfolded folders, by path.
 * @returns Their paths, in order.
 */
export function visibleRows(entries: SkylabEntry[], expanded: Set<string>): string[] {
  return entries.flatMap((entry) => [
    entry.path,
    ...(entry.kind === 'folder' && expanded.has(entry.path) && entry.children
      ? visibleRows(entry.children, expanded)
      : []),
  ])
}
