/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The embedding model picker (Settings › Library › Embedding › Model), shaped
 * like the full-screen chat's quick search (Patrick, at review): a field you
 * type into, and a list that pops **over** the settings below it — the rows
 * don't move — with its sections, a keyboard selection and a footer saying
 * what Enter does. It borrows the quick search's panel and row styles
 * (`mentions/mentions.css`) so the two read as one control.
 *
 * Where the quick search lists cached results first and the provider's
 * after, this lists **Suggested** first — the curated few, filtered by what's
 * typed, each setting the query prefix it wants — then **Hugging Face**: its
 * sentence-transformers embedders matching the text, with a spinner and a
 * status line while the search runs. A row names a model's download size
 * unless it's downloaded already, and a hub result its downloads too. Typed
 * text that isn't a listed model gets a first row of its own, "Use …", so any
 * model id still works, offline included.
 *
 * The listing is fetched as the row first shows, so focusing the field opens
 * onto a full list rather than one that grows as answers land. Picking a
 * model that isn't suggested resets the query prefix to none — right for
 * most models; the prefix row's hint says when to set one.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { useEffect, useRef, useState } from 'react'
import { getEmbeddingModels, type EmbeddingModels } from '../api'
import { usePresence } from '../ui/usePresence'
import '../mentions/mentions.css'

/** How long typing pauses before the hub is searched. */
const SEARCH_DELAY_MS = 300

/** One row of the list: a model to use, and the query prefix that comes with it. */
interface Choice {
  kind: 'typed' | 'suggested' | 'hub'
  id: string
  queryPrefix: string
  /** The muted line under the id. */
  meta: string
}

/**
 * A download count, short: 12.3M, 450k, 980.
 *
 * @param count The count.
 * @returns The short form.
 */
function shortCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`
  if (count >= 1_000) return `${Math.round(count / 1_000)}k`
  return String(count)
}

/**
 * What a model costs to pick: nothing when it's downloaded, else its size.
 *
 * @param downloaded It's in the local Hugging Face cache already.
 * @param sizeMb Its download size, when known.
 * @returns "Downloaded", "~90 MB", or null when the size isn't known.
 */
function costLabel(downloaded: boolean, sizeMb: number | null): string | null {
  if (downloaded) return 'Downloaded'
  return sizeMb ? `~${sizeMb} MB` : null
}

/**
 * The footer line: what Enter does with the row the keyboard is on.
 *
 * @param choice The highlighted row, or null.
 * @returns The hint.
 */
function hintFor(choice: Choice | null): string {
  if (!choice) return '↑↓ to choose a model · Esc to cancel'
  if (choice.kind === 'typed') return `Enter uses “${choice.id}” as the model id`
  if (choice.kind === 'suggested' && choice.queryPrefix) {
    return 'Enter uses this model, and sets the query prefix it wants'
  }
  return 'Enter uses this model'
}

/**
 * Render the picker.
 *
 * @param props        The picker's inputs.
 * @param props.value  The configured model id.
 * @param props.onPick Set the model, and the query prefix it wants.
 * @returns The field and, while it has focus, its list.
 */
export default function EmbeddingModelPicker({
  value,
  onPick,
}: {
  value: string
  onPick: (model: string, queryPrefix: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [highlighted, setHighlighted] = useState(-1)
  const [models, setModels] = useState<EmbeddingModels>({ suggested: [], results: [] })
  const [searching, setSearching] = useState(true)
  const presence = usePresence(open)
  const listRef = useRef<HTMLDivElement>(null)

  // Search as the query settles; the empty query — fetched as the row first
  // shows, before any focus — lists the most downloaded. The latest answer wins.
  useEffect(() => {
    let current = true
    setSearching(true)
    const timer = window.setTimeout(
      () => {
        void getEmbeddingModels(query.trim()).then((found) => {
          if (!current) return
          setModels(found)
          setSearching(false)
        })
      },
      query.trim() ? SEARCH_DELAY_MS : 0,
    )
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [query])

  const typed = query.trim()
  const lowered = typed.toLowerCase()
  const suggested: Choice[] = models.suggested
    .filter((model) => !lowered || model.id.toLowerCase().includes(lowered))
    .map((model) => ({
      kind: 'suggested',
      id: model.id,
      queryPrefix: model.query_prefix,
      meta: [costLabel(model.downloaded, model.size_mb), model.note].filter(Boolean).join(' · '),
    }))
  const suggestedIds = new Set(models.suggested.map((model) => model.id))
  const hub: Choice[] = models.results
    .filter((model) => !suggestedIds.has(model.id))
    .map((model) => ({
      kind: 'hub',
      id: model.id,
      queryPrefix: '',
      meta: [costLabel(model.downloaded, model.size_mb), `${shortCount(model.downloads)} downloads`]
        .filter(Boolean)
        .join(' · '),
    }))
  const listed = [...suggested, ...hub].some((choice) => choice.id === typed)
  const typedRow: Choice[] =
    typed && !listed
      ? [{ kind: 'typed', id: typed, queryPrefix: '', meta: 'A model id, as typed' }]
      : []
  // One list for the keyboard: the typed row, then the two sections.
  const rows = [...typedRow, ...suggested, ...hub]

  // Typing selects the first row, as the quick search's search row is; an
  // empty field selects nothing, so Enter can't pick by accident.
  useEffect(() => {
    setHighlighted(typed ? 0 : -1)
  }, [typed])

  // Keep the keyboard's row in view (optional-called: jsdom has no scrollIntoView).
  useEffect(() => {
    listRef.current?.querySelector('.mention-row.on')?.scrollIntoView?.({ block: 'nearest' })
  }, [highlighted])

  const close = () => {
    setOpen(false)
    setQuery('')
  }

  const pick = (choice: Choice) => {
    onPick(choice.id, choice.queryPrefix)
    close()
  }

  /**
   * One row, as the quick search draws them.
   *
   * @param choice The row's model.
   * @param index  Its place in the keyboard's list.
   * @param icon   Its section's mark.
   * @returns The row.
   */
  const row = (choice: Choice, index: number, icon: string) => (
    <button
      key={`${choice.kind}:${choice.id}`}
      type="button"
      role="option"
      aria-selected={index === highlighted}
      className={`mention-row${index === highlighted ? ' on' : ''}${choice.id === value ? ' current' : ''}`}
      title={choice.id}
      // Pointer-down, not click: the field's blur would close the list first.
      onMouseDown={(event) => {
        event.preventDefault()
        pick(choice)
      }}
    >
      <span className="mention-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="mention-text">
        <span className="mention-title model-picker-id">{choice.id}</span>
        {choice.meta && <span className="mention-meta">{choice.meta}</span>}
      </span>
    </button>
  )

  return (
    <div className="model-picker settings-wide">
      <input
        type="text"
        role="combobox"
        aria-label="Embedding model"
        aria-expanded={open}
        aria-autocomplete="list"
        spellCheck={false}
        autoComplete="off"
        // While open the field is the search; the model shows as its placeholder.
        value={open ? query : value}
        placeholder={open ? value || 'Search, or type a model id' : 'Choose a model'}
        title={value}
        onFocus={() => setOpen(true)}
        onBlur={close}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setOpen(true)
            setHighlighted(Math.min(rows.length - 1, highlighted + 1))
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            setHighlighted(Math.max(-1, highlighted - 1))
          } else if (event.key === 'Enter') {
            event.preventDefault()
            const choice = rows[highlighted]
            if (choice) pick(choice)
          } else if (event.key === 'Escape' && open) {
            event.stopPropagation() // closes the list, not the modal
            close()
          }
        }}
      />
      {presence.present && (
        <div
          className={`mention-panel model-picker-panel${presence.closing ? ' closing' : ''}`}
          onAnimationEnd={presence.onAnimationEnd}
        >
          <div ref={listRef} className="mention-list" role="listbox" aria-label="Embedding models">
            {typedRow.map((choice) => row(choice, 0, '⌨️'))}
            {suggested.length > 0 && <div className="mention-head">Suggested</div>}
            {suggested.map((choice, index) => row(choice, typedRow.length + index, '⭐'))}
            <div className="mention-head">
              Hugging Face
              {searching && (
                <span className="spin mention-spin" role="status" aria-label="Searching" />
              )}
            </div>
            {searching && hub.length === 0 && (
              <div className="mention-step" aria-live="polite">
                Searching Hugging Face…
              </div>
            )}
            {!searching && hub.length === 0 && (
              <div className="mention-step">
                {typed ? 'No other matches on Hugging Face.' : 'Hugging Face can’t be reached.'}
              </div>
            )}
            {hub.map((choice, index) =>
              row(choice, typedRow.length + suggested.length + index, '🤗'),
            )}
          </div>
          <div className="mention-hint">{hintFor(rows[highlighted] ?? null)}</div>
        </div>
      )}
    </div>
  )
}
