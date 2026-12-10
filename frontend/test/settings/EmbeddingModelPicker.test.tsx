// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The embedding model picker, shaped like the quick search: the listing
 * fetched before focus, Suggested then Hugging Face (suggested models not
 * repeated), sizes for models not yet downloaded, filtering as you type, the
 * keyboard (↑↓, Enter, Esc) with its footer, a pick setting the query prefix
 * it wants, and a typed id used as-is.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import EmbeddingModelPicker from '../../src/settings/EmbeddingModelPicker'

const BGE_PREFIX = 'Represent this sentence for searching relevant passages: '
const SUGGESTED = [
  {
    id: 'sentence-transformers/all-MiniLM-L6-v2',
    size_mb: 90,
    note: 'Fast and small. The default.',
    query_prefix: '',
    downloaded: true,
  },
  {
    id: 'BAAI/bge-small-en-v1.5',
    size_mb: 130,
    note: 'Better recall.',
    query_prefix: BGE_PREFIX,
    downloaded: false,
  },
]

/** The queries the hub was searched with, and what it answers. */
let searched: string[] = []
let results: { id: string; downloads: number; size_mb: number | null; downloaded: boolean }[] = []

beforeEach(() => {
  searched = []
  results = [
    // Also suggested: not listed twice.
    { id: 'BAAI/bge-small-en-v1.5', downloads: 9_000_000, size_mb: 133, downloaded: false },
    { id: 'thenlper/gte-small', downloads: 1_250_000, size_mb: 67, downloaded: false },
    { id: 'BAAI/bge-m3', downloads: 37_700_000, size_mb: null, downloaded: false },
  ]
  vi.stubGlobal('fetch', async (url: string) => {
    searched.push(new URL(url, 'http://x').searchParams.get('q') ?? '')
    return new Response(JSON.stringify({ suggested: SUGGESTED, results }), { status: 200 })
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** The field. */
const field = () => screen.getByRole('combobox', { name: 'Embedding model' })

/**
 * Render the picker, let its listing land, and focus the field.
 *
 * @returns The pick callback.
 */
async function open() {
  const onPick = vi.fn()
  render(<EmbeddingModelPicker value="sentence-transformers/all-MiniLM-L6-v2" onPick={onPick} />)
  await waitFor(() => expect(searched).toEqual(['']))
  fireEvent.focus(field())
  await screen.findByText('thenlper/gte-small')
  return onPick
}

it('fetches before focus, so the list opens full: Suggested, then Hugging Face', async () => {
  await open()
  expect(searched).toEqual(['']) // focusing didn't fetch again
  expect(screen.getByText('Suggested')).toBeTruthy()
  expect(screen.getByText('Hugging Face')).toBeTruthy()
  expect(screen.getAllByText('BAAI/bge-small-en-v1.5')).toHaveLength(1)
})

it('names a model’s size until it’s downloaded, with a hub result’s downloads', async () => {
  await open()
  expect(screen.getByText('Downloaded · Fast and small. The default.')).toBeTruthy()
  expect(screen.getByText('~130 MB · Better recall.')).toBeTruthy()
  expect(screen.getByText('~67 MB · 1.3M downloads')).toBeTruthy()
  expect(screen.getByText('37.7M downloads')).toBeTruthy() // size unknown: downloads alone
})

it('a click picks, and a suggested model brings its query prefix', async () => {
  const onPick = await open()
  fireEvent.mouseDown(screen.getByText('BAAI/bge-small-en-v1.5'))
  expect(onPick).toHaveBeenCalledWith('BAAI/bge-small-en-v1.5', BGE_PREFIX)
  expect(screen.queryByText('Suggested')).toBeNull() // closed
})

it('the keyboard walks one list, and the footer says what Enter does', async () => {
  const onPick = await open()
  expect(screen.getByText('↑↓ to choose a model · Esc to cancel')).toBeTruthy()
  fireEvent.keyDown(field(), { key: 'ArrowDown' }) // MiniLM
  fireEvent.keyDown(field(), { key: 'ArrowDown' }) // bge-small, prefixed
  expect(screen.getByText('Enter uses this model, and sets the query prefix it wants')).toBeTruthy()
  fireEvent.keyDown(field(), { key: 'ArrowDown' }) // into the hub's
  fireEvent.keyDown(field(), { key: 'Enter' })
  expect(onPick).toHaveBeenCalledWith('thenlper/gte-small', '')
})

it('typing filters the suggestions, searches the hub, and offers the text as an id', async () => {
  const onPick = await open()
  fireEvent.change(field(), { target: { value: 'bge' } })
  expect(screen.queryByText('sentence-transformers/all-MiniLM-L6-v2')).toBeNull()
  await waitFor(() => expect(searched).toContain('bge'))
  // Not a listed model, so its own first row — selected, for Enter.
  expect(screen.getByText('Enter uses “bge” as the model id')).toBeTruthy()
  fireEvent.keyDown(field(), { key: 'Enter' })
  expect(onPick).toHaveBeenCalledWith('bge', '')
})

it('Esc closes the list and keeps the model', async () => {
  const onPick = await open()
  fireEvent.change(field(), { target: { value: 'gte' } })
  fireEvent.keyDown(field(), { key: 'Escape' })
  expect(screen.queryByText('Suggested')).toBeNull()
  expect(onPick).not.toHaveBeenCalled()
  expect((field() as HTMLInputElement).value).toBe('sentence-transformers/all-MiniLM-L6-v2')
})

it('says so when Hugging Face can’t be reached', async () => {
  results = []
  render(<EmbeddingModelPicker value="x" onPick={vi.fn()} />)
  fireEvent.focus(field())
  expect(await screen.findByText('Hugging Face can’t be reached.')).toBeTruthy()
})
