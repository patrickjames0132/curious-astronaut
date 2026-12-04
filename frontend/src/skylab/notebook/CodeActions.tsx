/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The buttons under a block in Nova's answer about a file in Skylab
 * (v9.21.0, the Lab's stage 4). Nova's changes are proposals, as in
 * Windsurf: shown inline in the file, red and green, and made only when
 * accepted (`skylab/proposals`). Under a block, then:
 *
 * - **waiting**: **Accept**, **Reject** and **Show** (scrolls the file to it
 *   and makes it glow), on one line, where it waits in their tooltips;
 * - **accepted**: what it did, with **Undo**;
 * - **not proposed** (a block whose fence names no place, or one rejected or
 *   undone): **Insert as new cell** and **Replace cell n** beside a notebook,
 *   **Add to note** and **Replace note** beside a note, each proposing it.
 *
 * An answer's labelled blocks are proposed on their own, each as soon as it
 * is written (`useSkylabView`'s `proposeAnswer`), so Accept and Reject show
 * while Nova is still writing; until then, and for an unlabelled block until
 * the answer ends, the block shows nothing. Acting needs the file on screen; from
 * anywhere else the block offers to open it. Nothing ever runs.
 *
 * `CodeActionsContext` carries them to `teacher/transcript/AnswerMarkdown`,
 * which asks for them under each Python or Markdown block; Teacher provides
 * it only around answers to questions asked in Skylab.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createContext, type ReactNode } from 'react'
import { useFileOnScreen, type SkylabFile } from '../onScreen'
import { requestSkylabOpen } from '../openRequest'
import {
  accept,
  pendingIn,
  propose,
  proposalFor,
  reject,
  undo,
  useProposals,
  type Proposal,
} from '../proposals'
import { MARKDOWN, cellTypeOf, fenceTarget, noteTarget } from './novaEdits'
import './notebook.css'

/** Renders the buttons under one block, given its code, fence label and
 *  language; null: none. */
export type CodeActionsRenderer =
  | ((code: string, meta?: string, language?: string) => ReactNode)
  | null

/** What `AnswerMarkdown` asks for under a Python or Markdown block. */
export const CodeActionsContext = createContext<CodeActionsRenderer>(null)

/** How long a shown proposal glows, in ms. */
export const SHOW_GLOW_MS = 1400

/**
 * Scroll a proposal into view in the file, once it's drawn, and make it
 * glow a moment so the eye lands on it (Patrick asked what Show did: the
 * scroll alone was easy to miss when it was already in view).
 *
 * @param id The proposal.
 */
export function showProposal(id: string): void {
  requestAnimationFrame(() => {
    const element = document.querySelector<HTMLElement>(`[data-proposal="${id}"]`)
    if (!element) return
    element.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    element.classList.remove('proposal-shown')
    void element.offsetWidth // restart the glow if it's already running
    element.classList.add('proposal-shown')
    window.setTimeout(() => element.classList.remove('proposal-shown'), SHOW_GLOW_MS)
  })
}

/**
 * Where a proposal waits, in words.
 *
 * @param proposal The proposal.
 * @param file The file on screen, if it's this one: for a cell's number.
 * @returns E.g. "A change to cell 3", "A new Markdown cell".
 */
function whereOf(proposal: Proposal, file: SkylabFile | null): string {
  const { change } = proposal
  if (change.kind === 'cell') {
    const number = file?.cells?.number(change.cellId) ?? 0
    return number > 0 ? `A change to cell ${number}` : 'A change to a cell'
  }
  if (change.kind === 'new-cell')
    return change.cellType === 'markdown' ? 'A new Markdown cell' : 'A new code cell'
  return change.mode === 'append' ? 'An addition to the note' : 'A new version of the note'
}

/**
 * The buttons for one block.
 *
 * @param props Component props.
 * @param props.path The file the question was asked about.
 * @param props.code The block's code (or Markdown).
 * @param props.meta The fence's label after the language: `cell=3`, `new`,
 *   `append`, `note`.
 * @param props.language The fence's language, '' for none.
 * @param props.cellId The cell the question was asked from, if any: where a
 *   new cell goes, and what Replace changes when the fence names no cell.
 * @param props.writing Whether Nova is still writing the answer: a block not
 *   yet proposed then shows nothing, since a labelled one is proposed the
 *   moment its fence closes and an unlabelled one waits for the end.
 * @returns The buttons, or nothing for a block that isn't a change to the file.
 */
export function CodeActions({
  writing = false,
  path,
  code,
  meta,
  language = 'python',
  cellId,
}: {
  writing?: boolean
  path: string
  code: string
  meta?: string
  language?: string
  cellId?: string
}) {
  useProposals()
  const shown = useFileOnScreen()
  const file = shown?.path === path ? shown : null
  const notebook = /\.ipynb$/i.test(path)
  const cellType = notebook ? cellTypeOf(language, meta) : null
  const noteBlock = !notebook && (MARKDOWN.test(language) || (!language && !!noteTarget(meta)))
  if (!cellType && !noteBlock) return null
  const name =
    path
      .split('/')
      .pop()
      ?.replace(/\.(md|ipynb)$/i, '') ?? path
  const open = (
    <button type="button" onClick={() => requestSkylabOpen(path)} title={`Open ${name} in Skylab`}>
      Open {name}
    </button>
  )

  const proposal = proposalFor(path, code)
  if (proposal?.status === 'pending')
    return (
      // Just the buttons, on one line (Patrick): what waits is in their tooltips.
      <div className="nb-code-actions" role="group" aria-label={whereOf(proposal, file)}>
        {file ? (
          <>
            <button
              type="button"
              className="nb-accept"
              onClick={() => accept(proposal.id)}
              title={`Make this change: ${whereOf(proposal, file).toLowerCase()}`}
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() => reject(proposal.id)}
              title="Turn it down; the file stays as it is"
            >
              Reject
            </button>
            <button
              type="button"
              onClick={() => showProposal(proposal.id)}
              title={`Scroll the ${/\.ipynb$/i.test(path) ? 'notebook' : 'note'} to this change`}
            >
              Show
            </button>
          </>
        ) : (
          open
        )}
      </div>
    )
  if (proposal?.status === 'accepted')
    return (
      <div className="nb-code-actions">
        <span className="nb-code-done" role="status">
          {proposal.label}
        </span>
        {file ? (
          <button
            type="button"
            onClick={() => undo(proposal.id)}
            title="Put the file back as it was before this change"
          >
            Undo
          </button>
        ) : (
          open
        )}
      </div>
    )

  // Still being written: no Insert under a block that's about to be proposed.
  if (writing && !proposal) return null
  const rejected = proposal?.status === 'rejected' && (
    <span className="nb-code-done" role="status">
      Rejected.
    </span>
  )
  if (!file)
    return (
      <div className="nb-code-actions">
        {rejected}
        {open}
      </div>
    )
  const offer = (made: Proposal) => showProposal(made.id)

  if (notebook && file.cells && cellType) {
    const cells = file.cells
    const target = fenceTarget(meta)
    const focusNumber = cellId ? cells.number(cellId) : 0
    // The cell Replace changes: the fence's, else the one asked from.
    const replaceId =
      target?.kind === 'replace'
        ? cells.idAt(target.number)
        : target?.kind === 'insert'
          ? undefined
          : focusNumber > 0
            ? cellId
            : undefined
    const number = replaceId ? cells.number(replaceId) : 0
    const before = replaceId ? cells.source(replaceId) : undefined
    const replaceable = number > 0 && before !== undefined && before !== code
    // Where Insert puts it: after the cell the fence names (`new after=7`),
    // else after the cell the question was asked from, else at the end.
    const namedAfter =
      target?.kind === 'insert' && target.after ? cells.idAt(target.after) : undefined
    const afterId = namedAfter ?? (focusNumber > 0 ? (cellId ?? null) : null)
    const afterNumber = afterId ? cells.number(afterId) : 0
    return (
      <div className="nb-code-actions">
        {rejected}
        <button
          type="button"
          onClick={() => offer(propose(path, code, { kind: 'new-cell', afterId, cellType }))}
          title={
            (afterNumber > 0
              ? `Propose it as a new cell after cell ${afterNumber}`
              : 'Propose it as a new cell at the end') + ', to accept or reject there'
          }
        >
          Insert as new cell
        </button>
        {replaceable && replaceId && (
          <button
            type="button"
            onClick={() => offer(propose(path, code, { kind: 'cell', cellId: replaceId }))}
            title={`Show the change in cell ${number}, to accept or reject there`}
          >
            Replace cell {number}
          </button>
        )}
      </div>
    )
  }
  if (file.note) {
    const target = noteTarget(meta)
    const now = file.note.text().trim()
    const replaceable = now !== '' && now !== code.trim()
    const add = (
      <button
        key="append"
        type="button"
        onClick={() => offer(propose(path, code, { kind: 'note', mode: 'append' }))}
        title="Show it at the end of the note, to accept or reject there"
      >
        Add to note
      </button>
    )
    const replace = replaceable && (
      <button
        key="replace"
        type="button"
        onClick={() => offer(propose(path, code, { kind: 'note', mode: 'replace' }))}
        title="Show the note rewritten as this, to accept or reject there"
      >
        Replace note
      </button>
    )
    // A note shows one proposal at a time: a new one waits behind the rest.
    const waiting = pendingIn(path).length > 0
    return (
      <div className="nb-code-actions">
        {rejected}
        {waiting && <span className="nb-code-done">Another change is waiting in the note.</span>}
        {target === 'replace' ? [replace, add] : [add, replace]}
      </div>
    )
  }
  return null
}
