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

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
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
import { useOpening, useSkylabStatus } from './readerTrip'
import { EarlierChatsBanner } from './NovaAsides'
import SkylabCrumbs from './SkylabCrumbs'
import { moveProposals } from './proposals'
import { useAppDispatch } from '../store'
import { skylabPathMoved } from '../store/explorations'
import FileTree, { FolderGlyph, NotebookGlyph, PageGlyph } from './FileTree'
import { useResizablePanel } from '../ui/useResizablePanel'
import NoteEditor, { type NoteEditorHandle } from './NoteEditor'
import NotebookEditor from './notebook/NotebookEditor'
import {
  closeNotebookSessions,
  flushNotebookSessions,
  moveNotebookSessions,
} from './notebook/session'
import SkylabIcon from './SkylabIcon'
import { useRunningNotebooks } from './useSkylabRunning'
import { findEntry, isWithin, lineage, movedPath, parentOf, rowName, targetFolder } from './paths'
import './skylab.css'

/** localStorage key remembering whether the rendered preview shows. */
const PREVIEW_KEY = 'ca.skylabPreview'
/** localStorage keys for the file tree's panel: its width, and whether it's open (v9.20.1). */
const TREE_WIDTH_KEY = 'ca.skylabTreeWidth'
const TREE_OPEN_KEY = 'ca.skylabTreeOpen'
/** The folded file tree's strip, px: room for the File Explorer folder that opens it. */
export const TREE_FOLDED_WIDTH = 34

/** Props for {@link Skylab}. */
interface SkylabProps {
  /** A folder to open at (a paper's, from its card); "" for the top. */
  at: string
  /** Bumped on every request to open, so asking for the same folder twice still goes there. */
  atSeq: number
  /** Close Skylab, back to where the reader was. */
  onClose: () => void
  /** Floated over the note area: Nova's astronaut, while Nova is closed. */
  children?: ReactNode
  /** The guided tour's stage, while it runs: `'skylab-tree'` shows a folded
   *  file tree for the stops inside it (v9.49.0). */
  tourStage?: string
}

/**
 * Read whether the file tree was left open, tolerating a browser that refuses storage.
 *
 * @returns Whether it was left open (it's open by default).
 */
function treeOpenRemembered(): boolean {
  try {
    return localStorage.getItem(TREE_OPEN_KEY) !== '0'
  } catch {
    return true
  }
}

/**
 * Read whether the preview was left showing, tolerating a browser that refuses.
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
export default function Skylab({ at, atSeq, onClose, children, tourStage }: SkylabProps) {
  const dispatch = useAppDispatch()
  const opening = useOpening()
  const skylabStatus = useSkylabStatus()
  const [tree, setTree] = useState<SkylabTree | null>(null)
  const [failure, setFailure] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [selected, setSelected] = useState<string | null>(null)
  const [openNote, setOpenNote] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [preview, setPreview] = useState(previewRemembered)
  // The file tree's panel (v9.20.1, Patrick): resized by dragging its right
  // edge, like the app's other side panels; folded by « at its foot (or a
  // drag well past its floor) to a strip whose File Explorer folder opens it again, as does a
  // drag outward from the strip. Both are remembered.
  const [treeOpen, setTreeOpen] = useState(treeOpenRemembered)
  // The tour's stops inside the tree show it while they're on screen
  // (Patrick, 2026-12-14: a folded tree left them pointing at nothing),
  // without touching the reader's own choice: when the walk moves on, a tree
  // they had folded folds again, and nothing is remembered.
  const treeShown = treeOpen || tourStage === 'skylab-tree'
  const foldTree = (open: boolean) => {
    setTreeOpen(open)
    try {
      localStorage.setItem(TREE_OPEN_KEY, open ? '1' : '0')
    } catch {
      // storage blocked: the choice lasts for this visit only
    }
  }
  // 340px by default, so the new-item buttons show their words at first.
  const treePanel = useResizablePanel(TREE_WIDTH_KEY, 340, {
    min: 200,
    max: 560,
    maxFraction: 0.45,
    side: 'left',
    fold: {
      collapsed: !treeShown,
      collapsedWidth: TREE_FOLDED_WIDTH,
      closeAt: 140,
      openAt: 120,
      onToggle: () => foldTree(!treeShown),
    },
  })
  // A row being dragged, and the folder a drop would land in ("" the top).
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const editor = useRef<NoteEditorHandle>(null)
  // The notebooks still running (stage 5), for the tree's spinners.
  const runningNotebooks = useRunningNotebooks()
  // Folded, the strip's folder opens the tree in a modal beside it, as the
  // folded rail's speech bubble opens the explorations (Patrick, 2026-12-15).
  // One tree at a time: it moves into the modal while that's open, so a
  // rename or a new note's rename happens in the tree on screen.
  const filesDialog = useRef<HTMLDialogElement>(null)
  const filesDialogId = useId()
  const [filesDialogAt, setFilesDialogAt] = useState<{ left: number; top: number } | null>(null)
  const filesDialogOpen = filesDialogAt !== null
  // The tree unfolding (the tour's stop, say) takes it back to the panel.
  useEffect(() => {
    if (treeShown && filesDialog.current?.open) filesDialog.current.close()
  }, [treeShown])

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

  // Open at what was asked for: a folder (a paper's card) is unfolded down to
  // and selected; a note or notebook (v9.21.0: a question's tag in Nova's
  // chat) is opened too.
  useEffect(() => {
    void reload()
    if (!at) return
    setExpanded((prev) => new Set([...prev, ...lineage(at)]))
    setSelected(at)
    setOpenNote(/\.(md|ipynb)$/i.test(at) ? at : null)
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
   * What follows a file or folder that moved (v9.21.0): the questions asked
   * beside it in the chats held here (the server rewrote the saved ones) and
   * its waiting proposals.
   *
   * @param from Where it was.
   * @param to Where it is now.
   */
  const followed = (from: string, to: string) => {
    if (from === to) return
    dispatch(skylabPathMoved({ from, to }))
    moveProposals(from, to)
    moveNotebookSessions(from, to)
  }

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
      await flushNotebookSessions(entry.path)
      const { path } = await renameSkylabEntry(entry.path, name)
      followed(entry.path, path)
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
      await flushNotebookSessions(from)
      const { path } = await moveSkylabEntry(from, folder)
      followed(from, path)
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
      // A notebook's run, kernel and waiting saves end with it (stage 5).
      closeNotebookSessions(entry.path)
      await trashSkylabEntry(entry.path)
      if (hadNote) setOpenNote(null)
      if (isWithin(selected, entry.path)) setSelected(parentOf(entry.path) || null)
    })

  // The tree itself, in the panel or, folded, in the modal. Empty space in
  // it is the top level: drop there to move something out of every folder.
  const treeView = (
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
        running={runningNotebooks}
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
          // From the modal, a file opened (or closed) is where you were
          // going: the modal gets out of its way. A folder only unfolds.
          if (opens && filesDialog.current?.open) filesDialog.current.close()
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
  )

  return (
    <section className="skylab" data-tour="skylab" aria-label="Skylab">
      <header className="skylab-head">
        <span className="skylab-brand">
          <SkylabIcon size={22} />
          <h1>Skylab</h1>
        </span>
        {/* Where you are, as one breadcrumb (v9.21.0, Patrick): the Skylab
            folder, the folders, the open file; it replaced each editor's own
            path bar. */}
        <SkylabCrumbs
          rootLabel={tree?.root ?? ''}
          rootPath={tree?.root_path ?? ''}
          at={openNote ?? folder ?? ''}
          isFile={!!openNote}
          onFolder={(place) => {
            setOpenNote(null)
            setSelected(place || null)
            if (place) setExpanded((prev) => new Set([...prev, ...lineage(place), place]))
          }}
        />
        {failure && (
          <span className="skylab-failure" role="alert">
            {failure}
          </span>
        )}
        {/* A place link opening its paper (v9.21.0, `readerTrip`): said at
            once, or the link looked dead until the paper arrived. */}
        {!opening && skylabStatus && (
          <span className="skylab-opening" role="status" title={skylabStatus.detail}>
            {skylabStatus.busy && <span className="spin" aria-hidden="true" />}
            {skylabStatus.text}
          </span>
        )}
        {opening && (
          <span className="skylab-opening" role="status">
            <span className="spin" aria-hidden="true" />
            Opening {opening} in the Reader…
          </span>
        )}
        <span className="skylab-head-actions">
          {/* Preview is the notes': a notebook renders its own Markdown cells,
              and a folder's page has nothing to preview. */}
          <button
            hidden={!openNote || openIsNotebook}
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
        {/* One panel whose width animates between open and folded (v9.20.1,
            Patrick: smooth). Its contents keep their open width in an inner
            layer, so folding clips them away rather than reflowing them, and
            they fade as they go. No animation mid-drag: the edge tracks the
            pointer. */}
        <nav
          className={`skylab-side${treeShown ? '' : ' folded'}${treePanel.dragging ? ' dragging' : ''}`}
          style={{ width: treeShown ? treePanel.width : TREE_FOLDED_WIDTH }}
          // Folded, the tour's files stop finds nothing and is skipped.
          data-tour={treeShown ? 'skylab-tree' : undefined}
          aria-label="Skylab files"
        >
          {/* Folded, the strip's purple folder opens the files in a modal
              beside it (Patrick, 2026-12-15), as the folded rail's bubble
              opens the explorations; » at its foot unfolds the panel. */}
          {!treeShown && (
            <button
              type="button"
              className={`skylab-side-reopen${filesDialogOpen ? ' active' : ''}`}
              onClick={(event) => {
                const place = event.currentTarget.getBoundingClientRect()
                setFilesDialogAt({ left: place.right + 6, top: place.top })
                filesDialog.current?.showModal()
              }}
              title="File Explorer"
              aria-label="File Explorer"
              aria-haspopup="dialog"
              aria-expanded={filesDialogOpen}
              aria-controls={filesDialogId}
            >
              <FolderGlyph open={false} />
            </button>
          )}
          <div
            className="skylab-side-inner"
            style={{ width: treePanel.width }}
            inert={!treeShown}
            aria-hidden={!treeShown}
          >
            {/* + and an icon always; the word too while the panel is wide
              enough, so nothing wraps (Patrick: "+" over "Note" when narrow). */}
            <div className="skylab-side-actions" data-tour="skylab-new">
              <button
                type="button"
                className="skylab-tool"
                onClick={() => void newNote(folder)}
                title={`New note in ${folderName}`}
                aria-label="+ Note"
              >
                <span aria-hidden="true">+</span>
                <PageGlyph />
                <span className="skylab-tool-label">Note</span>
              </button>
              <button
                type="button"
                className="skylab-tool"
                onClick={() => void newNotebook(folder)}
                title={`New notebook in ${folderName}: Python cells that run, beside Markdown`}
                aria-label="+ Notebook"
              >
                <span aria-hidden="true">+</span>
                <NotebookGlyph />
                <span className="skylab-tool-label">Notebook</span>
              </button>
              <button
                type="button"
                className="skylab-tool"
                onClick={() => void newFolder(folder)}
                title={`New folder in ${folderName}`}
                aria-label="+ Folder"
              >
                <span aria-hidden="true">+</span>
                <FolderGlyph open={false} />
                <span className="skylab-tool-label">Folder</span>
              </button>
            </div>
            {!filesDialogOpen && treeView}
          </div>
          <dialog
            ref={filesDialog}
            id={filesDialogId}
            className="explorations-dialog skylab-files-dialog"
            style={
              filesDialogAt
                ? {
                    left: `max(8px, min(${filesDialogAt.left}px, calc(100vw - 374px)))`,
                    top: `${filesDialogAt.top}px`,
                    maxHeight: `calc(100dvh - ${filesDialogAt.top + 16}px)`,
                  }
                : undefined
            }
            aria-label="File Explorer"
            onClose={() => setFilesDialogAt(null)}
            onKeyDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              if (event.target === event.currentTarget) filesDialog.current?.close()
            }}
          >
            <div className="explorations-dialog-content">
              <div className="explorations-dialog-header">
                <p className="rail-heading">Files</p>
                <button
                  type="button"
                  aria-label="Close the files"
                  onClick={() => filesDialog.current?.close()}
                >
                  ×
                </button>
              </div>
              {filesDialogOpen && treeView}
            </div>
          </dialog>
          <div className="skylab-side-foot">
            <button
              type="button"
              className="skylab-fold"
              onClick={() => foldTree(!treeShown)}
              title={treeShown ? 'Hide the files' : 'Show the files'}
              aria-label={treeShown ? 'Hide the files' : 'Show the files'}
              aria-expanded={treeShown}
            >
              {treeShown ? '«' : '»'}
            </button>
          </div>
          <div
            className="skylab-side-handle"
            onPointerDown={treePanel.onHandlePointerDown}
            title={
              treeShown
                ? 'Drag to resize the files; drag it narrow to fold them away'
                : 'Drag to open the files'
            }
            aria-hidden="true"
          />
        </nav>
        <div className="skylab-main" data-tour="skylab-note">
          {children}
          {/* Where this file's earlier chats with Nova are, when they're in
              another exploration (v9.21.0), as in Nova's panel. */}
          {openNote && /\.(md|ipynb)$/i.test(openNote) && <EarlierChatsBanner path={openNote} />}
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
