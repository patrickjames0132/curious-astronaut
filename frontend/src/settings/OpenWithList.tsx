/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * "Open notebooks with" (Settings › Skylab, v9.21.0): the apps a notebook's
 * "Open in…" offers. Edited as a list, the way Windows edits the PATH
 * (Patrick): **New**, **Edit**, **Delete**, **Move up** and **Move down**
 * beside it, a row edited in place (Enter keeps it, Escape leaves it as it
 * was, one left empty goes). It replaced a box of `Name: command` lines,
 * where a mistyped line simply wasn't an app.
 *
 * Two kinds of row:
 * - **Found**: the IDEs Skylab finds on this machine (VS Code, Cursor,
 *   PyCharm), first and marked so, with where they are. Defaults the reader
 *   can remove (Patrick): Delete hides one (`skylab.hidden_apps`), which is
 *   remembered, so it doesn't come back on the next start, while an app
 *   installed later still appears; **Show hidden** brings them back. Their
 *   command is Skylab's, so they aren't edited or moved.
 * - **Your own**: a name and a command (`skylab.open_with`), after them.
 *
 * No Browse: a page can't learn an app's path on disk. `{file}` in a command
 * becomes the notebook's path, or the path goes on the end; the command runs
 * without a shell (`services/skylab/apps`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState, type KeyboardEvent } from 'react'
import { fetchFoundApps, type FoundApp } from '../api'

/** One app of the reader's own. */
export interface OpenWithApp {
  name: string
  command: string
}

/** The row being edited: where it goes, and what's typed so far. */
interface Editing {
  index: number
  name: string
  command: string
  /** A row New made, not yet kept: Escape, or leaving it empty, drops it. */
  fresh: boolean
}

/** A row's key: a found app by id, or one of the reader's own by place. */
type RowKey = `found:${string}` | `own:${number}`

/**
 * The list.
 *
 * @param props Component props.
 * @param props.value The reader's own apps.
 * @param props.onChange Receives them after every kept change.
 * @param props.hidden The found apps removed, by id.
 * @param props.onHiddenChange Receives those after one is removed or restored.
 * @returns The list and its buttons.
 */
export default function OpenWithList({
  value,
  onChange,
  hidden,
  onHiddenChange,
}: {
  value: OpenWithApp[]
  onChange: (apps: OpenWithApp[]) => void
  hidden: string[]
  onHiddenChange: (hidden: string[]) => void
}) {
  const [found, setFound] = useState<FoundApp[]>([])
  const [selected, setSelected] = useState<RowKey | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  useEffect(() => {
    let cancelled = false
    fetchFoundApps()
      .then((apps) => {
        if (!cancelled) setFound(apps)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const shown = found.filter((app) => !hidden.includes(app.id))
  const hiddenHere = found.filter((app) => hidden.includes(app.id))
  const own = editing?.fresh ? [...value, { name: '', command: '' }] : value
  const chosenFound = selected?.startsWith('found:') ? selected.slice('found:'.length) : null
  const chosenOwn =
    selected?.startsWith('own:') && Number(selected.slice('own:'.length)) < value.length
      ? Number(selected.slice('own:'.length))
      : null

  /** Keep the row being edited; one left without a name or a command goes. */
  const keep = () => {
    if (!editing) return
    const app = { name: editing.name.trim(), command: editing.command.trim() }
    const next = [...value]
    if (!app.name || !app.command) {
      if (!editing.fresh) next.splice(editing.index, 1)
      setSelected(null)
    } else if (editing.fresh) next.push(app)
    else next[editing.index] = app
    setEditing(null)
    if (JSON.stringify(next) !== JSON.stringify(value)) onChange(next)
  }

  /** Leave the row as it was. */
  const cancel = () => {
    setEditing(null)
  }

  /**
   * Start editing one of the reader's own.
   *
   * @param index Its place.
   */
  const edit = (index: number) => {
    setSelected(`own:${index}`)
    setEditing({ index, ...value[index], fresh: false })
  }

  /**
   * Move the chosen app of the reader's own up or down.
   *
   * @param step -1 up, 1 down.
   */
  const move = (step: -1 | 1) => {
    if (chosenOwn === null) return
    const to = chosenOwn + step
    if (to < 0 || to >= value.length) return
    const next = [...value]
    ;[next[chosenOwn], next[to]] = [next[to], next[chosenOwn]]
    setSelected(`own:${to}`)
    onChange(next)
  }

  /** Delete the chosen row: hide a found app, drop one of the reader's own. */
  const remove = () => {
    if (chosenFound) onHiddenChange([...hidden, chosenFound])
    else if (chosenOwn !== null) onChange(value.filter((_app, index) => index !== chosenOwn))
    setSelected(null)
  }

  /**
   * Enter keeps an edit, Escape leaves it.
   *
   * @param event The key.
   */
  const onFieldKey = (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      keep()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      cancel()
    }
  }

  const nothing = shown.length === 0 && own.length === 0
  return (
    <div className="open-with">
      <ul className="open-with-list" role="listbox" aria-label="Apps to open notebooks with">
        {nothing && (
          <li className="open-with-empty">No apps found here yet. New adds one of your own.</li>
        )}
        {shown.map((app) => (
          <li
            key={app.id}
            className={`open-with-row found${chosenFound === app.id ? ' selected' : ''}`}
            role="option"
            aria-selected={chosenFound === app.id}
            tabIndex={0}
            onClick={() => setSelected(`found:${app.id}`)}
            onKeyDown={(event) => {
              if (event.key === 'Delete' || event.key === 'Backspace') remove()
            }}
            title={`Found on this machine: ${app.where}. Delete removes it from “Open in…”.`}
          >
            <span className="open-with-name">
              {app.name}
              <span className="open-with-found">found</span>
            </span>
            <code className="open-with-command">{app.where}</code>
          </li>
        ))}
        {own.map((app, index) =>
          editing?.index === index ? (
            <li
              key={`editing-${index}`}
              className="open-with-row editing"
              role="option"
              aria-selected
              onBlur={(event) => {
                // Leaving both fields keeps the row, as Windows does.
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) keep()
              }}
            >
              <input
                className="open-with-name"
                autoFocus
                placeholder="Name"
                aria-label="Name"
                value={editing.name}
                onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                onKeyDown={onFieldKey}
              />
              <input
                className="open-with-command"
                placeholder="Command, e.g. spyder {file}"
                aria-label="Command"
                spellCheck={false}
                value={editing.command}
                onChange={(event) => setEditing({ ...editing, command: event.target.value })}
                onKeyDown={onFieldKey}
              />
            </li>
          ) : (
            <li
              key={`${index}-${app.name}`}
              className={`open-with-row${chosenOwn === index ? ' selected' : ''}`}
              role="option"
              aria-selected={chosenOwn === index}
              tabIndex={0}
              onClick={() => setSelected(`own:${index}`)}
              onDoubleClick={() => edit(index)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') edit(index)
                else if (event.key === 'Delete' || event.key === 'Backspace') remove()
              }}
              title="Double-click to edit"
            >
              <span className="open-with-name">{app.name}</span>
              <code className="open-with-command">{app.command}</code>
            </li>
          ),
        )}
      </ul>
      <div className="open-with-buttons">
        <button
          type="button"
          onClick={() => {
            setSelected(`own:${value.length}`)
            setEditing({ index: value.length, name: '', command: '', fresh: true })
          }}
          disabled={!!editing}
        >
          New
        </button>
        <button
          type="button"
          onClick={() => chosenOwn !== null && edit(chosenOwn)}
          disabled={chosenOwn === null || !!editing}
          title={chosenFound ? 'A found app’s command is Skylab’s own' : undefined}
        >
          Edit
        </button>
        <button
          type="button"
          onClick={remove}
          disabled={(chosenOwn === null && !chosenFound) || !!editing}
        >
          Delete
        </button>
        <button
          type="button"
          onClick={() => move(-1)}
          disabled={chosenOwn === null || chosenOwn === 0 || !!editing}
        >
          Move up
        </button>
        <button
          type="button"
          onClick={() => move(1)}
          disabled={chosenOwn === null || chosenOwn === value.length - 1 || !!editing}
        >
          Move down
        </button>
      </div>
      {hiddenHere.length > 0 && (
        <button
          type="button"
          className="open-with-restore"
          onClick={() =>
            onHiddenChange(hidden.filter((id) => !hiddenHere.some((app) => app.id === id)))
          }
          title={`Removed: ${hiddenHere.map((app) => app.name).join(', ')}`}
        >
          Show hidden apps ({hiddenHere.length})
        </button>
      )}
    </div>
  )
}
