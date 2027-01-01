// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The first-run setup — skipping ends on where to add keys later; saving a vendor points Nova at it.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import SetupModal from '../../src/setup/SetupModal'

/** A config as the template ships it: keyless, the crew on Anthropic.
 * @returns The config.
 */
function templateConfig() {
  return {
    providers: {
      default_provider: 's2',
      s2: { api_key: '' },
      openalex: { api_key: '', mailto: '' },
    },
    llm: {
      providers: {
        anthropic: { api_key: '' },
        openai: { api_key: '', base_url: '' },
        google: { api_key: '' },
        ollama: { base_url: '' },
      },
      agents: [
        { id: 'researcher', model: 'anthropic:claude-sonnet-4-6' },
        { id: 'summarizer', model: 'anthropic:claude-haiku-4-5' },
      ],
    },
  }
}

/** Stub the settings endpoints, recording each PUT's config.
 * @param crews What `/api/settings/default-models` picks per vendor.
 * @param refused The model it picked around, if any.
 * @returns The PUT bodies, in order.
 */
function stubServer(crews: Record<string, Record<string, string>>, refused: string | null = null) {
  const puts: ReturnType<typeof templateConfig>[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/settings' && init?.method === 'PUT') {
        const { config } = JSON.parse(String(init.body))
        puts.push(config)
        return Response.json({ path: '/config.json', config })
      }
      if (url === '/api/settings')
        return Response.json({ path: '/config.json', config: templateConfig() })
      if (url === '/api/settings/models')
        return Response.json({ models: {}, vendors: Object.keys(crews), known: [] })
      if (url === '/api/settings/default-models') {
        const { vendor } = JSON.parse(String(init?.body))
        return Response.json({ agents: crews[vendor] ?? {}, refused })
      }
      if (url === '/api/settings/readiness')
        return Response.json({ agents: {}, data: { s2: false, openalex: false } })
      return new Response(null, { status: 404 })
    }),
  )
  return puts
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('skipping ends on the page that says where to add keys later, saving nothing', async () => {
  const puts = stubServer({})
  const onClose = vi.fn()
  render(<SetupModal onClose={onClose} />)
  expect(screen.getByText(/rate limits/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Skip setup' }))
  expect(screen.getByText(/running without an AI model/)).toBeTruthy()
  expect(screen.getAllByText('Settings → Agents → Model Providers').length).toBeGreaterThan(0)
  // No data key either: a warning card of its own, and where to add one.
  const dataWarning = screen.getByText(/without a Semantic Scholar or OpenAlex key/)
  expect(dataWarning.className).toBe('setup-warn')
  expect(screen.getByText('Settings → Data Providers')).toBeTruthy()
  // Both warnings first, together, then where to add each.
  const order = [...document.querySelectorAll('.setup-body p')].map((line) => line.className)
  expect(order).toEqual(['setup-warn', 'setup-warn', 'setup-later', 'setup-later', 'setup-later'])
  expect(screen.getByText('Settings → Graphs → Knowledge Graph')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Start exploring' }))
  expect(onClose).toHaveBeenCalled()
  expect(puts).toHaveLength(0)
})

it('says what runs without AI on the Nova page', () => {
  stubServer({})
  render(<SetupModal onClose={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByText(/reduced functionality/)).toBeTruthy()
})

it('saves a vendor’s key and moves the crew onto its models', async () => {
  const puts = stubServer(
    { google: { researcher: 'gemini-pro', summarizer: 'gemini-flash' } },
    'gemini-4-neon',
  )
  render(<SetupModal onClose={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  fireEvent.click(screen.getByRole('radio', { name: /Google/ }))
  const key = document.querySelector('.setup-field input') as HTMLInputElement
  fireEvent.change(key, { target: { value: 'AIza-test' } })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save and finish' }))
  await waitFor(() => expect(screen.getByText(/Every feature is ready/)).toBeTruthy())
  // A free key: what it can't use, and what it got.
  expect(screen.getByText(/can’t use gemini-4-neon, so gemini-pro was chosen/)).toBeTruthy()
  // Still no data key: the last page warns about that alone.
  expect(screen.getByText(/without a Semantic Scholar or OpenAlex key/)).toBeTruthy()
  const last = puts[puts.length - 1]
  expect(last.llm.providers.google.api_key).toBe('AIza-test')
  expect(last.llm.agents.map((agent) => agent.model)).toEqual([
    'google:gemini-pro',
    'google:gemini-flash',
  ])
})

it('drops the data warning once a Semantic Scholar key is given', async () => {
  stubServer({})
  render(<SetupModal onClose={() => {}} />)
  const s2Key = document.querySelector('.setup-field input') as HTMLInputElement
  fireEvent.change(s2Key, { target: { value: 's2-test' } })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save and finish' }))
  await waitFor(() => expect(screen.getByText(/running without an AI model/)).toBeTruthy())
  expect(screen.queryByText(/without a Semantic Scholar or OpenAlex key/)).toBeNull()
})

it('keeps Nova off, and says why, when the vendor can’t be reached', async () => {
  stubServer({})
  render(<SetupModal onClose={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  fireEvent.click(screen.getByRole('radio', { name: /Ollama/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save and finish' }))
  await waitFor(() => expect(screen.getByText(/couldn’t reach/)).toBeTruthy())
  expect(screen.getByText('Apply Default Models')).toBeTruthy()
})

it('takes the YouTube key on a page of its own, after Nova’s', async () => {
  const puts = stubServer({})
  render(<SetupModal onClose={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByRole('heading', { name: 'Lesson videos' })).toBeTruthy()
  const key = document.querySelector('.setup-field input') as HTMLInputElement
  fireEvent.change(key, { target: { value: ' yt-test ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save and finish' }))
  await waitFor(() => expect(screen.getByText(/running without an AI model/)).toBeTruthy())
  expect(puts[0].providers).toMatchObject({ youtube: { api_key: 'yt-test' } })
  expect(screen.queryByText(/For videos in lessons/)).toBeNull()
})
