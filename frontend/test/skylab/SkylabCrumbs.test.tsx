// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Where you are in Skylab — the Jupyter server, the folders, the open file as one
 *   breadcrumb; a folder opening its page; the path as the server names it as the tooltip and
 *   copied by ⧉, and the server's address at the top (v10.25.0).
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import SkylabCrumbs from '../../src/skylab/SkylabCrumbs'

afterEach(cleanup)

it('shows the server, the folders and the file, and opens a folder’s page', () => {
  const onFolder = vi.fn()
  render(
    <SkylabCrumbs
      rootLabel="127.0.0.1:8888"
      rootPath="http://127.0.0.1:8888"
      at="Deep RL/Playing Atari/dqn.ipynb"
      isFile
      onFolder={onFolder}
    />,
  )
  const crumbs = screen.getByRole('navigation', { name: 'Where you are in Skylab' })
  expect(crumbs.textContent).toBe('127.0.0.1:8888›Deep RL›Playing Atari›dqn')
  expect(crumbs.title).toBe('127.0.0.1:8888: Deep RL/Playing Atari/dqn.ipynb')
  // The file is where you are, not a link; the folders and the top are.
  expect(screen.queryByRole('button', { name: 'dqn' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Playing Atari' }))
  fireEvent.click(screen.getByRole('button', { name: '127.0.0.1:8888' }))
  expect(onFolder.mock.calls).toEqual([['Deep RL/Playing Atari'], ['']])
})

it('copies the path as the server names it with ⧉, and the server at the top', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.assign(navigator, { clipboard: { writeText } })
  const { rerender } = render(
    <SkylabCrumbs
      rootLabel="127.0.0.1:8888"
      rootPath="http://127.0.0.1:8888"
      at="RL/sac.md"
      isFile
      onFolder={() => {}}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Copy the path' }))
  expect(writeText).toHaveBeenCalledWith('RL/sac.md')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy())
  rerender(
    <SkylabCrumbs
      rootLabel="127.0.0.1:8888"
      rootPath="http://127.0.0.1:8888"
      at=""
      isFile={false}
      onFolder={() => {}}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: /Copy the path|Copied/ }))
  expect(writeText).toHaveBeenLastCalledWith('http://127.0.0.1:8888')
})
