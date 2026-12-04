/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * One Markdown note: CodeMirror on the left, the rendered note on the right
 * (the chat's own Markdown + KaTeX, so `$x^2$` reads the same here as in an
 * answer), saved to disk on its own a moment after the typing stops.
 *
 * **It never clobbers an edit made elsewhere.** The note is read with its
 * modification time and every save names it; if the file changed on disk in
 * between (another editor, a sync client), the server refuses and a banner
 * asks: keep this version, or load the one on disk.
 *
 * Mounted per note (`key` on the path), so switching notes is a fresh editor;
 * leaving a note with a save still waiting sends it on the way out.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { PaperRefContext } from '../teacher/transcript/paperRefContext'
import { usePaperPlaces } from './openPaperRef'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import 'katex/dist/katex.min.css'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap, placeholder } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { markdown } from '@codemirror/lang-markdown'
import { tags } from '@lezer/highlight'
import { SkylabRequestError, readSkylabNote } from '../api'
import SkylabMarkdown from './SkylabMarkdown'
import { STATUS_TEXT, useAutosave } from './useAutosave'
import { showFile } from './onScreen'
import ProposalView from './ProposalView'
import { pendingIn, settleAll, useProposals } from './proposals'
import { appended } from './notebook/novaEdits'

export { SAVE_DELAY_MS } from './useAutosave'

/** Markdown's marks in the app's own colours, via the theme's variables. */
export const NOTE_HIGHLIGHT = HighlightStyle.define([
  { tag: tags.heading1, fontSize: '1.35em', fontWeight: '700', color: 'var(--text-strong)' },
  { tag: tags.heading2, fontSize: '1.2em', fontWeight: '700', color: 'var(--text-strong)' },
  { tag: [tags.heading3, tags.heading4, tags.heading5, tags.heading6], fontWeight: '700' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: [tags.link, tags.url], color: 'var(--accent)' },
  { tag: tags.monospace, fontFamily: 'var(--mono, ui-monospace, monospace)' },
  { tag: [tags.processingInstruction, tags.meta], color: 'var(--skylab-ink)' },
  { tag: tags.quote, color: 'var(--muted)', fontStyle: 'italic' },
])

/** The editor's frame, in the app's colours rather than CodeMirror's defaults. */
const NOTE_THEME = EditorView.theme({
  '&': { height: '100%', color: 'var(--text)', backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: '1.6', padding: '18px 0' },
  '.cm-content': { padding: '0 22px', caretColor: 'var(--skylab-ink)' },
  '.cm-cursor': { borderLeftColor: 'var(--skylab-ink)', borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: 'color-mix(in srgb, var(--skylab-ink) 28%, transparent)',
  },
  '.cm-placeholder': { color: 'var(--muted)' },
})

/** What Skylab can ask of the open note (or notebook) before it renames or trashes it. */
export interface NoteEditorHandle {
  /** Send a save still waiting, now (before the path changes). */
  flush: () => Promise<void>
  /** Drop a save still waiting (it is going to the Trash). */
  discard: () => void
}

/** Props for {@link NoteEditor}. */
interface NoteEditorProps {
  /** The note's workspace-relative path. */
  path: string
  /** Show the rendered note beside the editor. */
  preview: boolean
  /** The note is gone from disk (trashed or moved elsewhere). */
  onMissing: () => void
  /** Filled with {@link NoteEditorHandle}. */
  controls?: Ref<NoteEditorHandle>
}

/**
 * Edit one note. Saving (when, and never over an edit made elsewhere) is
 * {@link useAutosave}'s job, shared with the notebook since v9.19.0.
 *
 * @param props Component props (see {@link NoteEditorProps}).
 * @returns The editor and its preview.
 */
export default function NoteEditor({ path, preview, onMissing, controls }: NoteEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const [text, setText] = useState('')
  const autosave = useAutosave(path)
  const { state, message, loaded, failed, changed, flush, discard, keepMine, reload } = autosave
  // Set while the text on disk replaces the editor's, which isn't an edit.
  const replacing = useRef(false)
  const missingRef = useRef(onMissing)
  missingRef.current = onMissing
  const changedRef = useRef(changed)
  changedRef.current = changed
  // On screen for Nova (v9.21.0): the note as it stands, unsaved edits
  // included, and the edits an answer can make: written through the editor,
  // so they save like typing and its own undo (Cmd-Z) takes them back too.
  const textRef = useRef(text)
  textRef.current = text
  useEffect(
    () =>
      showFile({
        path,
        content: () => view.current?.state.doc.toString() ?? textRef.current,
        note: {
          text: () => view.current?.state.doc.toString() ?? textRef.current,
          write: (next) => {
            const editor = view.current
            if (!editor) return
            editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: next } })
          },
        },
      }),
    [path],
  )

  useImperativeHandle(controls, () => ({ flush, discard }), [flush, discard])

  // Load the note, then build the editor around its text.
  useEffect(() => {
    let cancelled = false
    void readSkylabNote(path)
      .then((note) => {
        if (cancelled || !host.current) return
        loaded(note.content, note.version)
        setText(note.content)
        view.current = new EditorView({
          parent: host.current,
          state: EditorState.create({
            doc: note.content,
            extensions: [
              history(),
              keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
              markdown(),
              syntaxHighlighting(NOTE_HIGHLIGHT),
              EditorView.lineWrapping,
              NOTE_THEME,
              placeholder('Write in Markdown. $x^2$ for math, $$…$$ for a display equation.'),
              EditorView.updateListener.of((update) => {
                if (!update.docChanged) return
                const next = update.state.doc.toString()
                setText(next)
                if (!replacing.current) changedRef.current(next)
              }),
            ],
          }),
        })
        // Into the text, unless the reader is already typing somewhere else
        // (naming the note just made, in the tree).
        const active = document.activeElement
        if (!active || active === document.body) view.current.focus()
      })
      .catch((error: unknown) => {
        if (cancelled) return
        if (error instanceof SkylabRequestError && error.status === 404) missingRef.current()
        failed(error instanceof Error ? error.message : String(error))
      })
    return () => {
      cancelled = true
      view.current?.destroy()
      view.current = null
    }
  }, [path, loaded, failed])

  /** Throw this version away and load the one on disk. */
  const loadTheirs = async () => {
    const content = await reload()
    const editor = view.current
    if (content === null || !editor) return
    replacing.current = true
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: content } })
    replacing.current = false
  }

  // Nova's proposals for this note, shown one at a time (v9.21.0).
  useProposals()
  const waiting = pendingIn(path)
  const proposal = waiting[0]

  // The places its Markdown names ("Section 4.2") link into its paper's
  // Reader, for a file in a paper's folder (v9.21.0, `SkylabMarkdown`).
  const openPlace = usePaperPlaces(path)

  return (
    <PaperRefContext.Provider value={openPlace}>
      <div className={`skylab-note${preview ? ' with-preview' : ''}`}>
        <div className="skylab-note-bar">
          <span className="skylab-note-path" title={path}>
            {path.replace(/\.md$/i, '')}
          </span>
          <span
            className={`skylab-note-status is-${state}`}
            role="status"
            title={state === 'error' ? message : undefined}
          >
            {STATUS_TEXT[state]}
          </span>
        </div>
        {state === 'conflict' && (
          <div className="skylab-conflict" role="alert">
            <span>This note changed on disk since you opened it.</span>
            <button type="button" onClick={keepMine}>
              Keep this version
            </button>
            <button type="button" onClick={() => void loadTheirs()}>
              Load the one on disk
            </button>
          </div>
        )}
        <div className="skylab-note-panes">
          {/* Nova's proposal, in place of the text until accepted or rejected
            (v9.21.0); the editor stays built beneath it, just hidden. */}
          {proposal && (
            <div className="skylab-note-edit skylab-note-proposal">
              {waiting.length > 1 && (
                <div className="proposal-bar" role="group" aria-label="Nova’s changes">
                  <span>{waiting.length} changes from Nova; this is the first.</span>
                  <button
                    type="button"
                    className="proposal-accept"
                    onClick={() => settleAll(path, true)}
                  >
                    Accept all
                  </button>
                  <button type="button" onClick={() => settleAll(path, false)}>
                    Reject all
                  </button>
                </div>
              )}
              <ProposalView
                proposal={proposal}
                before={text}
                after={
                  proposal.change.kind === 'note' && proposal.change.mode === 'append'
                    ? appended(text, proposal.code)
                    : `${proposal.code}\n`
                }
                title={
                  proposal.change.kind === 'note' && proposal.change.mode === 'append'
                    ? 'Nova suggests adding to this note'
                    : 'Nova suggests rewriting this note'
                }
              />
            </div>
          )}
          <div className="skylab-note-edit" ref={host} hidden={!!proposal} />
          {preview && (
            <div className="skylab-note-preview md" aria-label="Preview">
              {text.trim() ? (
                <SkylabMarkdown>{text}</SkylabMarkdown>
              ) : (
                <p className="skylab-preview-empty">The preview appears here as you write.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </PaperRefContext.Provider>
  )
}
