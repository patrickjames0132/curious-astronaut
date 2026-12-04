/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Nova's proposed changes to the files in Skylab (v9.21.0), as Windsurf
 * does it (Patrick): a change Nova writes is never made until the reader
 * accepts it. It waits in the file, shown inline as a diff (a cell's lines
 * red and green, a new cell in green, a note's change in place), with
 * **Accept** and **Reject** there and under the block in Nova's answer.
 *
 * One registry, read by both: the editors show a file's pending proposals
 * (`pendingIn`), and an answer's block finds its own (`proposalFor`, by
 * file and code). An accepted change keeps its Undo. In memory only, this
 * session: a proposal means something only against the file as it is now,
 * and the answer's buttons can always propose it again.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useSyncExternalStore } from 'react'
import { fileOnScreen } from './onScreen'
import { appended, type NoteTarget, type ProposedCellType } from './notebook/novaEdits'

/** What a proposal would change. */
export type ProposalChange =
  /** A cell's source, replaced. */
  | { kind: 'cell'; cellId: string }
  /** A new cell after another (null: at the end). */
  | { kind: 'new-cell'; afterId: string | null; cellType: ProposedCellType }
  /** A note, added to or replaced. */
  | { kind: 'note'; mode: NoteTarget }

/** One change Nova proposed. */
export interface Proposal {
  id: string
  /** The file it's for. */
  path: string
  /** The block's text: the cell's source, or the note's Markdown. */
  code: string
  change: ProposalChange
  status: 'pending' | 'accepted' | 'rejected'
  /** Its order among all proposals, for new cells' order. */
  seq: number
  /** Once accepted: what it did, and how to take it back. */
  label?: string
  undo?: () => void
  /** Once accepted, a new cell's id. */
  madeId?: string
}

const proposals = new Map<string, Proposal>()
const listeners = new Set<() => void>()
let version = 0
let made = 0

/** Tell the editors and the answers something changed. */
function changed() {
  version++
  listeners.forEach((listener) => listener())
}

/**
 * Propose a change to a file. A pending proposal of the same block for the
 * same file is returned as it is, so an answer can't propose twice.
 *
 * @param path The file.
 * @param code The block's text.
 * @param change What it would change.
 * @returns The proposal.
 */
export function propose(path: string, code: string, change: ProposalChange): Proposal {
  const existing = proposalFor(path, code)
  if (existing?.status === 'pending') return existing
  made++
  const proposal: Proposal = { id: `p${made}`, path, code, change, status: 'pending', seq: made }
  proposals.set(proposal.id, proposal)
  changed()
  return proposal
}

/**
 * The latest proposal of a block for a file, whatever became of it.
 *
 * @param path The file.
 * @param code The block's text.
 * @returns It, or undefined when the block was never proposed.
 */
export function proposalFor(path: string, code: string): Proposal | undefined {
  let latest: Proposal | undefined
  for (const proposal of proposals.values())
    if (proposal.path === path && proposal.code === code) latest = proposal
  return latest
}

/**
 * A file's proposals still waiting, in the order they were made.
 *
 * @param path The file.
 * @returns They.
 */
export function pendingIn(path: string): Proposal[] {
  return [...proposals.values()].filter(
    (proposal) => proposal.path === path && proposal.status === 'pending',
  )
}

/**
 * The cell a new cell goes after: after the new cells proposed with it
 * before it and already accepted, so a run of them keeps its order however
 * they're accepted; else after the cell it was proposed after; else (that
 * cell gone, or none) at the end.
 *
 * @param proposal A new cell's proposal.
 * @param numberOf A cell's 1-based number by id, 0 when it's gone.
 * @returns The cell to follow, or null for the end.
 */
export function anchorOf(proposal: Proposal, numberOf: (cellId: string) => number): string | null {
  if (proposal.change.kind !== 'new-cell') return null
  const { afterId } = proposal.change
  let anchor = afterId && numberOf(afterId) > 0 ? afterId : null
  for (const other of proposals.values()) {
    if (
      other.path === proposal.path &&
      other.status === 'accepted' &&
      other.change.kind === 'new-cell' &&
      other.change.afterId === afterId &&
      other.seq < proposal.seq &&
      other.madeId &&
      numberOf(other.madeId) > 0
    )
      anchor = other.madeId
  }
  return anchor
}

/**
 * Make a proposed change, in the file on screen.
 *
 * @param id The proposal.
 * @returns Whether it was made (not when its file isn't on screen, or its
 *   cell is gone).
 */
export function accept(id: string): boolean {
  const proposal = proposals.get(id)
  const file = fileOnScreen()
  if (!proposal || proposal.status !== 'pending' || file?.path !== proposal.path) return false
  const { change, code } = proposal
  if (change.kind === 'cell' && file.cells) {
    const cells = file.cells
    const before = cells.source(change.cellId)
    if (before === undefined) return false
    const number = cells.number(change.cellId)
    cells.replace(change.cellId, code)
    proposal.label = `Cell ${number} changed.`
    proposal.undo = () => cells.replace(change.cellId, before)
  } else if (change.kind === 'new-cell' && file.cells) {
    const cells = file.cells
    const cellId = cells.insertAfter(anchorOf(proposal, cells.number), code, change.cellType)
    proposal.madeId = cellId
    proposal.label = `Added as cell ${cells.number(cellId)}.`
    proposal.undo = () => cells.remove(cellId)
  } else if (change.kind === 'note' && file.note) {
    const note = file.note
    const before = note.text()
    const after = change.mode === 'append' ? appended(before, code) : `${code}\n`
    note.write(after)
    proposal.label = change.mode === 'append' ? 'Added to the note.' : 'Note replaced.'
    // Only while the note is as this left it: a later edit isn't undone.
    proposal.undo = () => {
      if (note.text() === after) note.write(before)
    }
  } else return false
  proposal.status = 'accepted'
  changed()
  return true
}

/**
 * Turn a proposed change down; the file stays as it is.
 *
 * @param id The proposal.
 */
export function reject(id: string): void {
  const proposal = proposals.get(id)
  if (!proposal || proposal.status !== 'pending') return
  proposal.status = 'rejected'
  changed()
}

/**
 * Take an accepted change back, and forget it, so its block can propose it
 * again.
 *
 * @param id The proposal.
 */
export function undo(id: string): void {
  const proposal = proposals.get(id)
  if (!proposal || proposal.status !== 'accepted') return
  proposal.undo?.()
  proposals.delete(id)
  changed()
}

/**
 * Accept, or reject, every change waiting in a file.
 *
 * @param path The file.
 * @param take Accept (true) or reject (false).
 */
export function settleAll(path: string, take: boolean): void {
  for (const proposal of pendingIn(path)) {
    if (take) accept(proposal.id)
    else reject(proposal.id)
  }
}

/**
 * Re-render when a proposal is made, accepted, rejected or undone.
 *
 * @returns A number that changes with every one.
 */
export function useProposals(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => version,
    () => version,
  )
}

/**
 * A file or folder moved: its proposals, and those of anything under it,
 * follow it (v9.21.0).
 *
 * @param from Where it was.
 * @param to Where it is now.
 */
export function moveProposals(from: string, to: string): void {
  let moved = false
  for (const proposal of proposals.values()) {
    const path =
      proposal.path === from
        ? to
        : proposal.path.startsWith(`${from}/`)
          ? `${to}${proposal.path.slice(from.length)}`
          : null
    if (path) {
      proposal.path = path
      moved = true
    }
  }
  if (moved) changed()
}

/** Forget every proposal (the tests' clean slate). */
export function clearProposals(): void {
  proposals.clear()
  changed()
}
