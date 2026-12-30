/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A lesson's YouTube videos (v10.40.0): each credited and linked, the player
 * only once clicked, nothing when none fits, a failure said with a way to try
 * again, and one ask per idea.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import LessonVideos from '../../src/knowledge/LessonVideos'

const keyed = vi.hoisted(() => ({ youtube: true }))
vi.mock('../../src/setup/readiness', () => ({
  useReadiness: () => ({ agents: {}, data: { s2: false, openalex: false, ...keyed } }),
}))

afterEach(() => {
  keyed.youtube = true
  cleanup()
  vi.unstubAllGlobals()
})

const VIDEO = {
  id: 'aircAruvnKk',
  title: 'But what is a neural network?',
  channel: '3Blue1Brown',
  published: '2017-10-05',
  seconds: 1120,
  views: 1000,
  why: 'Draws the layers.',
}

/**
 * Render a lesson's videos, each test under its own title (asks are remembered).
 *
 * @param title The lesson's subject.
 * @returns The render.
 */
function show(title: string) {
  return render(
    <LessonVideos
      item={{ title, kind: 'concept' }}
      path={[{ title: 'Playing Atari', kind: 'paper' }]}
      lesson="A lesson."
    />,
  )
}

it('credits each video, and loads the player only once asked to play', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ videos: [VIDEO] })),
  )
  const { container } = show('Neural networks')
  const link = await screen.findByRole('link', { name: VIDEO.title })
  expect(link.getAttribute('href')).toBe('https://www.youtube.com/watch?v=aircAruvnKk')
  expect(container.textContent).toContain('3Blue1Brown · 18:40 · 2017')
  expect(container.textContent).toContain('Draws the layers.')
  const terms = screen.getByRole('link', { name: /Terms of Service/ })
  expect(terms.getAttribute('href')).toBe('https://www.youtube.com/t/terms')
  expect(container.querySelector('iframe')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /^Play/ }))
  expect(container.querySelector('iframe')?.getAttribute('src')).toContain('/embed/aircAruvnKk')
})

it('shows nothing when no video fits', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ videos: [] })),
  )
  const { container } = show('A narrow idea')
  await vi.waitFor(() => expect(container.textContent).toBe(''))
})

it('says why it failed, and asks again', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ error: 'The limit is used up.' }, { status: 502 }))
    .mockResolvedValue(Response.json({ videos: [VIDEO] }))
  vi.stubGlobal('fetch', fetcher)
  const { container } = show('Backpropagation')
  const again = await screen.findByRole('button', { name: 'Try again' })
  expect(container.textContent).toContain('The limit is used up.')
  fireEvent.click(again)
  await screen.findByRole('link', { name: VIDEO.title })
})

it('asks once for a lesson closed and reopened', async () => {
  const fetcher = vi.fn(async () => Response.json({ videos: [VIDEO] }))
  vi.stubGlobal('fetch', fetcher)
  show('Gradient descent').unmount()
  show('Gradient descent')
  await screen.findByRole('link', { name: VIDEO.title })
  expect(fetcher).toHaveBeenCalledOnce()
})

it('writes a length past an hour as YouTube does', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ videos: [{ ...VIDEO, seconds: 3729 }] })),
  )
  const { container } = show('A long lecture')
  await screen.findByRole('link', { name: VIDEO.title })
  expect(container.textContent).toContain('1:02:09')
})

it('never asks without a YouTube key', () => {
  keyed.youtube = false
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  const { container } = show('Attention')
  expect(container.textContent).toBe('')
  expect(fetcher).not.toHaveBeenCalled()
})
