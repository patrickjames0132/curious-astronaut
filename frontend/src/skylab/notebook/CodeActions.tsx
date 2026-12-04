/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The buttons under a code block in Nova's answer about a notebook (v9.21.0,
 * the Lab's stage 4): **Insert as new cell** and **Replace cell n**. The cell
 * is the one the block's fence names (`python cell=3`, `novaEdits`), else the
 * one the question was asked from. Either first shows the change, line by
 * line (`diff`), and changes nothing until confirmed; nothing ever runs.
 * Applied to the notebook on screen (`skylab/onScreen`), which saves it as
 * any edit.
 *
 * Under the "Automatic" setting the answer's edits are already made when it
 * ends (`useSkylabView`); a block whose edit stands says so, with an Undo.
 *
 * `CodeActionsContext` carries them to `teacher/transcript/AnswerMarkdown`,
 * which asks for them under each Python block; Teacher provides it only
 * around answers to questions asked beside the notebook on screen.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createContext, useState, type ReactNode } from 'react'
import { fileOnScreen, useFileOnScreen } from '../onScreen'
import { lineDiff } from './diff'
import {
  appliedFor,
  fenceTarget,
  insertCell,
  rememberApplied,
  replaceCell,
  undoApplied,
  useAppliedVersion,
} from './novaEdits'
import './notebook.css'

/** Renders the buttons under one code block, given its code and fence label;
 *  null: none. */
export type CodeActionsRenderer = ((code: string, meta?: string) => ReactNode) | null

/** What `AnswerMarkdown` asks for under a Python block. */
export const CodeActionsContext = createContext<CodeActionsRenderer>(null)

/**
 * The buttons for one code block.
 *
 * @param props Component props.
 * @param props.code The block's code.
 * @param props.meta The fence's label after the language: `cell=3`, `new`.
 * @param props.cellId The cell the question was asked from, if any: where a
 *   new cell goes, and what Replace changes when the fence names no cell.
 * @returns The buttons, and the change preview when one is pressed.
 */
export function CodeActions({
  code,
  meta,
  cellId,
}: {
  code: string
  meta?: string
  cellId?: string
}) {
  const [previewing, setPreviewing] = useState<'insert' | 'replace' | null>(null)
  const [done, setDone] = useState<string | null>(null)
  useAppliedVersion()
  const file = useFileOnScreen() ?? fileOnScreen()
  const cells = file?.cells
  if (!file || !cells) return null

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
  const afterId = focusNumber > 0 ? (cellId ?? null) : null

  const applied = appliedFor(file.path, code)
  if (applied)
    return (
      <div className="nb-code-actions">
        <span className="nb-code-done" role="status">
          {applied.label}
        </span>
        <button
          type="button"
          onClick={() => {
            undoApplied(file.path, code)
            setDone('Undone.')
          }}
          title="Put the notebook back as it was before this change"
        >
          Undo
        </button>
      </div>
    )

  const confirm = () => {
    const made =
      previewing === 'replace' && replaceId
        ? replaceCell(cells, replaceId, code)
        : insertCell(cells, afterId, code).applied
    rememberApplied(file.path, code, made)
    setPreviewing(null)
    setDone(null)
  }

  return (
    <div className="nb-code-actions">
      <button
        type="button"
        onClick={() => setPreviewing('insert')}
        title={
          focusNumber > 0
            ? `See the new cell, then add it after cell ${focusNumber}`
            : 'See the new cell, then add it at the end'
        }
      >
        Insert as new cell…
      </button>
      {replaceable && (
        <button
          type="button"
          onClick={() => setPreviewing('replace')}
          title={`See what changes in cell ${number}, then replace it`}
        >
          Replace cell {number}…
        </button>
      )}
      {done && (
        <span className="nb-code-done" role="status">
          {done}
        </span>
      )}
      {previewing && (
        <div
          className="nb-diff"
          role="dialog"
          aria-label={previewing === 'replace' ? `Replace cell ${number}` : 'Insert as new cell'}
        >
          <p className="nb-diff-title">
            {previewing === 'replace'
              ? `Replace cell ${number} with this?`
              : focusNumber > 0
                ? `Add this after cell ${focusNumber}?`
                : 'Add this at the end?'}
          </p>
          <pre className="nb-diff-lines">
            {lineDiff(previewing === 'replace' ? (before ?? '') : '', code)
              .filter((line) => previewing === 'replace' || line.kind !== 'removed')
              .map((line, index) => (
                <span key={index} className={`nb-diff-${line.kind}`}>
                  {line.kind === 'added' ? '+ ' : line.kind === 'removed' ? '− ' : '  '}
                  {line.text}
                  {'\n'}
                </span>
              ))}
          </pre>
          <div className="nb-diff-actions">
            <button type="button" className="nb-diff-confirm" onClick={confirm}>
              {previewing === 'replace' ? 'Replace' : 'Insert'}
            </button>
            <button type="button" onClick={() => setPreviewing(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
