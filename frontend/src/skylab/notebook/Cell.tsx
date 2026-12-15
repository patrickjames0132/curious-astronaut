/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * One notebook cell: its own CodeMirror (Python for code, Markdown for notes),
 * the run count beside it, and its outputs below. **Shift+Enter** runs it and
 * moves on, **Cmd/Ctrl+Enter** runs it in place, as in Jupyter. A Markdown
 * cell shows rendered (the chat's Markdown + KaTeX) until it is double-clicked
 * or selected and Enter is pressed; running it renders it again.
 *
 * **Undo is the notebook's, not the cell's.** A cell keeps no history of its
 * own: Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z (Ctrl+Y) in it call the notebook's
 * ({@link ./history}), which takes back whatever was done last, here or in
 * another cell, and the text it puts back flows into the editor as a change
 * from outside (`EXTERNAL`), never echoed back out as typing.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef } from 'react'
import { Annotation, EditorState, Prec } from '@codemirror/state'
import { EditorView, hoverTooltip, keymap, placeholder } from '@codemirror/view'
import { setDiagnostics } from '@codemirror/lint'
import { autocompletion, completionKeymap, type CompletionContext } from '@codemirror/autocomplete'
import { defaultKeymap, indentWithTab } from '@codemirror/commands'
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { markdown } from '@codemirror/lang-markdown'
import { python } from '@codemirror/lang-python'
import SkylabMarkdown from '../SkylabMarkdown'
import { NOTE_HIGHLIGHT } from '../NoteEditor'
import ClearGlyph from '../../ui/ClearGlyph'
import BroomGlyph from './BroomGlyph'
import type { KernelCompletion, LintDiagnostic } from '../../api'
import ProposalView from '../ProposalView'
import type { Proposal } from '../proposals'
import Outputs from './Outputs'
import type { CellType, NotebookCell } from './model'
import { textChange } from './history'
import { docsElement, toCompletions, toDiagnostics, wantsCompletion } from './intelligence'

/** A cell's editor frame, in the app's colours. */
const CELL_THEME = EditorView.theme({
  '&': { color: 'var(--text)', backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { lineHeight: '1.55' },
  '.cm-content': { padding: '8px 12px', caretColor: 'var(--skylab-ink)' },
  '.cm-cursor': { borderLeftColor: 'var(--skylab-ink)', borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: 'color-mix(in srgb, var(--skylab-ink) 28%, transparent)',
  },
  '.cm-placeholder': { color: 'var(--muted)' },
})

/** Marks text put into a cell from outside it (an undo), so it isn't sent back as an edit. */
const EXTERNAL = Annotation.define<boolean>()

/** What the type picker shows for each cell type. */
const TYPE_LABEL: Record<CellType, string> = { code: 'Code', markdown: 'Markdown', raw: 'Raw' }

/** Whether the browser sizes a select to the option it shows (`field-sizing`). */
const SELECT_FITS = typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content')

/** Props for {@link Cell}. */
export interface CellProps {
  cell: NotebookCell
  /** Its position, for its label (1-based). */
  index: number
  selected: boolean
  /** An Autonomous answer changed it, and the reader hasn't kept or
   *  reverted that yet (stage 5, step 4): a purple edge. */
  novaChanged?: boolean
  /** It is running now. */
  running: boolean
  /** It is waiting in the run queue. */
  queued: boolean
  /** A Markdown cell being edited rather than shown rendered. */
  editing: boolean
  onSelect: () => void
  onEdit: (editing: boolean) => void
  onChange: (source: string) => void
  /** Run it; `advance` moves the selection on (Shift+Enter). */
  onRun: (advance: boolean) => void
  /** The notebook's Undo and Redo, for Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z in the cell. */
  onUndo: () => void
  onRedo: () => void
  onMove: (step: -1 | 1) => void
  onDelete: () => void
  onType: (type: CellType) => void
  /** Clear its outputs and run count (code cells). */
  onClear: () => void
  /** Ask Nova why it failed (v9.21.0), from an error in its outputs. */
  onFix?: (error: { ename: string; evalue: string }) => void
  /** ruff's problems in this cell (v9.20.0). */
  diagnostics: LintDiagnostic[]
  /** A change Nova proposes to it (v9.21.0), shown in place of its editor
   *  until accepted or rejected. */
  proposal?: Proposal
  /** Ask the kernel what could be typed at the cursor; null without a kernel. */
  complete: (code: string, cursor: number) => Promise<KernelCompletion | null>
  /** Ask the kernel for the docs at the cursor; null when there are none. */
  inspect: (code: string, cursor: number) => Promise<string | null>
}

/**
 * The CodeMirror editor for one cell.
 *
 * @param props Component props.
 * @param props.cell The cell.
 * @param props.focus Take the focus once built.
 * @param props.onChange Called with its new source on every edit.
 * @param props.onRun Called on Shift+Enter (advance) or Cmd/Ctrl+Enter.
 * @param props.onUndo The notebook's Undo.
 * @param props.onRedo The notebook's Redo.
 * @param props.onFocus Called when it gains the focus.
 * @param props.diagnostics ruff's problems in it, shown as underlines.
 * @param props.complete Asks the kernel for completions.
 * @param props.inspect Asks the kernel for docs.
 * @returns The editor's host element.
 */
function CellEditor({
  cell,
  focus,
  onChange,
  onRun,
  onUndo,
  onRedo,
  onFocus,
  diagnostics,
  complete,
  inspect,
}: {
  cell: NotebookCell
  focus: boolean
  onChange: (source: string) => void
  onRun: (advance: boolean) => void
  onUndo: () => void
  onRedo: () => void
  onFocus: () => void
  diagnostics: LintDiagnostic[]
  complete: (code: string, cursor: number) => Promise<KernelCompletion | null>
  inspect: (code: string, cursor: number) => Promise<string | null>
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  // The latest handlers, for an editor built once.
  const handlers = useRef({ onChange, onRun, onUndo, onRedo, onFocus, complete, inspect })
  handlers.current = { onChange, onRun, onUndo, onRedo, onFocus, complete, inspect }

  useEffect(() => {
    if (!host.current) return
    const built = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: cell.source,
        extensions: [
          // Ahead of the default keymap, whose Enter would insert a newline.
          Prec.highest(
            keymap.of([
              {
                key: 'Shift-Enter',
                run: () => {
                  handlers.current.onRun(true)
                  return true
                },
              },
              {
                key: 'Mod-Enter',
                run: () => {
                  handlers.current.onRun(false)
                  return true
                },
              },
              // The notebook's history, not the cell's (it keeps none).
              {
                key: 'Mod-z',
                run: () => {
                  handlers.current.onUndo()
                  return true
                },
              },
              {
                key: 'Mod-Shift-z',
                run: () => {
                  handlers.current.onRedo()
                  return true
                },
              },
              {
                key: 'Mod-y',
                run: () => {
                  handlers.current.onRedo()
                  return true
                },
              },
            ]),
          ),
          keymap.of([...defaultKeymap, ...completionKeymap, indentWithTab]),
          cell.type === 'code' ? python() : markdown(),
          // Code cells ask the live kernel (v9.20.0): what could be typed
          // here, and the docs for the name under the pointer.
          ...(cell.type === 'code'
            ? [
                autocompletion({
                  override: [
                    async (context: CompletionContext) => {
                      if (!wantsCompletion(context)) return null
                      const reply = await handlers.current.complete(
                        context.state.doc.toString(),
                        context.pos,
                      )
                      return reply ? toCompletions(reply) : null
                    },
                  ],
                }),
                hoverTooltip(async (hovered, pos) => {
                  const text = await handlers.current.inspect(hovered.state.doc.toString(), pos)
                  if (!text) return null
                  return { pos, above: true, create: () => ({ dom: docsElement(text) }) }
                }),
              ]
            : []),
          syntaxHighlighting(cell.type === 'code' ? defaultHighlightStyle : NOTE_HIGHLIGHT),
          EditorView.lineWrapping,
          CELL_THEME,
          placeholder(cell.type === 'code' ? 'Python' : 'Markdown, with $x^2$ for math'),
          EditorView.updateListener.of((update) => {
            const typed = update.transactions.some(
              (transaction) => transaction.docChanged && !transaction.annotation(EXTERNAL),
            )
            if (typed) handlers.current.onChange(update.state.doc.toString())
            if (update.focusChanged && update.view.hasFocus) handlers.current.onFocus()
          }),
        ],
      }),
    })
    view.current = built
    if (focus) built.focus()
    return () => {
      built.destroy()
      view.current = null
    }
    // Built once per cell and type: its own edits flow out, and only a change
    // from outside (an undo, Nova's) flows back in, below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cell.id, cell.type])

  // Text put back from outside (Undo, Redo, an accepted change of Nova's):
  // just what differs, with the cursor at its end.
  useEffect(() => {
    const editor = view.current
    if (!editor) return
    const now = editor.state.doc.toString()
    if (now === cell.source) return
    const change = textChange(now, cell.source)
    editor.dispatch({
      changes: change,
      selection: { anchor: change.from + change.insert.length },
      scrollIntoView: true,
      annotations: EXTERNAL.of(true),
    })
  }, [cell.source])

  // ruff's problems, as underlines (hover one for its message).
  useEffect(() => {
    const editor = view.current
    if (!editor) return
    editor.dispatch(setDiagnostics(editor.state, toDiagnostics(editor.state.doc, diagnostics)))
  }, [diagnostics])

  // Selecting a cell (a click, or Shift+Enter moving on) puts the cursor in it.
  useEffect(() => {
    if (focus && view.current && !view.current.hasFocus) view.current.focus()
  }, [focus])

  return <div className={`nb-editor nb-editor-${cell.type}`} ref={host} />
}

/**
 * Render one cell.
 *
 * @param props Component props (see {@link CellProps}).
 * @returns The cell.
 */
export default function Cell(props: CellProps) {
  const { cell, selected, running, queued, editing } = props
  const rendered = cell.type === 'markdown' && !editing
  const count = running ? '*' : queued ? '…' : (cell.executionCount ?? ' ')

  return (
    <section
      className={`nb-cell nb-cell-${cell.type}${selected ? ' selected' : ''}${running ? ' running' : ''}${
        props.novaChanged ? ' nova-changed' : ''
      }`}
      title={
        props.novaChanged ? 'Changed by Nova: keep or revert under the notebook’s bar' : undefined
      }
      aria-label={`Cell ${props.index}, ${cell.type}`}
      data-cell-id={cell.id}
      data-cell-number={props.index}
      onClick={props.onSelect}
    >
      <div className="nb-gutter">
        {cell.type === 'code' ? (
          <button
            type="button"
            className="nb-run"
            onClick={(event) => {
              event.stopPropagation()
              props.onRun(false)
            }}
            title="Run this cell (Cmd/Ctrl+Enter; Shift+Enter runs it and moves on)"
            aria-label={`Run cell ${props.index}`}
          >
            ▶
          </button>
        ) : null}
        {cell.type === 'code' && (
          <span
            className="nb-count"
            title={running ? 'Running' : queued ? 'Waiting to run' : undefined}
          >
            [{count}]
          </span>
        )}
      </div>
      <div className="nb-body">
        {props.proposal ? (
          <ProposalView
            proposal={props.proposal}
            before={cell.source}
            after={props.proposal.code}
            title={`Nova suggests a change to cell ${props.index}`}
          />
        ) : rendered ? (
          <div
            className="nb-rendered md"
            onDoubleClick={() => props.onEdit(true)}
            title="Double-click to edit"
          >
            {cell.source.trim() ? (
              <SkylabMarkdown>{cell.source}</SkylabMarkdown>
            ) : (
              <p className="nb-empty-markdown">Double-click to write Markdown.</p>
            )}
          </div>
        ) : (
          <CellEditor
            cell={cell}
            focus={selected}
            onChange={props.onChange}
            onRun={props.onRun}
            onUndo={props.onUndo}
            onRedo={props.onRedo}
            onFocus={props.onSelect}
            diagnostics={props.diagnostics}
            complete={props.complete}
            inspect={props.inspect}
          />
        )}
        {cell.type === 'code' && <Outputs outputs={cell.outputs} onFix={props.onFix} />}
      </div>
      <div className="nb-cell-tools" onClick={(event) => event.stopPropagation()}>
        {/* Sized to the option it shows, not its longest ("Markdown"), which
            left a gap after "Code" (Patrick). A browser without
            `field-sizing` gets the width worked out from the label. */}
        <select
          className="nb-type"
          style={
            SELECT_FITS ? undefined : { width: `calc(${TYPE_LABEL[cell.type].length}ch + 26px)` }
          }
          value={cell.type}
          onChange={(event) => props.onType(event.target.value as CellType)}
          aria-label="Cell type"
          title="Code runs; Markdown is notes"
        >
          <option value="code">{TYPE_LABEL.code}</option>
          <option value="markdown">{TYPE_LABEL.markdown}</option>
          {cell.type === 'raw' && <option value="raw">{TYPE_LABEL.raw}</option>}
        </select>
        {cell.type === 'code' && (cell.outputs.length > 0 || cell.executionCount !== null) && (
          <button
            type="button"
            onClick={props.onClear}
            title="Clear this cell’s output"
            aria-label="Clear output"
          >
            <BroomGlyph />
          </button>
        )}
        <button type="button" onClick={() => props.onMove(-1)} title="Move up" aria-label="Move up">
          ↑
        </button>
        <button
          type="button"
          onClick={() => props.onMove(1)}
          title="Move down"
          aria-label="Move down"
        >
          ↓
        </button>
        <button
          type="button"
          className="danger"
          onClick={props.onDelete}
          title="Delete this cell"
          aria-label="Delete cell"
        >
          <ClearGlyph />
        </button>
      </div>
    </section>
  )
}
