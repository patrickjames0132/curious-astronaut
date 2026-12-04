// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Where you are in Skylab — the folder, the folders, the open file as one breadcrumb;
 *   a folder opening its page; the full path on disk as the tooltip and copied by ⧉, in the
 *   folder's own separators.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import SkylabCrumbs, { diskPath } from '../../src/skylab/SkylabCrumbs'

afterEach(cleanup)

it('spells a place on disk in the folder’s own separators', () => {
  expect(diskPath('/Users/p/Documents/Skylab', 'RL/dqn.ipynb')).toBe(
    '/Users/p/Documents/Skylab/RL/dqn.ipynb',
  )
  expect(diskPath('C:\\Users\\p\\Skylab', 'RL/dqn.ipynb')).toBe(
    'C:\\Users\\p\\Skylab\\RL\\dqn.ipynb',
  )
  expect(diskPath('/Users/p/Skylab/', '')).toBe('/Users/p/Skylab/')
})

it('shows the folder, the folders and the file, and opens a folder’s page', () => {
  const onFolder = vi.fn()
  render(
    <SkylabCrumbs
      rootLabel="~/Documents/Skylab"
      rootPath="/Users/p/Documents/Skylab"
      at="Deep RL/Playing Atari/dqn.ipynb"
      isFile
      onFolder={onFolder}
    />,
  )
  const crumbs = screen.getByRole('navigation', { name: 'Where you are in Skylab' })
  expect(crumbs.textContent).toBe('~/Documents/Skylab›Deep RL›Playing Atari›dqn')
  expect(crumbs.title).toBe('/Users/p/Documents/Skylab/Deep RL/Playing Atari/dqn.ipynb')
  // The file is where you are, not a link; the folders and the top are.
  expect(screen.queryByRole('button', { name: 'dqn' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Playing Atari' }))
  fireEvent.click(screen.getByRole('button', { name: '~/Documents/Skylab' }))
  expect(onFolder.mock.calls).toEqual([['Deep RL/Playing Atari'], ['']])
})

it('copies the full path on disk with ⧉', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.assign(navigator, { clipboard: { writeText } })
  render(
    <SkylabCrumbs
      rootLabel="~/Documents/Skylab"
      rootPath="/Users/p/Documents/Skylab"
      at="RL/sac.md"
      isFile
      onFolder={() => {}}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Copy the path' }))
  expect(writeText).toHaveBeenCalledWith('/Users/p/Documents/Skylab/RL/sac.md')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy())
})
