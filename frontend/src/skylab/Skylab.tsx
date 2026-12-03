/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Skylab (v9.17.0, the Lab's stage 1): one global place for the reader's
 * notes, as plain Markdown files in a folder on their own disk, a folder per
 * exploration and a subfolder per paper. The file tree on the left, the open
 * note on the right.
 *
 * A full-page view over the workspace, which stays mounted underneath (the
 * shell hides it, as it did for the library), so closing Skylab puts the
 * reader back exactly where they were. Two ways in, one Skylab: the rail's
 * beaker opens it at the top, and a paper's Skylab card opens it at that
 * paper's folder (`at`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  createSkylabFolder,
  createSkylabNote,
  createSkylabNotebook,
  fetchSkylabTree,
  moveSkylabEntry,
  renameSkylabEntry,
  trashSkylabEntry,
  type SkylabEntry,
  type SkylabTree,
} from '../api'
import FileTree from './FileTree'
import NoteEditor, { type NoteEditorHandle } from './NoteEditor'
import NotebookEditor from './notebook/NotebookEditor'
import SkylabIcon from './SkylabIcon'
import { findEntry, isWithin, lineage, movedPath, parentOf, rowName, targetFolder } from './paths'
import './skylab.css'

/** localStorage key remembering whether the rendered preview shows. */
const PREVIEW_KEY = 'ca.skylabPreview'

/** Props for {@link Skylab}. */
interface SkylabProps {
  /** A folder to open at (a paper's, from its card); "" for the top. */
  at: string
  /** Bumped on every request to open, so asking for the same folder twice still goes there. */
  atSeq: number
  /** Close Skylab, back to where the reader was. */
  onClose: () => void
}

/**
 * Read a remembered preference from localStorage, tolerating a browser that refuses.
 *
 * @returns Whether the preview was left showing (it shows by default).
 */
function previewRemembered(): boolean {
  try {
    return localStorage.getItem(PREVIEW_KEY) !== '0'
  } catch {
    return true
  }
}

/**
 * Render Skylab.
 *
 * @param props Component props (see {@link SkylabProps}).
 * @returns The view.
 */
export default function Skylab({ at, atSeq, onClose }: SkylabProps) {
  const [tree, setTree] = useState<SkylabTree | null>(null)
  const [failure, setFailure] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [selected, setSelected] = useState<string | null>(null)
  const [openNote, setOpenNote] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [preview, setPreview] = useState(previewRemembered)
  // A row being dragged, and the folder a drop would land in ("" the top).
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const editor = useRef<NoteEditorHandle>(null)

  /** Read the tree again from disk; the reader may have changed it in Finder. */
  const reload = useCallback(async () => {
    try {
      const next = await fetchSkylabTree()
      setTree(next)
      setFailure('')
      return next
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error))
      return null
    }
  }, [])

  // Open at the folder asked for: unfold down to it and select it.
  useEffect(() => {
    void reload()
    if (!at) return
    setExpanded((prev) => new Set([...prev, ...lineage(at)]))
    setSelected(at)
    setOpenNote(null)
  }, [at, atSeq, reload])

  // Coming back to the window re-reads the tree: notes made or moved in Finder show up.
  useEffect(() => {
    const onFocus = () => void reload()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [reload])

  useEffect(() => {
    try {
      localStorage.setItem(PREVIEW_KEY, preview ? '1' : '0')
    } catch {
      // A browser that refuses storage just forgets the choice.
    }
  }, [preview])

  const entries = tree?.entries ?? []
  const folder = targetFolder(entries, selected)
  const folderName = folder ? (findEntry(entries, folder)?.name ?? folder) : 'Skylab'
  const selectedEntry = selected ? findEntry(entries, selected) : undefined
  const openIsNotebook = openNote !== null && /\.ipynb$/i.test(openNote)

  /**
   * Run one change to the workspace, then re-read the tree; a refusal shows in the header.
   *
   * @param change The change.
   */
  const act = async (change: () => Promise<void>) => {
    let refusal = ''
    try {
      await change()
    } catch (error) {
      refusal = error instanceof Error ? error.message : String(error)
    }
    // After the re-read, which clears an old failure: this one must stay up.
    await reload()
    setFailure(refusal)
  }

  /**
   * Start a note in a folder, and name it first: its row opens into a rename.
   *
   * @param parent The folder.
   * @returns Once it's made and the tree re-read.
   */
  const newNote = (parent: string) =>
    act(async () => {
      const note = await createSkylabNote(parent)
      setExpanded((prev) => new Set([...prev, ...lineage(parent)]))
      setSelected(note.path)
      setOpenNote(note.path)
      setRenaming(note.path)
    })

  /**
   * Start a notebook in a folder, named first like a new note (v9.19.0).
   *
   * @param parent The folder.
   * @returns Once it's made and the tree re-read.
   */
  const newNotebook = (parent: string) =>
    act(async () => {
      const notebook = await createSkylabNotebook(parent)
      setExpanded((prev) => new Set([...prev, ...lineage(parent)]))
      setSelected(notebook.path)
      setOpenNote(notebook.path)
      setRenaming(notebook.path)
    })

  /**
   * Make a folder, opening its row straight into a rename.
   *
   * @param parent Where it goes.
   * @returns Once it's made and the tree re-read.
   */
  const newFolder = (parent: string) =>
    act(async () => {
      const made = await createSkylabFolder(parent)
      setExpanded((prev) => new Set([...prev, ...lineage(parent)]))
      setSelected(made.path)
      setRenaming(made.path)
    })

  /**
   * Rename a row; whatever was under it (the open note included) follows.
   *
   * @param entry The row.
   * @param name Its new name.
   * @returns Once it's renamed and the tree re-read.
   */
  const rename = (entry: SkylabEntry, name: string) =>
    act(async () => {
      if (isWithin(openNote, entry.path)) await editor.current?.flush()
      const { path } = await renameSkylabEntry(entry.path, name)
      setSelected((prev) => (prev ? movedPath(prev, entry.path, path) : prev))
      setOpenNote((prev) => (prev ? movedPath(prev, entry.path, path) : prev))
      setExpanded((prev) => new Set([...prev].map((item) => movedPath(item, entry.path, path))))
    })

  /**
   * Move a row into a folder (a drag dropped); whatever was under it, the
   * open note included, follows, as with a rename.
   *
   * @param from The row's path.
   * @param folder The folder it goes into ("" the top).
   * @returns Once it's moved and the tree re-read.
   */
  const move = (from: string, folder: string) =>
    act(async () => {
      if (isWithin(openNote, from)) await editor.current?.flush()
      const { path } = await moveSkylabEntry(from, folder)
      setSelected((prev) => (prev ? movedPath(prev, from, path) : prev))
      setOpenNote((prev) => (prev ? movedPath(prev, from, path) : prev))
      setExpanded(
        (prev) =>
          new Set([...[...prev].map((item) => movedPath(item, from, path)), ...lineage(folder)]),
      )
    })

  /**
   * Whether the row being dragged may go into a folder: not where it already
   * is, and never a folder into itself.
   *
   * @param folder The folder ("" the top).
   * @returns True when a drop there would move something.
   */
  const canDrop = (folder: string) =>
    dragging !== null && folder !== parentOf(dragging) && !isWithin(folder, dragging)

  /** The drag is over, dropped or not. */
  const endDrag = () => {
    setDragging(null)
    setDropTarget(null)
  }

  /**
   * Delete a row: the backend sends it to the system Trash.
   *
   * @param entry The row.
   * @returns Once it's in the Trash and the tree re-read.
   */
  const trash = (entry: SkylabEntry) =>
    act(async () => {
      const hadNote = isWithin(openNote, entry.path)
      if (hadNote) editor.current?.discard()
      await trashSkylabEntry(entry.path)
      if (hadNote) setOpenNote(null)
      if (isWithin(selected, entry.path)) setSelected(parentOf(entry.path) || null)
    })

  return (
    <section className="skylab" data-tour="skylab" aria-label="Skylab">
      <header className="skylab-head">
        <span className="skylab-brand">
          <SkylabIcon size={22} />
          <h1>Skylab</h1>
        </span>
        <span
          className="skylab-root"
          data-tour="skylab-root"
          title="Your notes are plain Markdown files in this folder: open them in Finder or any editor. Settings → General changes where it is."
        >
          {tree?.root ?? ''}
        </span>
        {failure && (
          <span className="skylab-failure" role="alert">
            {failure}
          </span>
        )}
        <span className="skylab-head-actions">
          {/* A notebook renders its own Markdown cells; Preview is the notes'. */}
          <button
            hidden={openIsNotebook}
            type="button"
            className={`skylab-tool${preview ? ' on' : ''}`}
            onClick={() => setPreview((prev) => !prev)}
            aria-pressed={preview}
            title={
              preview ? 'Hide the rendered preview' : 'Show the rendered preview beside the note'
            }
          >
            Preview
          </button>
          <button
            type="button"
            className="skylab-close"
            onClick={onClose}
            title="Close Skylab, back to where you were"
            aria-label="Close Skylab"
          >
            ✕
          </button>
        </span>
      </header>
      <div className="skylab-body">
        <nav className="skylab-side" data-tour="skylab-tree" aria-label="Skylab files">
          <div className="skylab-side-actions">
            <button
              type="button"
              className="skylab-tool"
              onClick={() => void newNote(folder)}
              title={`New note in ${folderName}`}
            >
              + Note
            </button>
            <button
              type="button"
              className="skylab-tool"
              data-tour="skylab-new-notebook"
              onClick={() => void newNotebook(folder)}
              title={`New notebook in ${folderName}: Python cells that run, beside Markdown`}
            >
              + Notebook
            </button>
            <button
              type="button"
              className="skylab-tool"
              onClick={() => void newFolder(folder)}
              title={`New folder in ${folderName}`}
            >
              + Folder
            </button>
          </div>
          {/* Empty space in the tree is the top level: drop there to move
              something out of every folder. */}
          <div
            className={`skylab-tree${dropTarget === '' ? ' drop-target' : ''}`}
            onDragOver={(event) => {
              if (!dragging) return
              if (!canDrop('')) {
                setDropTarget(null)
                return
              }
              event.preventDefault()
              setDropTarget('')
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setDropTarget(null)
              }
            }}
            onDrop={(event) => {
              event.preventDefault()
              const from = dragging
              endDrag()
              if (from && canDrop('')) void move(from, '')
            }}
          >
            {tree && entries.length === 0 && (
              <p className="skylab-tree-empty">
                Nothing here yet. Start a note, or open a paper’s Skylab card to get its folder.
              </p>
            )}
            <FileTree
              entries={entries}
              expanded={expanded}
              selected={selected}
              renaming={renaming}
              onRenameStarted={() => setRenaming(null)}
              onToggle={(path) =>
                setExpanded((prev) => {
                  const next = new Set(prev)
                  if (next.has(path)) next.delete(path)
                  else next.add(path)
                  return next
                })
              }
              openNote={openNote}
              dragging={dragging}
              dropTarget={dropTarget}
              canDrop={canDrop}
              onDragStart={setDragging}
              onDragEnd={endDrag}
              onDragTarget={setDropTarget}
              onDrop={(folder) => {
                const from = dragging
                endDrag()
                if (from) void move(from, folder)
              }}
              onSelect={(entry) => {
                // A folder closes the open note, back to its "+ New Note"
                // page; the open note clicked again closes too, selecting
                // its folder (Patrick: the editor was a dead end).
                const opens = entry.kind === 'note' || entry.kind === 'notebook'
                if (opens && entry.path === openNote) {
                  setOpenNote(null)
                  setSelected(parentOf(entry.path) || null)
                  return
                }
                setSelected(entry.path)
                setOpenNote(opens ? entry.path : null)
              }}
              onNewNote={(parent) => void newNote(parent)}
              onNewNotebook={(parent) => void newNotebook(parent)}
              onNewFolder={(parent) => void newFolder(parent)}
              onRename={(entry, name) => void rename(entry, name)}
              onTrash={(entry) => void trash(entry)}
            />
            {tree?.truncated && (
              <p className="skylab-tree-empty">
                The folder holds more than Skylab lists; the rest is still on disk.
              </p>
            )}
          </div>
        </nav>
        <div className="skylab-main" data-tour="skylab-note">
          {openNote && openIsNotebook ? (
            <NotebookEditor
              key={openNote}
              path={openNote}
              controls={editor}
              onMissing={() => {
                setOpenNote(null)
                void reload()
              }}
            />
          ) : openNote ? (
            <NoteEditor
              key={openNote}
              path={openNote}
              preview={preview}
              controls={editor}
              onMissing={() => {
                setOpenNote(null)
                void reload()
              }}
            />
          ) : (
            <div className="skylab-empty">
              <SkylabIcon size={44} />
              <p>
                {selectedEntry?.kind === 'folder'
                  ? `Nothing open in ${rowName(selectedEntry)} yet.`
                  : 'Pick a note or notebook on the left, or start one.'}
              </p>
              <div className="skylab-start-row">
                <button
                  type="button"
                  className="skylab-start"
                  onClick={() => void newNote(folder)}
                  title={`New note in ${folderName}`}
                >
                  + New Note
                </button>
                <button
                  type="button"
                  className="skylab-start"
                  onClick={() => void newNotebook(folder)}
                  title={`New notebook in ${folderName}`}
                >
                  + New Notebook
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
