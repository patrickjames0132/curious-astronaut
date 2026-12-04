/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The buttons under a code block in Nova's answer about a notebook (v9.21.0,
 * the Lab's stage 4): **Insert as new cell**, and **Replace cell n** when the
 * question was asked from a cell. Nova suggests and the reader applies:
 * Replace first shows the change, line by line (`diff`), and changes nothing
 * until confirmed; nothing ever runs. Applied to the notebook on screen
 * (`skylab/onScreen`), which saves it as any edit.
 *
 * `CodeActionsContext` carries them to `teacher/transcript/AnswerMarkdown`,
 * which asks for them under each Python block; Teacher provides it only
 * around answers to questions asked beside the notebook on screen.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createContext, useState, type ReactNode } from 'react'
import { fileOnScreen } from '../onScreen'
import { lineDiff } from './diff'
import './notebook.css'

/** Renders the buttons under one code block, given its code; null: none. */
export type CodeActionsRenderer = ((code: string) => ReactNode) | null

/** What `AnswerMarkdown` asks for under a Python block. */
export const CodeActionsContext = createContext<CodeActionsRenderer>(null)

/**
 * The buttons for one code block.
 *
 * @param props Component props.
 * @param props.code The block's code.
 * @param props.cellId The cell the question was asked from, if any: what
 *   Replace changes.
 * @returns The buttons, and the change preview when Replace is pressed.
 */
export function CodeActions({ code, cellId }: { code: string; cellId?: string }) {
  const [previewing, setPreviewing] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const cells = fileOnScreen()?.cells
  if (!cells) return null
  const number = cellId ? cells.number(cellId) : 0
  const before = cellId ? cells.source(cellId) : undefined
  const replaceable = number > 0 && before !== undefined && before !== code

  return (
    <div className="nb-code-actions">
      <button
        type="button"
        onClick={() => {
          cells.insertAfter(number > 0 ? (cellId ?? null) : null, code)
          setDone('Inserted as a new cell.')
        }}
        title={
          number > 0
            ? `Add this as a new cell after cell ${number}`
            : 'Add this as a new cell at the end'
        }
      >
        Insert as new cell
      </button>
      {replaceable && (
        <button
          type="button"
          onClick={() => setPreviewing(true)}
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
      {previewing && replaceable && cellId && (
        <div className="nb-diff" role="dialog" aria-label={`Replace cell ${number}`}>
          <p className="nb-diff-title">Replace cell {number} with this?</p>
          <pre className="nb-diff-lines">
            {lineDiff(before ?? '', code).map((line, index) => (
              <span key={index} className={`nb-diff-${line.kind}`}>
                {line.kind === 'added' ? '+ ' : line.kind === 'removed' ? '− ' : '  '}
                {line.text}
                {'\n'}
              </span>
            ))}
          </pre>
          <div className="nb-diff-actions">
            <button
              type="button"
              className="nb-diff-confirm"
              onClick={() => {
                cells.replace(cellId, code)
                setPreviewing(false)
                setDone(`Cell ${number} replaced.`)
              }}
            >
              Replace
            </button>
            <button type="button" onClick={() => setPreviewing(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
