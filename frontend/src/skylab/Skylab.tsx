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

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import {
  createSkylabFolder,
  createSkylabNote,
  copySkylabEntry,
  createSkylabNotebook,
  fetchSkylabTree,
  needsServer,
  serverDown,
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
import { useAppDispatch, useAppSelector } from '../store'
import type { PassageQuote } from '../assistant/askAssistant'
import { readerMessage } from '../reader/askReader'
import SelectionMenu from '../selection/SelectionMenu'
import { useTextSelection } from '../selection/useTextSelection'
import { skylabPassageFrom, skylabSelectionText } from './highlight'
import { askSkylab } from './useSkylabView'
import { skylabPathMoved } from '../store/explorations'
import FileTree, { FolderGlyph } from './FileTree'
import { useResizablePanel } from '../ui/useResizablePanel'
import NoteEditor, { type NoteEditorHandle } from './NoteEditor'
import NotebookEditor from './notebook/NotebookEditor'
import {
  closeNotebookSessions,
  flushNotebookSessions,
  moveNotebookSessions,
} from './notebook/session'
import SkylabIcon from './SkylabIcon'
import SkylabNova from './SkylabNova'
import { useRunningNotebooks } from './useSkylabRunning'
import {
  findEntry,
  isWithin,
  lineage,
  movedPath,
  parentOf,
  rowName,
  targetFolder,
  visibleRows,
} from './paths'
import './skylab.css'

/** The highlight menu: what each button does, and says (as the Reader's). */
const MENU = [
  { action: 'explain', label: 'Explain', title: 'Ask Nova to explain this passage' },
  { action: 'simplify', label: 'Simplify', title: 'Ask Nova to say this in plain words' },
  { action: 'chat', label: 'Chat', title: 'Start a chat with Nova about this passage' },
] as const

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
  /** Floated over an open note: Nova's astronaut, while Nova is closed. */
  children?: ReactNode
  /** The guided tour's stage, while it runs: `'skylab-tree'` shows a folded
   *  file tree for the stops inside it (v9.49.0). */
  tourStage?: string
  /** Open Nova's panel, with a highlight's passage attached to its bar
   *  (Chat); absent while Nova isn't set up, which hides the highlight
   *  menu (v9.55.0). */
  onAssistant?: (quote?: PassageQuote) => void
  /** Whether Nova's panel is open: the large Nova needn't open it then. */
  assistantOpen?: boolean
  /** Whether Nova is still answering somewhere. */
  novaThinking?: boolean
  /** Open Settings at Skylab, for the connect prompt (v10.25.0). */
  onOpenSettings?: () => void
  /** Whether Settings is open: Skylab looks again when it closes, so a
   *  server set there shows its files at once. */
  settingsOpen?: boolean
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
export default function Skylab({
  at,
  atSeq,
  onClose,
  children,
  tourStage,
  onAssistant,
  assistantOpen = false,
  novaThinking = false,
  onOpenSettings,
  settingsOpen = false,
}: SkylabProps) {
  const dispatch = useAppDispatch()
  const provider = useAppSelector((state) => state.workspace.provider)
  const opening = useOpening()
  const skylabStatus = useSkylabStatus()
  const [tree, setTree] = useState<SkylabTree | null>(null)
  const [failure, setFailure] = useState('')
  // No Jupyter server set (v10.25.0): Skylab's files live on one, so it says
  // where to set one instead of showing an empty tree.
  const [noServer, setNoServer] = useState(false)
  // Why the server that is set isn't working, until a read of it succeeds.
  const [down, setDown] = useState('')
  const [retrying, setRetrying] = useState(false)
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
  // 340px by default.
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
  // What the drag carries: the row, or the whole pick when it's one of it.
  const [dragGroup, setDragGroup] = useState<string[]>([])
  // Rows picked with ⌘ or ⇧ (v9.54.0, Patrick), and the row a ⇧-click's run
  // starts from: the last one clicked. What Copy took, for Paste; it stays
  // copied until the next Copy, so it can be pasted again.
  const [picked, setPicked] = useState<string[]>([])
  const pickAnchor = useRef<string | null>(null)
  const [clipboard, setClipboard] = useState<string[]>([])
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const editor = useRef<NoteEditorHandle>(null)
  // The highlight menu (v9.55.0, Patrick): Explain, Simplify or Chat over
  // anything highlighted in the open note or notebook, as in the Reader: its
  // source, its preview, a cell, an output. Explain and Simplify ask Nova
  // about the file at once; Chat attaches the passage to Nova's bar.
  const fileArea = useRef<HTMLDivElement>(null)
  const { selection, clear: clearSelection } = useTextSelection(
    fileArea,
    !!onAssistant && !!openNote,
    skylabSelectionText,
  )
  /**
   * Act on a highlight's button.
   *
   * @param action The menu's button.
   * @param passage What the highlight says.
   */
  const pickPassage = (action: (typeof MENU)[number]['action'], passage: string) => {
    const live = window.getSelection()
    const range = live?.rangeCount ? live.getRangeAt(0) : null
    const path = openNote ?? ''
    const from = range ? skylabPassageFrom(range, path) : `“${path.split('/').pop()}”`
    clearSelection()
    if (action === 'chat') {
      onAssistant?.({ text: passage, from })
      return
    }
    onAssistant?.()
    void dispatch(
      askSkylab({ threadId: '', question: readerMessage(action, passage, from), provider }),
    )
  }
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

  /** Read the tree again from the server; the reader may have changed it in JupyterLab. */
  const reload = useCallback(async () => {
    try {
      const next = await fetchSkylabTree()
      setTree(next)
      setFailure('')
      setDown('')
      setNoServer(false)
      return next
    } catch (error) {
      if (needsServer(error)) {
        setTree(null)
        setFailure('')
        setDown('')
        setNoServer(true)
      } else if (serverDown(error)) {
        setFailure('')
        setNoServer(false)
        setDown((error as Error).message)
      } else setFailure(error instanceof Error ? error.message : String(error))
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

  // Settings closing re-reads the tree: a server set there shows its files.
  const settingsWasOpen = useRef(settingsOpen)
  useEffect(() => {
    if (settingsWasOpen.current && !settingsOpen) void reload()
    settingsWasOpen.current = settingsOpen
  }, [settingsOpen, reload])

  // Coming back to the window re-reads the tree: notes made or moved in JupyterLab show up.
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
    let unreached = false
    try {
      await change()
    } catch (error) {
      unreached = serverDown(error)
      refusal = error instanceof Error ? error.message : String(error)
    }
    // After the re-read, which clears an old failure: this one must stay up.
    // Unless the server is down, which the re-read has just said.
    const read = await reload()
    setFailure(unreached && !read ? '' : refusal)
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
    // A pick names old paths: start it again rather than act on the wrong rows.
    setPicked([])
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
   * Move rows into a folder (a drag dropped: one row, or a pick); whatever
   * was under them, the open note included, follows, as with a rename.
   *
   * @param froms The rows' paths.
   * @param folder The folder it goes into ("" the top).
   * @returns Once it's moved and the tree re-read.
   */
  const move = (froms: string[], folder: string) =>
    act(async () => {
      // A picked group dragged together (v9.54.0): each that isn't already
      // there goes, in turn.
      for (const from of froms) {
        if (parentOf(from) === folder) continue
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
      }
    })

  /**
   * Whether what's being dragged (a row, or the pick it's part of) may go
   * into a folder: never a folder into itself, and not when every one of
   * them is already there.
   *
   * @param folder The folder ("" the top).
   * @returns True when a drop there would move something.
   */
  const canDrop = (folder: string) =>
    dragging !== null &&
    dragGroup.every((path) => !isWithin(folder, path)) &&
    dragGroup.some((path) => parentOf(path) !== folder)

  /** The drag is over, dropped or not. */
  const endDrag = () => {
    setDragging(null)
    setDropTarget(null)
  }

  /**
   * Delete a row: the backend sends it to the system Trash.
   *
   * @param entry The row.
   * @param asGroup Delete the pick it's part of, if it's in one (a right-click).
   * @returns Once it's in the Trash and the tree re-read.
   */
  const trash = (entry: SkylabEntry, asGroup = false) =>
    act(async () => {
      // A right-click on one of several picked rows: they all go (v9.54.0).
      const paths = asGroup ? groupOf(entry.path) : [entry.path]
      for (const path of paths) {
        const hadNote = isWithin(openNote, path)
        if (hadNote) editor.current?.discard()
        // A notebook's run, kernel and waiting saves end with it (stage 5).
        closeNotebookSessions(path)
        await trashSkylabEntry(path)
        if (hadNote) setOpenNote(null)
        if (isWithin(selected, path)) setSelected(parentOf(path) || null)
      }
      setPicked([])
    })

  /**
   * What a row's right-click acts on: the picked rows when it's one of them, else the
   * row alone. A row inside a picked folder goes with the folder, so it's
   * left out rather than copied or deleted twice.
   *
   * @param path The row whose ⋮ was used.
   * @returns The paths, outermost only.
   */
  const groupOf = (path: string) => {
    if (!picked.includes(path) || picked.length < 2) return [path]
    return picked.filter((each) => !picked.some((other) => other !== each && isWithin(each, other)))
  }

  /**
   * ⌘-click adds or drops one row; ⇧-click picks every row on screen from the
   * last one clicked to this one. The row selected before the first ⌘-click
   * is part of the pick, as in Finder.
   *
   * @param entry The row clicked.
   * @param how Which.
   */
  const pick = (entry: SkylabEntry, how: 'toggle' | 'range') => {
    const anchor = pickAnchor.current ?? selected
    if (how === 'range' && anchor) {
      const rows = visibleRows(entries, expanded)
      const from = rows.indexOf(anchor)
      const to = rows.indexOf(entry.path)
      if (from >= 0 && to >= 0) {
        setPicked(rows.slice(Math.min(from, to), Math.max(from, to) + 1))
        return
      }
    }
    pickAnchor.current = entry.path
    setPicked((prev) => {
      const base = prev.length === 0 && selected && selected !== entry.path ? [selected] : prev
      return base.includes(entry.path)
        ? base.filter((path) => path !== entry.path)
        : [...base, entry.path]
    })
  }

  /**
   * The rows a keyboard Copy takes: the pick, else the selected row.
   *
   * @returns Their paths, outermost only.
   */
  const keyboardRows = () => {
    if (picked.length > 0) return groupOf(picked[0])
    return selected ? [selected] : []
  }

  /**
   * The tree's keys, while focus is in it (a row, in the panel or the Files
   * modal), never in a rename's box: ⌘C copies the pick or the selected row,
   * ⌘V pastes into the folder of the row last clicked (the folder itself for
   * a folder), Ctrl elsewhere (v9.54.0, Patrick). Escape drops a pick before
   * it closes anything around the tree.
   *
   * @param event The key.
   */
  const onTreeKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLInputElement) return
    if (event.key === 'Escape' && picked.length > 0) {
      event.preventDefault()
      event.stopPropagation()
      setPicked([])
      return
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
    const key = event.key.toLowerCase()
    if (key === 'c') {
      const rows = keyboardRows()
      if (rows.length === 0) return
      event.preventDefault()
      setClipboard(rows)
    } else if (key === 'v' && clipboard.length > 0) {
      event.preventDefault()
      const at = pickAnchor.current ?? selected
      const entry = at ? findEntry(entries, at) : undefined
      void paste(entry ? (entry.kind === 'folder' ? entry.path : parentOf(entry.path)) : '')
    }
  }

  /**
   * Paste what was copied into a folder: copies, numbered where a name is
   * taken, so pasting twice makes two.
   *
   * @param folder Where ("" the top).
   * @returns Once they're made and the tree re-read.
   */
  const paste = (folder: string) =>
    act(async () => {
      for (const path of clipboard) await copySkylabEntry(path, folder)
      if (folder) setExpanded((prev) => new Set([...prev, ...lineage(folder), folder]))
    })

  // The tree itself, in the panel or, folded, in the modal. Empty space in
  // it is the top level: drop there to move something out of every folder.
  const treeView = (
    <div
      className={`skylab-tree${dropTarget === '' ? ' drop-target' : ''}`}
      onKeyDown={onTreeKey}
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
        if (from && canDrop('')) void move(dragGroup, '')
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
        picked={new Set(picked)}
        canPaste={clipboard.length > 0}
        onPick={pick}
        onCopy={(entry) => setClipboard(groupOf(entry.path))}
        onPaste={(folder) => void paste(folder)}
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
        onDragStart={(path) => {
          setDragging(path)
          setDragGroup(groupOf(path))
        }}
        onDragEnd={endDrag}
        onDragTarget={setDropTarget}
        onDrop={(folder) => {
          const from = dragging
          endDrag()
          if (from) void move(dragGroup, folder)
        }}
        onSelect={(entry) => {
          // A plain click drops any pick, and starts a ⇧-click's run here.
          setPicked([])
          pickAnchor.current = entry.path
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
        onTrash={(entry, asGroup) => void trash(entry, asGroup)}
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
        {/* With nothing open, a server that's down is the page's main text. */}
        {(failure || (openNote && down)) && (
          <span className="skylab-failure" role="alert">
            {failure || down}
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
      {noServer ? (
        <div className="skylab-no-server" role="status">
          <img className="skylab-nova" src="/nova-skylab.webp" alt="" />
          <h2>Skylab works on a Jupyter server</h2>
          <p>
            Your notes and notebooks live in its folder, and notebooks run there. Set its address
            and token in Settings → Skylab → Jupyter server.
          </p>
          <p className="skylab-no-server-how">
            No server yet? Run <code>jupyter server --ContentsManager.allow_hidden=True</code>, or
            Curious Astronaut’s kernel image in Docker (see <code>docs/docker.md</code>).
          </p>
          {onOpenSettings && (
            <button type="button" className="skylab-start" onClick={onOpenSettings}>
              Open Settings
            </button>
          )}
        </div>
      ) : (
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
          <div className="skylab-main" data-tour="skylab-note" ref={fileArea}>
            {/* With nothing open the large Nova below is the way to ask. */}
            {openNote && children}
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
            ) : null}
            {!openNote && (
              <div className="nova-waiting skylab-empty">
                <SkylabNova
                  onAsk={onAssistant && !assistantOpen ? () => onAssistant() : undefined}
                  thinking={novaThinking}
                />
                {down ? (
                  <p role="alert">{down}</p>
                ) : (
                  <p>
                    {selectedEntry?.kind === 'folder'
                      ? `Nothing open in ${rowName(selectedEntry)} yet.`
                      : 'Pick a note or notebook on the left, or start one.'}
                  </p>
                )}
                {down ? (
                  <div className="skylab-start-row">
                    <button
                      type="button"
                      className="skylab-start"
                      disabled={retrying}
                      onClick={() => {
                        setRetrying(true)
                        void reload().finally(() => setRetrying(false))
                      }}
                    >
                      {retrying ? 'Trying…' : 'Try again'}
                    </button>
                    {onOpenSettings && (
                      <button type="button" className="skylab-start" onClick={onOpenSettings}>
                        Open Settings
                      </button>
                    )}
                  </div>
                ) : (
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
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {onAssistant && selection && (
        <SelectionMenu
          selection={selection}
          actions={MENU.map((item) => ({
            label: item.label,
            title: item.title,
            onPick: (passage) => pickPassage(item.action, passage),
          }))}
        />
      )}
    </section>
  )
}
