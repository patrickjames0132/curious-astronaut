// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A folder setting (Skylab's, and since 2026-12-21 Skills') — the default written out, not an empty box meaning it;
 *   the default itself, or the box left empty, saving as no setting; another folder saving as typed;
 *   the 📁 button filling in the folder the OS chooser picked.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_SKYLAB_DIR, FolderInput } from '../../src/settings/SettingsModal'

/**
 * The row as the modal holds it: the draft feeds the saved folder back in.
 *
 * @param props Component props.
 * @param props.onChange Sees each folder the row saves.
 * @returns The Skylab folder row.
 */
function Held({ onChange }: { onChange: (folder: string | null) => void }) {
  const [folder, setFolder] = useState<string | null>(null)
  return (
    <FolderInput
      value={folder}
      fallback={DEFAULT_SKYLAB_DIR}
      onChange={(next) => {
        setFolder(next)
        onChange(next)
      }}
    />
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows the default folder written out, and saves the default as no setting', () => {
  const onChange = vi.fn()
  render(<FolderInput fallback={DEFAULT_SKYLAB_DIR} value={null} onChange={onChange} />)
  const box = screen.getByRole('textbox') as HTMLInputElement
  expect(box.value).toBe(DEFAULT_SKYLAB_DIR)
  fireEvent.change(box, { target: { value: '~/Research/Notes' } })
  expect(onChange).toHaveBeenLastCalledWith('~/Research/Notes')
  // Cleared to type another: kept empty while typing, the default once left.
  fireEvent.change(box, { target: { value: '' } })
  expect(onChange).toHaveBeenLastCalledWith(null)
  expect(box.value).toBe('')
  fireEvent.blur(box)
  expect(box.value).toBe(DEFAULT_SKYLAB_DIR)
  fireEvent.change(box, { target: { value: ` ${DEFAULT_SKYLAB_DIR} ` } })
  expect(onChange).toHaveBeenLastCalledWith(null)
})

it('shows a folder set before', () => {
  render(
    <FolderInput fallback={DEFAULT_SKYLAB_DIR} value="/Volumes/Work/Skylab" onChange={() => {}} />,
  )
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('/Volumes/Work/Skylab')
})

it('the 📁 button asks the server for a folder and takes the one picked', async () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ path: '/Volumes/Work/Lab' })))
  vi.stubGlobal('fetch', fetchMock)
  const onChange = vi.fn()
  render(<Held onChange={onChange} />)
  fireEvent.click(screen.getByRole('button', { name: /Browse/ }))
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('/Volumes/Work/Lab'))
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('/Volumes/Work/Lab')
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
  expect(url).toBe('/api/settings/pick')
  expect(JSON.parse(String(init.body))).toEqual({ kind: 'folder' })
})

it('a cancelled folder pick changes nothing', async () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ path: null })))
  vi.stubGlobal('fetch', fetchMock)
  const onChange = vi.fn()
  render(
    <FolderInput fallback={DEFAULT_SKYLAB_DIR} value="/Volumes/Work/Skylab" onChange={onChange} />,
  )
  const button = screen.getByRole('button', { name: /Browse/ })
  fireEvent.click(button)
  await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  await waitFor(() => expect(button).not.toHaveProperty('disabled', true))
  expect(onChange).not.toHaveBeenCalled()
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('/Volumes/Work/Skylab')
})
