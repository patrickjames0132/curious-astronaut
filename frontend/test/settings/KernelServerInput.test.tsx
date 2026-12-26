// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Skylab's Jupyter server row (v10.18.0) — empty leaves Skylab off and a note
 *   says so, Check asks the server with what's typed (and whether it keeps hidden files,
 *   v10.25.0), and an edit forgets the last check.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import KernelServerInput from '../../src/settings/KernelServerInput'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/**
 * The row with its own state, as Settings' draft holds it.
 *
 * @returns The row.
 */
function Row() {
  const [value, setValue] = useState({ url: '', token: '' })
  return <KernelServerInput value={value} onChange={setValue} />
}

it('checks the typed server and forgets the check on an edit', async () => {
  const asked: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      asked.push(JSON.parse(String(init.body)))
      return Response.json({
        kernel: 'python3',
        host: '10.0.0.5:8888',
        warning: 'plain http',
        hidden: true,
      })
    }),
  )
  render(<Row />)
  const check = screen.getByRole('button', { name: 'Check' }) as HTMLButtonElement
  // Empty leaves Skylab off, and the note says so: nothing to check yet.
  expect(check.disabled).toBe(true)
  expect(screen.getByText(/Skylab needs a Jupyter server/)).toBeTruthy()

  fireEvent.change(screen.getByLabelText('Server address'), {
    target: { value: 'http://10.0.0.5:8888' },
  })
  fireEvent.change(screen.getByLabelText('Token (optional)'), { target: { value: 'secret' } })
  fireEvent.click(check)
  expect((await screen.findByRole('status')).textContent).toContain('Connected to 10.0.0.5:8888')
  expect(screen.getByRole('note').textContent).toBe('plain http')
  expect(asked).toEqual([{ url: 'http://10.0.0.5:8888', token: 'secret' }])

  fireEvent.change(screen.getByLabelText('Server address'), {
    target: { value: 'http://10.0.0.6:8888' },
  })
  expect(screen.queryByRole('status')).toBeNull()
})

it('shows why a server failed', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ error: 'The Jupyter server at h:1 refused the token.' }, { status: 502 }),
    ),
  )
  render(<KernelServerInput value={{ url: 'http://h:1', token: 'x' }} onChange={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Check' }))
  expect((await screen.findByRole('alert')).textContent).toContain('refused the token')
})

it('says how to start a server that refuses hidden files', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ kernel: 'python3', host: 'h:1', warning: '', hidden: false }),
    ),
  )
  render(<KernelServerInput value={{ url: 'http://h:1', token: 'x' }} onChange={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Check' }))
  expect((await screen.findByRole('alert')).textContent).toContain(
    '--ContentsManager.allow_hidden=True',
  )
})
