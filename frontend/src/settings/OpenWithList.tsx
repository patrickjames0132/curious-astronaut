/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * "Open notebooks with" (Settings › Skylab, v9.21.0): the reader's own apps
 * for a notebook's "Open in…", besides the ones Skylab finds by itself (VS
 * Code, Cursor, PyCharm). Edited as a list, the way Windows edits the PATH
 * (Patrick): a row per app, its name and command; **New**, **Edit**,
 * **Delete**, **Move up** and **Move down** beside the list; a row edited in
 * place, Enter keeping it and Escape leaving it as it was. It replaced a box
 * of `Name: command` lines, where a mistyped line simply wasn't an app.
 *
 * No Browse: a page can't learn an app's path on disk. `{file}` in a command
 * becomes the notebook's path, or the path goes on the end; the command runs
 * without a shell (`services/skylab/apps`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState, type KeyboardEvent } from 'react'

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

/**
 * The list.
 *
 * @param props Component props.
 * @param props.value The saved apps.
 * @param props.onChange Receives the apps after every kept change.
 * @returns The list and its buttons.
 */
export default function OpenWithList({
  value,
  onChange,
}: {
  value: OpenWithApp[]
  onChange: (apps: OpenWithApp[]) => void
}) {
  const [selected, setSelected] = useState<number | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const rows = editing?.fresh ? [...value, { name: '', command: '' }] : value
  const chosen = selected !== null && selected < value.length ? selected : null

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
   * Start editing a row.
   *
   * @param index The row.
   */
  const edit = (index: number) => {
    setSelected(index)
    setEditing({ index, ...value[index], fresh: false })
  }

  /**
   * Move the chosen row up or down.
   *
   * @param step -1 up, 1 down.
   */
  const move = (step: -1 | 1) => {
    if (chosen === null) return
    const to = chosen + step
    if (to < 0 || to >= value.length) return
    const next = [...value]
    ;[next[chosen], next[to]] = [next[to], next[chosen]]
    setSelected(to)
    onChange(next)
  }

  /** Delete the chosen row. */
  const remove = () => {
    if (chosen === null) return
    onChange(value.filter((_app, index) => index !== chosen))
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

  return (
    <div className="open-with">
      <ul className="open-with-list" role="listbox" aria-label="Apps to open notebooks with">
        {rows.length === 0 && (
          <li className="open-with-empty">
            None of your own yet. VS Code, Cursor and PyCharm are found by themselves.
          </li>
        )}
        {rows.map((app, index) =>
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
              className={`open-with-row${chosen === index ? ' selected' : ''}`}
              role="option"
              aria-selected={chosen === index}
              tabIndex={0}
              onClick={() => setSelected(index)}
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
            setSelected(value.length)
            setEditing({ index: value.length, name: '', command: '', fresh: true })
          }}
          disabled={!!editing}
        >
          New
        </button>
        <button
          type="button"
          onClick={() => chosen !== null && edit(chosen)}
          disabled={chosen === null || !!editing}
        >
          Edit
        </button>
        <button type="button" onClick={remove} disabled={chosen === null || !!editing}>
          Delete
        </button>
        <button
          type="button"
          onClick={() => move(-1)}
          disabled={chosen === null || chosen === 0 || !!editing}
        >
          Move up
        </button>
        <button
          type="button"
          onClick={() => move(1)}
          disabled={chosen === null || chosen === value.length - 1 || !!editing}
        >
          Move down
        </button>
      </div>
    </div>
  )
}
