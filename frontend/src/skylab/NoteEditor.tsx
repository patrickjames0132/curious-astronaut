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

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap, placeholder } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { markdown } from '@codemirror/lang-markdown'
import { tags } from '@lezer/highlight'
import { SkylabConflict, SkylabRequestError, readSkylabNote, saveSkylabNote } from '../api'
import { prepareMath } from '../notation/prepareMath'

/** How long after the last keystroke a note saves, in milliseconds. */
export const SAVE_DELAY_MS = 700

/** Where a note's save stands, for the status line. */
type SaveState = 'loading' | 'saved' | 'unsaved' | 'saving' | 'error' | 'conflict'

/** The status line's words for each state. */
const STATUS_TEXT: Record<SaveState, string> = {
  loading: 'Opening…',
  saved: 'Saved',
  unsaved: 'Editing…',
  saving: 'Saving…',
  error: 'Couldn’t save',
  conflict: 'Changed on disk',
}

/** Markdown's marks in the app's own colours, via the theme's variables. */
const NOTE_HIGHLIGHT = HighlightStyle.define([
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

/** What Skylab can ask of the open note before it renames or trashes it. */
export interface NoteEditorHandle {
  /** Send a save still waiting, now (before the note's path changes). */
  flush: () => Promise<void>
  /** Drop a save still waiting (the note is going to the Trash). */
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
 * Edit one note.
 *
 * @param props Component props (see {@link NoteEditorProps}).
 * @returns The editor and its preview.
 */
export default function NoteEditor({ path, preview, onMissing, controls }: NoteEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const [text, setText] = useState('')
  const [state, setState] = useState<SaveState>('loading')
  const [message, setMessage] = useState('')
  // The latest text and the time the file was last read or saved at, for the
  // save that runs after a render (the timer, and the one on the way out).
  const latest = useRef('')
  const version = useRef<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const pending = useRef(false)
  // The version on disk the server reported in a conflict: saving with it overwrites.
  const theirs = useRef<string | null>(null)
  const missingRef = useRef(onMissing)
  missingRef.current = onMissing

  /**
   * Save the latest text now.
   *
   * @param expected The version to name; the last one read by default.
   */
  const save = useRef(async (expected?: string | null) => {
    window.clearTimeout(timer.current)
    pending.current = false
    setState('saving')
    try {
      const saved = await saveSkylabNote(path, latest.current, expected ?? version.current)
      version.current = saved.version
      // Typing during the request leaves it unsaved, with its own timer running.
      setState(pending.current ? 'unsaved' : 'saved')
    } catch (error) {
      if (error instanceof SkylabConflict) {
        theirs.current = error.version
        setState('conflict')
      } else {
        setMessage(error instanceof Error ? error.message : String(error))
        setState('error')
      }
    }
  }).current

  useImperativeHandle(
    controls,
    () => ({
      flush: async () => {
        if (pending.current && theirs.current === null) await save()
      },
      discard: () => {
        pending.current = false
        window.clearTimeout(timer.current)
      },
    }),
    [save],
  )

  // Load the note, then build the editor around its text.
  useEffect(() => {
    let cancelled = false
    void readSkylabNote(path)
      .then((note) => {
        if (cancelled || !host.current) return
        latest.current = note.content
        version.current = note.version
        setText(note.content)
        setState('saved')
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
                latest.current = next
                setText(next)
                pending.current = true
                setState((prev) => (prev === 'conflict' ? prev : 'unsaved'))
                window.clearTimeout(timer.current)
                // A note in conflict waits for the reader's choice before saving again.
                timer.current = window.setTimeout(() => {
                  if (theirs.current === null) void save()
                }, SAVE_DELAY_MS)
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
        setMessage(error instanceof Error ? error.message : String(error))
        setState('error')
      })
    return () => {
      cancelled = true
      // A save still waiting goes now, rather than being lost with the editor.
      if (pending.current && theirs.current === null) void save()
      window.clearTimeout(timer.current)
      view.current?.destroy()
      view.current = null
    }
  }, [path, save])

  /** Keep this version: overwrite what's on disk with it. */
  const keepMine = () => {
    const overwrite = theirs.current
    theirs.current = null
    void save(overwrite)
  }

  /** Throw this version away and load the one on disk. */
  const loadTheirs = async () => {
    theirs.current = null
    pending.current = false
    window.clearTimeout(timer.current)
    try {
      const note = await readSkylabNote(path)
      version.current = note.version
      latest.current = note.content
      setText(note.content)
      const editor = view.current
      editor?.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: note.content } })
      // The dispatch above counts as an edit; it isn't one.
      pending.current = false
      window.clearTimeout(timer.current)
      setState('saved')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
      setState('error')
    }
  }

  return (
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
        <div className="skylab-note-edit" ref={host} />
        {preview && (
          <div className="skylab-note-preview md" aria-label="Preview">
            {text.trim() ? (
              <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
                {prepareMath(text)}
              </ReactMarkdown>
            ) : (
              <p className="skylab-preview-empty">The preview appears here as you write.</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
