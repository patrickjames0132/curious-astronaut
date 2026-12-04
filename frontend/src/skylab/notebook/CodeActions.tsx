/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The buttons under a block in Nova's answer about the file open in Skylab
 * (v9.21.0, the Lab's stage 4). Beside a notebook, under Python: **Insert as
 * new cell** and **Replace cell n**, the cell being the one the block's
 * fence names (`python cell=3`, `novaEdits`), else the one the question was
 * asked from. Beside a note, under Markdown: **Add to note** and **Replace
 * note** (`markdown append`, `markdown note`). Each first shows the change,
 * line by line (`diff`), and changes nothing until confirmed; a change made
 * offers its Undo; nothing ever runs. Applied to the file on screen
 * (`skylab/onScreen`), which saves it as any edit.
 *
 * Under the "Automatic" setting the answer's edits are already made when it
 * ends (`useSkylabView`); a block whose edit stands says so, with an Undo.
 *
 * `CodeActionsContext` carries them to `teacher/transcript/AnswerMarkdown`,
 * which asks for them under each Python or Markdown block; Teacher provides
 * it only around answers to questions asked beside the file on screen.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createContext, useState, type ReactNode } from 'react'
import { fileOnScreen, useFileOnScreen, type SkylabCells, type SkylabNote } from '../onScreen'
import { lineDiff } from './diff'
import {
  MARKDOWN,
  PYTHON,
  appliedFor,
  editNote,
  fenceTarget,
  insertCell,
  noteTarget,
  rememberApplied,
  replaceCell,
  undoApplied,
  useAppliedVersion,
  type AppliedEdit,
} from './novaEdits'
import './notebook.css'

/** Renders the buttons under one block, given its code, fence label and
 *  language; null: none. */
export type CodeActionsRenderer =
  | ((code: string, meta?: string, language?: string) => ReactNode)
  | null

/** What `AnswerMarkdown` asks for under a Python or Markdown block. */
export const CodeActionsContext = createContext<CodeActionsRenderer>(null)

/**
 * A change, shown line by line before it's made.
 *
 * @param props Component props.
 * @param props.title The question it asks ("Replace cell 3 with this?").
 * @param props.name The dialog's accessible name.
 * @param props.before The text now ('' for something new).
 * @param props.after The text after.
 * @param props.confirm The confirm button's word.
 * @param props.onConfirm Makes the change.
 * @param props.onCancel Closes it unchanged.
 * @returns The preview.
 */
function ChangePreview({
  title,
  name,
  before,
  after,
  confirm,
  onConfirm,
  onCancel,
}: {
  title: string
  name: string
  before: string
  after: string
  confirm: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <div className="nb-diff" role="dialog" aria-label={name}>
      <p className="nb-diff-title">{title}</p>
      <pre className="nb-diff-lines">
        {lineDiff(before, after)
          .filter((line) => before !== '' || line.kind !== 'removed')
          .map((line, index) => (
            <span key={index} className={`nb-diff-${line.kind}`}>
              {line.kind === 'added' ? '+ ' : line.kind === 'removed' ? '− ' : '  '}
              {line.text}
              {'\n'}
            </span>
          ))}
      </pre>
      <div className="nb-diff-actions">
        <button type="button" className="nb-diff-confirm" onClick={onConfirm}>
          {confirm}
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}

/**
 * A block whose change stands: what it did, and its Undo.
 *
 * @param props Component props.
 * @param props.path The file it changed.
 * @param props.code The block.
 * @param props.applied What it did.
 * @returns The status and the button.
 */
function Applied({ path, code, applied }: { path: string; code: string; applied: AppliedEdit }) {
  return (
    <div className="nb-code-actions">
      <span className="nb-code-done" role="status">
        {applied.label}
      </span>
      <button
        type="button"
        onClick={() => undoApplied(path, code)}
        title="Put the file back as it was before this change"
      >
        Undo
      </button>
    </div>
  )
}

/**
 * The buttons for one block, for whichever file is on screen.
 *
 * @param props Component props.
 * @param props.code The block's code (or Markdown).
 * @param props.meta The fence's label after the language: `cell=3`, `new`,
 *   `append`, `note`.
 * @param props.language The fence's language, '' for none.
 * @param props.cellId The cell the question was asked from, if any: where a
 *   new cell goes, and what Replace changes when the fence names no cell.
 * @returns The buttons, or nothing for a block that doesn't fit the file.
 */
export function CodeActions({
  code,
  meta,
  language = 'python',
  cellId,
}: {
  code: string
  meta?: string
  language?: string
  cellId?: string
}) {
  useAppliedVersion()
  const file = useFileOnScreen() ?? fileOnScreen()
  if (!file) return null
  const applied = appliedFor(file.path, code)
  if (file.cells && (PYTHON.test(language) || (!language && fenceTarget(meta)))) {
    if (applied) return <Applied path={file.path} code={code} applied={applied} />
    return (
      <CellActions path={file.path} cells={file.cells} code={code} meta={meta} cellId={cellId} />
    )
  }
  if (file.note && (MARKDOWN.test(language) || (!language && noteTarget(meta)))) {
    if (applied) return <Applied path={file.path} code={code} applied={applied} />
    return <NoteActions path={file.path} note={file.note} text={code} meta={meta} />
  }
  return null
}

/**
 * Insert and Replace for a Python block, beside a notebook.
 *
 * @param props Component props.
 * @param props.path The notebook's path.
 * @param props.cells Its cells.
 * @param props.code The block's code.
 * @param props.meta The fence's label.
 * @param props.cellId The cell the question was asked from, if any.
 * @returns The buttons, and the preview when one is pressed.
 */
function CellActions({
  path,
  cells,
  code,
  meta,
  cellId,
}: {
  path: string
  cells: SkylabCells
  code: string
  meta?: string
  cellId?: string
}) {
  const [previewing, setPreviewing] = useState<'insert' | 'replace' | null>(null)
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

  const confirm = () => {
    const made =
      previewing === 'replace' && replaceId
        ? replaceCell(cells, replaceId, code)
        : insertCell(cells, afterId, code).applied
    rememberApplied(path, code, made)
    setPreviewing(null)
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
      {previewing && (
        <ChangePreview
          name={previewing === 'replace' ? `Replace cell ${number}` : 'Insert as new cell'}
          title={
            previewing === 'replace'
              ? `Replace cell ${number} with this?`
              : focusNumber > 0
                ? `Add this after cell ${focusNumber}?`
                : 'Add this at the end?'
          }
          before={previewing === 'replace' ? (before ?? '') : ''}
          after={code}
          confirm={previewing === 'replace' ? 'Replace' : 'Insert'}
          onConfirm={confirm}
          onCancel={() => setPreviewing(null)}
        />
      )}
    </div>
  )
}

/**
 * Add to the note and Replace the note, for a Markdown block beside a note.
 *
 * @param props Component props.
 * @param props.path The note's path.
 * @param props.note The note.
 * @param props.text The block's Markdown.
 * @param props.meta The fence's label: `append` or `note` puts its button first.
 * @returns The buttons, and the preview when one is pressed.
 */
function NoteActions({
  path,
  note,
  text,
  meta,
}: {
  path: string
  note: SkylabNote
  text: string
  meta?: string
}) {
  const [previewing, setPreviewing] = useState<'append' | 'replace' | null>(null)
  const target = noteTarget(meta)
  const now = note.text()
  const empty = now.trim() === ''
  const replaceable = !empty && now.trim() !== text.trim()

  const confirm = () => {
    if (!previewing) return
    rememberApplied(path, text, editNote(note, previewing, text))
    setPreviewing(null)
  }

  const add = (
    <button
      key="append"
      type="button"
      onClick={() => setPreviewing('append')}
      title="See it at the end of the note, then add it"
    >
      Add to note…
    </button>
  )
  const replace = replaceable && (
    <button
      key="replace"
      type="button"
      onClick={() => setPreviewing('replace')}
      title="See what changes in the note, then replace it with this"
    >
      Replace note…
    </button>
  )

  return (
    <div className="nb-code-actions">
      {target === 'replace' ? [replace, add] : [add, replace]}
      {previewing && (
        <ChangePreview
          name={previewing === 'replace' ? 'Replace note' : 'Add to note'}
          title={
            previewing === 'replace'
              ? 'Replace the note with this?'
              : 'Add this to the end of the note?'
          }
          // An addition shows just what's added; a replacement, the change.
          before={previewing === 'replace' ? now : ''}
          after={previewing === 'replace' ? `${text}\n` : text}
          confirm={previewing === 'replace' ? 'Replace' : 'Add'}
          onConfirm={confirm}
          onCancel={() => setPreviewing(null)}
        />
      )}
    </div>
  )
}
