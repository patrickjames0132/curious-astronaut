/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Skylab's file tree: the workspace's folders, notes and other files, folders
 * first. A folder's caret folds it; a note opens in the editor; any other
 * file is listed but can't open yet (stage 1 is notes only). A folder's +
 * offers a new note, notebook or folder inside it; each row's ⋮ renames it
 * in place or deletes it. ⌘-click and ⇧-click pick several rows (v9.54.0),
 * and a right-click offers Copy, Paste and Delete, for the pick it's part
 * of, or the row alone. Both menus float (fixed),
 * so the Files modal or the panel never clips them. Delete is the Jupyter
 * server's (v10.23.0): into its trash where it keeps one (a stock Jupyter
 * server does, `delete_to_trash`), out of reach of Skylab either way.
 * It asks nothing first, like the rail's Delete; a confirmation for both is
 * a OnePager ticket.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'
import type { SkylabEntry } from '../api'
import { parentOf, rowName, visibleRows } from './paths'

/** What the tree asks its owner to do. */
export interface FileTreeActions {
  /** Fold or unfold a folder. */
  onToggle: (path: string) => void
  /** Select a row: a note opens, a folder becomes where new things go. */
  onSelect: (entry: SkylabEntry) => void
  /** Start a note inside a folder. */
  onNewNote: (folder: string) => void
  /** Start a notebook inside a folder (v9.19.0). */
  onNewNotebook: (folder: string) => void
  /** Make a folder inside a folder. */
  onNewFolder: (folder: string) => void
  /** Rename a row. */
  onRename: (entry: SkylabEntry, name: string) => void
  /** Delete a row (to the system Trash); with `asGroup`, the picked rows
   *  it's one of. */
  onTrash: (entry: SkylabEntry, asGroup?: boolean) => void
  /** Pick rows (v9.54.0): ⌘-click (or ⌘⇧) adds or drops one, ⇧-click a run. */
  onPick: (entry: SkylabEntry, how: 'toggle' | 'range') => void
  /** Copy a row, or the picked rows it's one of. */
  onCopy: (entry: SkylabEntry) => void
  /** Paste what was copied into a folder. */
  onPaste: (folder: string) => void
}

/** Dragging rows onto folders (v9.18.0): the drag's state lives in Skylab. */
export interface FileTreeDrag {
  /** The path being dragged, or null. */
  dragging: string | null
  /** The folder a drop would land in now ("" the top), or null. */
  dropTarget: string | null
  /** Whether the dragged row may go into a folder. */
  canDrop: (folder: string) => boolean
  /** A row was picked up. */
  onDragStart: (path: string) => void
  /** The drag ended, dropped or not. */
  onDragEnd: () => void
  /** The pointer is over somewhere a drop would land (or nowhere: null). */
  onDragTarget: (folder: string | null) => void
  /** Dropped into a folder. */
  onDrop: (folder: string) => void
}

/** The least room, in px, a row's menu keeps from the window's bottom edge. */
const MENU_MARGIN = 8

/** How long a closed folder must be dragged over before it springs open, in ms. */
export const SPRING_OPEN_MS = 600

/** Props for {@link FileTree}. */
interface FileTreeProps extends FileTreeActions, FileTreeDrag {
  entries: SkylabEntry[]
  /** The notebooks running now (stage 5): each spins, as does a folded folder holding one. */
  running: string[]
  /** Unfolded folders, by path. */
  expanded: Set<string>
  /** The selected row's path. */
  selected: string | null
  /** The note open in the editor; clicking it again closes it. */
  openNote: string | null
  /** A row to start renaming at once (a folder just made), by path. */
  renaming: string | null
  /** The rename above has started. */
  onRenameStarted: () => void
  /** The rows picked with ⌘ or ⇧, by path. */
  picked: Set<string>
  /** Something is copied, so Paste is offered. */
  canPaste: boolean
}

/**
 * A folder, open or shut.
 *
 * @param props Component props.
 * @param props.open Whether it is unfolded.
 * @returns The icon.
 */
export function FolderGlyph({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d={
          open
            ? 'M1.8 4.2c0-.6.4-1 1-1h3.3l1.4 1.5h5.6c.6 0 1 .4 1 1v.8H4.6L2 12.4V4.2ZM2.4 13l2.5-6h9.6l-2.4 6H2.4Z'
            : 'M1.8 4.2c0-.6.4-1 1-1h3.3l1.4 1.5h5.7c.6 0 1 .4 1 1v6.6c0 .6-.4 1-1 1H2.8c-.6 0-1-.4-1-1V4.2Z'
        }
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * A notebook: the note's page, folded corner and all, with code brackets
 * where the note has lines, so the two read as a pair.
 *
 * @returns The icon.
 */
export function NotebookGlyph() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="M4 1.8h5.2L12.5 5v9.2H4V1.8Z M9 1.8V5.2h3.4 M7.1 8 5.7 9.6l1.4 1.6 M9.4 8l1.4 1.6-1.4 1.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  )
}

/**
 * A page: a note, or any other file.
 *
 * @returns The icon.
 */
export function PageGlyph() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="M4 1.8h5.2L12.5 5v9.2H4V1.8Z M9 1.8V5.2h3.4 M5.8 8h4.8 M5.8 10.4h4.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Props for {@link TreeRow}. */
interface TreeRowProps extends FileTreeActions, FileTreeDrag {
  entry: SkylabEntry
  depth: number
  running: string[]
  expanded: Set<string>
  selected: string | null
  openNote: string | null
  renaming: string | null
  onRenameStarted: () => void
  picked: Set<string>
  canPaste: boolean
  /** Per picked row: whether the rows just above and below it on screen are
   *  picked too, so a run draws as one band. */
  joins: Map<string, { above: boolean; below: boolean }>
}

/**
 * One row and, for an unfolded folder, the rows beneath it.
 *
 * @param props Component props (see {@link TreeRowProps}).
 * @returns The row.
 */
function TreeRow(props: TreeRowProps) {
  const { entry, depth, expanded, selected, renaming, onRenameStarted } = props
  // Which of the row's two menus is open: a folder's + (what to make in it)
  // or ⋮ (rename, delete).
  // Which of the row's menus is open: a folder's + (what to make in it), ⋮
  // (the row's own: rename, delete), or a right-click's (v9.54.0, Patrick:
  // copy, paste, delete, for the pick it's part of) at the pointer.
  const [menuOpen, setMenuOpen] = useState<'add' | 'more' | 'context' | null>(null)
  const pointer = useRef({ pointerX: 0, pointerY: 0 })
  const addRef = useRef<HTMLButtonElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  // Where the open menu sits on screen. It's `position: fixed`, as the
  // explorations' row menus are, so nothing that scrolls can clip it: the
  // Files modal and the tree's panel both do (Patrick, 2026-12-15: a menu
  // cut off inside the modal). Hidden until measured, before the first paint.
  const [placement, setPlacement] = useState<CSSProperties | null>(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(rowName(entry))
  const inputRef = useRef<HTMLInputElement>(null)
  const isFolder = entry.kind === 'folder'
  const open = isFolder && expanded.has(entry.path)
  // A running notebook spins (stage 5), and so does a folded folder holding
  // one, so it can be found; an unfolded folder shows it on the row itself.
  const running = props.running.some((path) =>
    isFolder ? !open && path.startsWith(`${entry.path}/`) : path === entry.path,
  )
  // Where a drop on this row lands: the folder itself, or a file's folder.
  // Paste lands there too.
  const dropInto = isFolder ? entry.path : parentOf(entry.path)
  // One of several picked rows: its right-click acts on them all.
  const picked = props.picked.has(entry.path)
  const inGroup = picked && props.picked.size > 1
  const join = props.joins.get(entry.path)
  const springTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(springTimer.current), [])

  // A folder just made opens straight into its rename, so it gets a real name.
  useEffect(() => {
    if (renaming !== entry.path) return
    setDraft(rowName(entry))
    setEditing(true)
    onRenameStarted()
  }, [renaming, entry, onRenameStarted])

  useEffect(() => {
    if (editing) inputRef.current?.select()
  }, [editing])

  // Under the button it opened from, right edges lined up, or at the
  // pointer for a right-click; above when the window has no room below for
  // the whole menu, and leftward when there's none to the right.
  useLayoutEffect(() => {
    const menuBox = menuRef.current
    if (!menuOpen || !menuBox) {
      setPlacement(null)
      return
    }
    if (menuOpen === 'context') {
      const { pointerX, pointerY } = pointer.current
      const fitsBelow = pointerY + menuBox.offsetHeight + MENU_MARGIN <= window.innerHeight
      const fitsRight = pointerX + menuBox.offsetWidth + MENU_MARGIN <= window.innerWidth
      setPlacement({
        ...(fitsBelow ? { top: pointerY } : { bottom: window.innerHeight - pointerY }),
        ...(fitsRight ? { left: pointerX } : { right: window.innerWidth - pointerX }),
      })
      return
    }
    const anchor = (menuOpen === 'add' ? addRef : moreRef).current
    if (!anchor) return
    const anchorRect = anchor.getBoundingClientRect()
    const right = window.innerWidth - anchorRect.right
    const fitsBelow = anchorRect.bottom + menuBox.offsetHeight + MENU_MARGIN <= window.innerHeight
    setPlacement(
      fitsBelow
        ? { top: anchorRect.bottom + 2, right }
        : { bottom: window.innerHeight - anchorRect.top + 2, right },
    )
  }, [menuOpen])

  // Fixed, it doesn't ride along when its list scrolls or the window resizes,
  // so either closes it rather than leave it floating off its row. Only a
  // scroll that moves the row counts.
  useEffect(() => {
    if (!menuOpen) return
    const close = () => setMenuOpen(null)
    const closeIfRowMoves = (event: Event) => {
      const anchor = moreRef.current
      if (anchor && event.target instanceof Node && event.target.contains(anchor)) close()
    }
    window.addEventListener('scroll', closeIfRowMoves, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', closeIfRowMoves, true)
      window.removeEventListener('resize', close)
    }
  }, [menuOpen])

  // Commit the edited name, unless it's blank or unchanged.
  const commit = () => {
    setEditing(false)
    const next = draft.trim()
    if (next && next !== rowName(entry)) props.onRename(entry, next)
    else setDraft(rowName(entry))
  }

  const indent = { paddingLeft: `${8 + depth * 14}px` }
  const label = rowName(entry)
  const onDraft = (event: ChangeEvent<HTMLInputElement>) => setDraft(event.target.value)
  // Enter commits; Escape abandons, without also closing anything behind it.
  const onRenameKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') commit()
    if (event.key === 'Escape') {
      // Not the files modal's Escape either: that would close it mid-rename.
      event.preventDefault()
      event.stopPropagation()
      setDraft(label)
      setEditing(false)
    }
  }

  // A row picked up: the path goes in the drag (browsers want some data),
  // and Skylab keeps the rest.
  const onDragStart = (event: DragEvent<HTMLDivElement>) => {
    event.stopPropagation()
    event.dataTransfer?.setData('text/plain', entry.path)
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
    props.onDragStart(entry.path)
  }
  // Over this row: offer the drop if it may land here, and hold over a
  // closed folder to spring it open.
  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!props.dragging) return
    event.stopPropagation()
    if (!props.canDrop(dropInto)) {
      props.onDragTarget(null)
      return
    }
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
    props.onDragTarget(dropInto)
    if (isFolder && !open && springTimer.current === undefined) {
      springTimer.current = window.setTimeout(() => {
        springTimer.current = undefined
        props.onToggle(entry.path)
      }, SPRING_OPEN_MS)
    }
  }
  const onDragLeave = () => {
    window.clearTimeout(springTimer.current)
    springTimer.current = undefined
  }
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    onDragLeave()
    if (props.canDrop(dropInto)) props.onDrop(dropInto)
  }

  /**
   * ⇧ held down would select the page's text between two clicks; not here.
   *
   * @param event The press.
   */
  const onRowMouseDown = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.shiftKey) event.preventDefault()
  }
  /**
   * ⌘-click (Ctrl elsewhere), with or without ⇧, adds or drops one row;
   * ⇧-click picks the run from the last row clicked (v9.54.0). Neither opens
   * or folds anything. A plain click folds a folder, opens a note, and does
   * nothing on a file Skylab can't open.
   *
   * @param event The click.
   */
  const onRowClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) {
      props.onPick(entry, event.metaKey || event.ctrlKey ? 'toggle' : 'range')
      return
    }
    if (entry.kind === 'file') return
    if (isFolder) props.onToggle(entry.path)
    props.onSelect(entry)
  }

  /**
   * A right-click opens Copy, Paste and Delete at the pointer, for the pick
   * when the row is in one, else the row (v9.54.0, Patrick).
   *
   * @param event The right-click.
   */
  const onRowContextMenu = (event: MouseEvent<HTMLDivElement>) => {
    event.preventDefault()
    pointer.current = { pointerX: event.clientX, pointerY: event.clientY }
    setMenuOpen('context')
  }

  let row
  if (editing) {
    row = (
      <div className="skylab-row editing" style={indent}>
        <input
          ref={inputRef}
          className="skylab-rename"
          value={draft}
          onChange={onDraft}
          onKeyDown={onRenameKey}
          onBlur={commit}
          aria-label={`Rename ${label}`}
        />
      </div>
    )
  } else {
    row = (
      <div
        className={`skylab-row skylab-row-${entry.kind}${selected === entry.path ? ' selected' : ''}${
          picked ? ' picked' : ''
        }${join?.above ? ' joins-above' : ''}${join?.below ? ' joins-below' : ''}${
          isFolder && props.dropTarget === entry.path ? ' drop-target' : ''
        }${
          props.dragging === entry.path ||
          (picked && props.dragging !== null && props.picked.has(props.dragging))
            ? ' dragging'
            : ''
        }`}
        style={indent}
        draggable
        onDragStart={onDragStart}
        onDragEnd={props.onDragEnd}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onContextMenu={onRowContextMenu}
      >
        {/* Not `disabled` for a file Skylab can't open: it still takes ⌘
            and ⇧, to be copied or deleted with others (v9.54.0). */}
        <button
          type="button"
          className="skylab-row-open"
          aria-disabled={entry.kind === 'file' || undefined}
          aria-expanded={isFolder ? open : undefined}
          onMouseDown={onRowMouseDown}
          onClick={onRowClick}
          title={
            entry.kind === 'file'
              ? `${entry.name}: Skylab opens notes (.md) and notebooks (.ipynb)`
              : isFolder
                ? `${entry.name}: click to ${open ? 'fold' : 'unfold'}${
                    running ? ' (a notebook in here is running)' : ''
                  }`
                : props.openNote === entry.path
                  ? `Close ${entry.name}${running ? ' (running)' : ''}`
                  : `Open ${entry.name}${running ? ' (running)' : ''}`
          }
        >
          {isFolder ? (
            <span className="skylab-caret" aria-hidden="true">
              <svg viewBox="0 0 16 16" style={{ transform: open ? 'rotate(90deg)' : undefined }}>
                <path d="m6 3 5 5-5 5" />
              </svg>
            </span>
          ) : (
            <span className="skylab-caret" aria-hidden="true">
              {/* A running notebook's spinner sits left of its icon, where a
                  folder has its caret (Patrick); a folder's goes after its name. */}
              {running && <span className="spin skylab-row-running" title="Running" />}
            </span>
          )}
          <span className="skylab-row-glyph">
            {isFolder ? (
              <FolderGlyph open={open} />
            ) : entry.kind === 'notebook' ? (
              <NotebookGlyph />
            ) : (
              <PageGlyph />
            )}
          </span>
          <span className="skylab-row-name">{label}</span>
          {running && isFolder && (
            <span
              className="spin skylab-row-running"
              aria-hidden="true"
              title="A notebook in here is running"
            />
          )}
        </button>
        {isFolder && (
          <button
            ref={addRef}
            type="button"
            className="skylab-row-add"
            onClick={() => setMenuOpen((prev) => (prev === 'add' ? null : 'add'))}
            title={`New note, notebook or folder in ${entry.name}`}
            aria-label={`New in ${entry.name}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen === 'add'}
          >
            +
          </button>
        )}
        <button
          ref={moreRef}
          type="button"
          className="skylab-row-more"
          onClick={() => setMenuOpen((prev) => (prev === 'more' ? null : 'more'))}
          aria-label={`Options for ${entry.name}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen === 'more'}
        >
          ⋮
        </button>
        {menuOpen && (
          <>
            <div className="skylab-menu-scrim" onClick={() => setMenuOpen(null)} />
            <div
              ref={menuRef}
              className="skylab-menu"
              role="menu"
              style={placement ?? { visibility: 'hidden' }}
            >
              {menuOpen === 'add' ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(null)
                      props.onNewNote(entry.path)
                    }}
                  >
                    <PageGlyph /> New note
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(null)
                      props.onNewNotebook(entry.path)
                    }}
                  >
                    <NotebookGlyph /> New notebook
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(null)
                      props.onNewFolder(entry.path)
                    }}
                  >
                    <FolderGlyph open={false} /> New folder
                  </button>
                </>
              ) : menuOpen === 'context' ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(null)
                      props.onCopy(entry)
                    }}
                  >
                    ⧉ Copy{inGroup ? ` ${props.picked.size} items` : ''}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!props.canPaste}
                    title={
                      props.canPaste
                        ? `Paste into ${dropInto ? (dropInto.split('/').pop() ?? dropInto) : 'Skylab'}`
                        : 'Copy something first'
                    }
                    onClick={() => {
                      setMenuOpen(null)
                      props.onPaste(dropInto)
                    }}
                  >
                    📋 Paste
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="danger"
                    title="Deletes it on the Jupyter server (into its trash, where the server keeps one)"
                    onClick={() => {
                      setMenuOpen(null)
                      props.onTrash(entry, true)
                    }}
                  >
                    🗑 Delete{inGroup ? ` ${props.picked.size} items` : ''}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(null)
                      setDraft(label)
                      setEditing(true)
                    }}
                  >
                    ✎ Rename
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="danger"
                    title="Deletes it on the Jupyter server (into its trash, where the server keeps one)"
                    onClick={() => {
                      setMenuOpen(null)
                      props.onTrash(entry)
                    }}
                  >
                    🗑 Delete
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    )
  }

  return (
    <li>
      {row}
      {open && entry.children && entry.children.length > 0 && (
        <ul className="skylab-tree-list">
          {entry.children.map((child) => (
            <TreeRow {...props} key={child.path} entry={child} depth={depth + 1} />
          ))}
        </ul>
      )}
      {open && entry.children?.length === 0 && (
        <p className="skylab-tree-empty" style={{ paddingLeft: `${30 + (depth + 1) * 14}px` }}>
          Empty
        </p>
      )}
    </li>
  )
}

/**
 * Render the workspace tree.
 *
 * @param props Component props (see {@link FileTreeProps}).
 * @returns The tree.
 */
export default function FileTree(props: FileTreeProps) {
  // Picked rows next to each other on screen join into one band, rounded
  // only at its ends (Patrick, after VS Code's explorer).
  const joins = new Map<string, { above: boolean; below: boolean }>()
  if (props.picked.size > 0) {
    const rows = visibleRows(props.entries, props.expanded)
    rows.forEach((path, index) => {
      if (!props.picked.has(path)) return
      joins.set(path, {
        above: index > 0 && props.picked.has(rows[index - 1]),
        below: index < rows.length - 1 && props.picked.has(rows[index + 1]),
      })
    })
  }
  return (
    <ul className="skylab-tree-list" aria-label="Skylab files">
      {props.entries.map((entry) => (
        <TreeRow {...props} joins={joins} key={entry.path} entry={entry} depth={0} />
      ))}
    </ul>
  )
}
