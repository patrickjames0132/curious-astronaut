/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The paging tools a long list carries: « ‹ Page [n] of N › », the n a box
 * to type a page into, and a Per page select. Frontier's table had them
 * first (v9.90.0); the Criticisms card pages its pairs with the same ones
 * (v9.100.0), so they're shared here and can't drift apart. Each card tints
 * them with its own ink through `--pager-ink` (the app's teal by default).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState } from 'react'
import './pager.css'

/** One page of a list: its items, the page shown, how many there are, and
 *  where the page starts. */
export interface ListPage<Item> {
  items: Item[]
  page: number
  pages: number
  first: number
}

/**
 * One page of a list, the page clamped to the pages there are.
 *
 * @param items The whole list.
 * @param page The page wanted, from 1.
 * @param perPage How many to a page.
 * @returns The page.
 */
export function pageOf<Item>(items: Item[], page: number, perPage: number): ListPage<Item> {
  const pages = Math.max(1, Math.ceil(items.length / perPage))
  const shown = Math.min(Math.max(1, page), pages)
  const first = (shown - 1) * perPage
  return { items: items.slice(first, first + perPage), page: shown, pages, first }
}

/**
 * "Page [n] of N", the n a box to type a page into (Patrick, 2026-12-21:
 * the arrows alone take a while on a long list). Enter or leaving the box
 * goes there, clamped to the pages there are; Escape puts the page back.
 *
 * @param props Component props.
 * @param props.page The page shown.
 * @param props.pages How many there are.
 * @param props.onGo Go to a page.
 * @returns The box and its words.
 */
function PageBox({
  page,
  pages,
  onGo,
}: {
  page: number
  pages: number
  onGo: (page: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    const wanted = Number(draft)
    setDraft(null)
    if (draft.trim() === '' || Number.isNaN(wanted)) return
    const next = Math.min(Math.max(1, Math.round(wanted)), pages)
    if (next !== page) onGo(next)
  }
  return (
    <span className="pager-of">
      Page
      <input
        type="text"
        inputMode="numeric"
        className="pager-input"
        aria-label="Page"
        title={`Type a page, 1 to ${pages}, then Enter`}
        value={draft ?? String(page)}
        size={Math.max(2, String(pages).length)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setDraft(event.target.value.replace(/[^0-9]/g, ''))}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit()
          if (event.key === 'Escape') setDraft(null)
        }}
      />
      of {pages}
    </span>
  )
}

/**
 * The page buttons: first, previous, the page box, next, last.
 *
 * @param props Component props.
 * @param props.page The page shown.
 * @param props.pages How many there are.
 * @param props.onGo Go to a page.
 * @returns The buttons.
 */
export function Pager({
  page,
  pages,
  onGo,
}: {
  page: number
  pages: number
  onGo: (page: number) => void
}) {
  return (
    <div className="pager" role="group" aria-label="Pages">
      <button
        type="button"
        onClick={() => onGo(1)}
        disabled={page <= 1}
        aria-label="First page"
        title="First page"
      >
        «
      </button>
      <button
        type="button"
        onClick={() => onGo(page - 1)}
        disabled={page <= 1}
        aria-label="Previous page"
        title="Previous page"
      >
        ‹
      </button>
      <PageBox page={page} pages={pages} onGo={onGo} />
      <button
        type="button"
        onClick={() => onGo(page + 1)}
        disabled={page >= pages}
        aria-label="Next page"
        title="Next page"
      >
        ›
      </button>
      <button
        type="button"
        onClick={() => onGo(pages)}
        disabled={page >= pages}
        aria-label="Last page"
        title="Last page"
      >
        »
      </button>
    </div>
  )
}

/**
 * The Per page select.
 *
 * @param props Component props.
 * @param props.value How many to a page now.
 * @param props.options The choices.
 * @param props.onChange Pick another.
 * @returns The labelled select.
 */
export function PerPage({
  value,
  options,
  onChange,
}: {
  value: number
  options: readonly number[]
  onChange: (perPage: number) => void
}) {
  return (
    <label className="per-page">
      <span className="per-page-label">Per page</span>
      <span className="pager-select">
        <select
          aria-label="Per page"
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
        >
          {options.map((count) => (
            <option key={count} value={count}>
              {count}
            </option>
          ))}
        </select>
      </span>
    </label>
  )
}
