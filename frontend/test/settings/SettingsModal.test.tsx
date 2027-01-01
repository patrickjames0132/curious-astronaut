// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The settings modal: loading the active config into a draft, dirty
 * detection + the Save/Discard bar, a rejected save surfacing the server's
 * field error in the footer, the PyCharm-style search reaching individual
 * rows, agent-extras editing, the native-picker config-file switch, the
 * Library section's landing switch and sub-page fields, a vendor's one-click
 * crew button, and the modal's own tour (auto-run once, then the ?).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import { Provider } from 'react-redux'
import type { ReactNode } from 'react'
import SettingsModal from '../../src/settings/SettingsModal'
import library, { loadLibrary } from '../../src/store/library'
import type { AppConfig } from '../../src/api'
import { chime } from '../../src/watch/chime'
import { setAutoTutor } from '../../src/knowledge/autoTutor'
import { DEFAULT_SHAPE, getBuildShape, setBuildShape } from '../../src/graph/buildShape'

/**
 * The lesson switch as kept, read the way the app reads it.
 *
 * @returns Whether it's on in this browser.
 */
function keptAutoTutor(): boolean {
  return localStorage.getItem('ca.knowledgeAutoTutor') === '1'
}

// The chime is Web Audio, which jsdom lacks: only whether it's asked for.
vi.mock('../../src/watch/chime', () => ({ chime: vi.fn() }))

/** A minimal but complete-enough config the modal's sections can render. */
function makeConfig(): AppConfig {
  return {
    storage: { data_dir: 'data', s2_corpus: null },
    providers: {
      default_provider: 's2',
      s2: {
        api_key: '',
        graph_url: 'https://s2.example/graph',
        recs_url: 'https://s2.example/recs',
        timeout: 30,
        min_interval: 1.1,
      },
      openalex: {
        api_key: '',
        mailto: 'me@example.org',
        base_url: 'https://openalex.example',
        timeout: 30,
        min_interval: 0.1,
      },
    },
    graph: { cache_ttl: 86400 },
    ui: { default_theme: 'dark' },
    sources: {
      semantic_enabled: true,
      embedding: {
        model: 'sentence-transformers/all-MiniLM-L6-v2',
        query_prefix: '',
        device: 'auto',
      },
      chunking: { strategy: 'fixed', unit: 'characters', size: 900, overlap: 150 },
      retrieval: { search_k: 6, hybrid: true, rrf_k: 60, chat_k: 8 },
      figures: { finder: 'vision', scan: 'lazy', neighbor_pages: 2 },
    },
    llm: {
      providers: {
        anthropic: { api_key: 'sk-test' },
        ollama: { base_url: 'http://localhost:11434/v1' },
      },
      agents: [
        { id: 'summarizer', model: 'anthropic:claude-haiku-4-5', extras: {} },
        // Unique among the agents, so a display-value query lands on it.
        { id: 'lecturer', model: 'anthropic:claude-sonnet-4-6', extras: {} },
        { id: 'researcher', model: 'anthropic:claude-opus-4-8', extras: { max_steps: 20 } },
        // The scouts complete the real crew — the Agents tab renders a card
        // per configured agent, so a short fixture would under-test it.
        { id: 'paper_scout', model: 'anthropic:claude-haiku-4-5', extras: { searches: 4 } },
        { id: 'web_scout', model: 'anthropic:claude-haiku-4-5', extras: { max_uses: 2 } },
        {
          id: 'tutor',
          model: 'anthropic:claude-sonnet-4-6',
          extras: { children: 6, lesson_words: 350 },
        },
        // The interactive visuals' own (v10.1.0).
        { id: 'visualizer', model: 'anthropic:claude-sonnet-4-6', extras: {} },
        // Nova keeps watch's (v10.10.0).
        {
          id: 'sentinel',
          model: 'anthropic:claude-haiku-5-5',
          extras: {},
        },
        // Every briefing's (v10.39.0).
        { id: 'briefer', model: 'anthropic:claude-sonnet-4-6', extras: {} },
        { id: 'ranker', model: 'anthropic:claude-sonnet-5-6', extras: {} },
        // In Agent Settings since v10.33.0; Library → Figures links to it.
        { id: 'figure_scout', model: 'anthropic:claude-haiku-5-5', extras: {} },
      ],
    },
    lookout: { recent_days: 30, picks: 5, related_from: 5 },
    untouched_section: { keep: 'me' },
  }
}

/** What Apply Default Models picks on Ollama here, per agent. */
const OLLAMA_CREW: Record<string, string> = {
  ...Object.fromEntries(
    ['researcher', 'visualizer', 'tutor', 'lecturer', 'ranker', 'sentinel', 'briefer'].map(
      (agent) => [agent, 'qwen3:8b'],
    ),
  ),
  ...Object.fromEntries(
    ['summarizer', 'paper_scout', 'web_scout', 'figure_scout'].map((agent) => [
      agent,
      'llama3.2:1b',
    ]),
  ),
}

/** The fetch stub's programmable state for one test. */
const fetchState = {
  crew: OLLAMA_CREW,
  refused: null as string | null,
  config: makeConfig(),
  path: '/repo/config.json',
  failPutWith: null as string | null,
  lastPutBody: null as unknown,
  pickAnswer: null as string | null,
  /** Every path a location switch was asked for, in order. */
  locationPuts: [] as string[],
}

beforeEach(() => {
  // The settings tour auto-runs once ever; every test but the tour's own
  // starts with it already seen, or its bubble text lands in the queries.
  localStorage.setItem('curious_astronaut.tour.settings', '1')
  fetchState.config = makeConfig()
  fetchState.path = '/repo/config.json'
  fetchState.failPutWith = null
  fetchState.crew = OLLAMA_CREW
  fetchState.refused = null
  fetchState.lastPutBody = null
  fetchState.pickAnswer = null
  fetchState.locationPuts = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (!init?.method && String(url).endsWith('/api/settings/models')) {
      return new Response(
        JSON.stringify({
          models: { anthropic: ['claude-opus-4-8'], ollama: ['qwen3:8b', 'llama3.2:1b'] },
          vendors: ['anthropic', 'ollama'],
          known: ['anthropic', 'openai', 'google', 'ollama'],
          defaults: { anthropic: { researcher: 'claude-opus-4-8' }, ollama: OLLAMA_CREW },
          prices: {
            anthropic: {
              'claude-opus-4-8': {
                input: 2,
                output: 10,
                long: { over: 272000, input: 4, output: 15 },
              },
            },
          },
        }),
        { status: 200 },
      )
    }
    if (init?.method === 'POST' && String(url).endsWith('/api/settings/default-models'))
      return Response.json({ agents: fetchState.crew, refused: fetchState.refused })
    if (!init?.method && String(url).endsWith('/api/sources')) {
      // The library list, read for the embedding model's token budget.
      return new Response(
        JSON.stringify({ available: true, sources: [], default_chunking: null, max_tokens: 254 }),
        { status: 200 },
      )
    }
    if (init?.method === 'POST' && String(url).endsWith('/api/settings/pick')) {
      return new Response(JSON.stringify({ path: fetchState.pickAnswer }), { status: 200 })
    }
    if (init?.method === 'PUT' && String(url).endsWith('/api/settings')) {
      fetchState.lastPutBody = JSON.parse(String(init.body))
      if (fetchState.failPutWith) {
        return new Response(JSON.stringify({ error: fetchState.failPutWith }), { status: 400 })
      }
      fetchState.config = (fetchState.lastPutBody as { config: AppConfig }).config
    }
    if (init?.method === 'PUT' && String(url).endsWith('/api/settings/location')) {
      fetchState.path = (JSON.parse(String(init.body)) as { path: string }).path
      fetchState.locationPuts.push(fetchState.path)
    }
    return new Response(JSON.stringify({ path: fetchState.path, config: fetchState.config }), {
      status: 200,
    })
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

/** The library store Settings reads since v10.0.0 (its re-embed notice). */
let libraryStore = configureStore({ reducer: { library } })

/**
 * Render inside the library store.
 *
 * @param node What to render.
 * @returns RTL's render result.
 */
const renderInStore = (node: ReactNode) => render(<Provider store={libraryStore}>{node}</Provider>)

/** Render the modal open and wait for the config to load. */
async function renderOpen() {
  const onClose = vi.fn()
  renderInStore(<SettingsModal open onClose={onClose} />)
  await screen.findByText('Default data source')
  return onClose
}

describe('SettingsModal', () => {
  it('renders nothing while closed', () => {
    renderInStore(<SettingsModal open={false} onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('loads the active config and shows its values', async () => {
    await renderOpen()
    expect(screen.getByDisplayValue('86400')).toBeTruthy()
  })

  it('editing raises the save bar; discard clears it', async () => {
    await renderOpen()
    fireEvent.change(screen.getByDisplayValue('86400'), { target: { value: '123' } })
    expect(await screen.findByText('Unsaved changes')).toBeTruthy()
    fireEvent.click(screen.getByText('Discard'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    expect(screen.getByDisplayValue('86400')).toBeTruthy()
  })

  it('save PUTs the whole config, unknown sections included', async () => {
    await renderOpen()
    fireEvent.change(screen.getByDisplayValue('86400'), { target: { value: '123' } })
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    const body = fetchState.lastPutBody as { config: AppConfig }
    expect(body.config.graph.cache_ttl).toBe(123)
    expect(body.config.untouched_section).toEqual({ keep: 'me' })
  })

  it('a rejected save shows the server field error and keeps the draft', async () => {
    fetchState.failPutWith = 'cache_ttl: input should be ≥ 0'
    await renderOpen()
    fireEvent.change(screen.getByDisplayValue('86400'), { target: { value: '-1' } })
    fireEvent.click(await screen.findByText('Save'))
    expect(await screen.findByText(/cache_ttl/)).toBeTruthy()
    expect(screen.getByText('Unsaved changes')).toBeTruthy() // still dirty
  })

  it('search reaches individual rows, not just section labels', async () => {
    await renderOpen()
    fireEvent.change(screen.getByPlaceholderText('Search settings'), {
      target: { value: 'beats' },
    })
    // The nav narrows to Agents (the only section with a matching row) and
    // the pane auto-switches to it, showing only the matching rows.
    expect(await screen.findByText('Lecture length')).toBeTruthy()
    expect(screen.getByLabelText('Minimum lecture beats')).toBeTruthy()
    expect(screen.getByLabelText('Maximum lecture beats')).toBeTruthy()
    expect(screen.queryByText('Default data source')).toBeNull()
    expect(screen.queryByText('Citations corpus')).toBeNull()
  })

  it('agent extras edit into llm.agents, and clearing removes the override', async () => {
    await renderOpen()
    openAgentTuning('Researcher')
    const stepBudget = await screen.findByDisplayValue('20') // researcher max_steps override
    fireEvent.change(stepBudget, { target: { value: '8' } })
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    let body = fetchState.lastPutBody as { config: AppConfig }
    expect(body.config.llm.agents.find((agent) => agent.id === 'researcher')?.extras).toEqual({
      max_steps: 8,
    })
    // Clearing the field deletes the override (back to the code default).
    fireEvent.change(screen.getByDisplayValue('8'), { target: { value: '' } })
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    body = fetchState.lastPutBody as { config: AppConfig }
    expect(body.config.llm.agents.find((agent) => agent.id === 'researcher')?.extras).toEqual({})
  })

  it("Sentinel's tab keeps only its model; the rest is Lookout's", async () => {
    await renderOpen()
    openAgentTuning('Sentinel')
    expect(await screen.findByText('Model')).toBeTruthy()
    expect(screen.queryByText('Check automatically')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Lookout' }))
    for (const label of [
      'Check automatically',
      'Sound',
      'Watch explorations opened in the last',
      'Papers kept per exploration',
      'Related papers from',
    ])
      expect(screen.getByText(label)).toBeTruthy()
  })

  it.each([
    ['Lookout', undefined, 'Sentinel', 'Anthropic · claude-haiku-5-5'],
    ['Lookout', undefined, 'Briefer', 'Anthropic · claude-sonnet-4-6'],
    ['Library', 'Figures', 'Figure scout', 'Anthropic · claude-haiku-5-5'],
  ])(
    '%s shows its agent’s model, and pressing it opens the agent’s tab',
    async (section, sub, agent, model) => {
      await renderOpen()
      fireEvent.click(screen.getByText(section))
      if (sub) openSubPage(sub)
      expect(await screen.findByText(model)).toBeTruthy()
      // Shown, not a second editor.
      expect(screen.queryByLabelText('Vendor')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`Change ${agent}’s model`) }))
      expect(screen.getByRole('tab', { name: agent }).getAttribute('aria-selected')).toBe('true')
      expect(screen.getAllByLabelText('Vendor')).toHaveLength(1)
    },
  )

  it("Lookout's schedule is a choice, the default leaving no override", async () => {
    await renderOpen()
    fireEvent.click(screen.getByRole('button', { name: 'Lookout' }))
    const schedule = (await screen.findByDisplayValue('Weekly')) as HTMLSelectElement
    fireEvent.change(schedule, { target: { value: '1' } })
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    let body = fetchState.lastPutBody as { config: AppConfig }
    expect(body.config.lookout).toEqual({
      recent_days: 30,
      picks: 5,
      related_from: 5,
      every_days: 1,
    })
    // Back to Weekly, and a number emptied goes back to the backend's default.
    fireEvent.change(screen.getByDisplayValue('Daily'), { target: { value: '7' } })
    fireEvent.change(screen.getByDisplayValue('30'), { target: { value: '' } })
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    body = fetchState.lastPutBody as { config: AppConfig }
    expect(body.config.lookout).toEqual({ picks: 5, related_from: 5, every_days: 7 })
  })

  it("Lookout's sound is off by default, and on it previews the chime", async () => {
    const chimed = vi.mocked(chime)
    chimed.mockClear()
    await renderOpen()
    fireEvent.click(screen.getByRole('button', { name: 'Lookout' }))
    const sound = (await screen.findByLabelText('Chime for new papers')) as HTMLInputElement
    expect(sound.checked).toBe(false)
    fireEvent.click(sound)
    expect(chimed).toHaveBeenCalledTimes(1)
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    let body = fetchState.lastPutBody as { config: AppConfig }
    expect(body.config.lookout?.sound).toBe(true)
    // Off again, and nothing plays.
    fireEvent.click(screen.getByLabelText('Chime for new papers'))
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    body = fetchState.lastPutBody as { config: AppConfig }
    expect(body.config.lookout?.sound).toBe(false)
    expect(chimed).toHaveBeenCalledTimes(1)
  })

  it("the images slider's fewest can't stand above its most", async () => {
    await renderOpen()
    openAgentTuning('Tutor')
    const fewest = (await screen.findByLabelText('Fewest images per lesson')) as HTMLInputElement
    const most = screen.getByLabelText('Most images per lesson') as HTMLInputElement
    // Unset, the thumbs sit at the code defaults.
    expect([fewest.value, most.value]).toEqual(['2', '3'])
    expect(screen.getByText('2 – 3')).toBeTruthy()
    // The fewest stops at the most.
    fireEvent.change(fewest, { target: { value: '5' } })
    expect(fewest.value).toBe('3')
    // Dragging the most below the fewest pulls it down too.
    fireEvent.change(most, { target: { value: '1' } })
    expect([fewest.value, most.value]).toEqual(['1', '1'])
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    const body = fetchState.lastPutBody as { config: AppConfig }
    const tutor = () => body.config.llm.agents.find((agent) => agent.id === 'tutor')?.extras
    expect(tutor()).toMatchObject({ images: 1, min_images: 1 })
    // ↺ deletes both overrides.
    fireEvent.click(
      most.closest('.settings-slider')!.querySelector('.settings-slider-reset') as HTMLElement,
    )
    expect(screen.getByText('2 – 3')).toBeTruthy()
  })

  it('the lecturer beat range stays ordered, saves both bounds and resets them', async () => {
    await renderOpen()
    openAgentTuning('Lecturer')
    const minimum = screen.getByLabelText('Minimum lecture beats') as HTMLInputElement
    const maximum = screen.getByLabelText('Maximum lecture beats') as HTMLInputElement
    expect([minimum.value, maximum.value]).toEqual(['7', '12'])
    fireEvent.change(minimum, { target: { value: '15' } })
    expect(minimum.value).toBe('12')
    fireEvent.change(maximum, { target: { value: '5' } })
    expect([minimum.value, maximum.value]).toEqual(['5', '5'])
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    const saved = fetchState.lastPutBody as { config: AppConfig }
    expect(saved.config.llm.agents.find((agent) => agent.id === 'lecturer')?.extras).toMatchObject({
      min_beats: 5,
      max_beats: 5,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Back to the default' }))
    expect([minimum.value, maximum.value]).toEqual(['7', '12'])
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    const reset = fetchState.lastPutBody as { config: AppConfig }
    const extras = reset.config.llm.agents.find((agent) => agent.id === 'lecturer')?.extras
    expect(extras?.min_beats).toBeUndefined()
    expect(extras?.max_beats).toBeUndefined()
  })

  it('the lesson length number field saves an override, bounds it and clears to the default', async () => {
    await renderOpen()
    openAgentTuning('Tutor')
    const length = (await screen.findByPlaceholderText('350')) as HTMLInputElement
    expect(length.type).toBe('number')
    fireEvent.change(length, { target: { value: '600' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    const body = fetchState.lastPutBody as { config: AppConfig }
    expect(body.config.llm.agents.find((agent) => agent.id === 'tutor')?.extras?.lesson_words).toBe(
      600,
    )
    // What's typed shows while typing; the bounded value once the field is left.
    fireEvent.change(length, { target: { value: '2000' } })
    expect(length.value).toBe('2000')
    fireEvent.blur(length)
    expect(length.value).toBe('1500')
    fireEvent.change(length, { target: { value: '10' } })
    fireEvent.blur(length)
    expect(length.value).toBe('100')
    fireEvent.change(length, { target: { value: '' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    const clearedBody = fetchState.lastPutBody as { config: AppConfig }
    expect(
      clearedBody.config.llm.agents.find((agent) => agent.id === 'tutor')?.extras?.lesson_words,
    ).toBeUndefined()
  })

  it('the 📁 button picks a file natively, and switches to it only on Save', async () => {
    fetchState.pickAnswer = '/elsewhere/config.json'
    await renderOpen()
    expect(await screen.findByDisplayValue('/repo/config.json')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Browse/ }))
    expect(await screen.findByDisplayValue('/elsewhere/config.json')).toBeTruthy()
    expect(screen.getByText('Unsaved changes')).toBeTruthy()
    expect(fetchState.locationPuts).toEqual([])
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(fetchState.locationPuts).toEqual(['/elsewhere/config.json']))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
  })

  it('Discard puts a browsed path back', async () => {
    fetchState.pickAnswer = '/elsewhere/config.json'
    await renderOpen()
    fireEvent.click(screen.getByRole('button', { name: /Browse/ }))
    await screen.findByDisplayValue('/elsewhere/config.json')
    fireEvent.click(screen.getByText('Discard'))
    expect(await screen.findByDisplayValue('/repo/config.json')).toBeTruthy()
    expect(fetchState.locationPuts).toEqual([])
  })

  it('a typed path applies on Enter', async () => {
    await renderOpen()
    const pathInput = await screen.findByDisplayValue('/repo/config.json')
    fireEvent.change(pathInput, { target: { value: '/typed/config.json' } })
    fireEvent.keyDown(pathInput, { key: 'Enter' })
    expect(await screen.findByDisplayValue('/typed/config.json')).toBeTruthy()
  })

  it('a cancelled pick changes nothing', async () => {
    fetchState.pickAnswer = null
    await renderOpen()
    fireEvent.click(screen.getByRole('button', { name: /Browse/ }))
    expect(await screen.findByDisplayValue('/repo/config.json')).toBeTruthy()
  })

  /** Enter the Agents section and open its "Agent settings" sub-page.
   *
   *  The section opens on Model providers, so anything about an agent's model
   *  or knobs is one nav click away.
   */
  function openAgentTuning(agent = 'Summarizer') {
    fireEvent.click(screen.getByText('Agents'))
    openSubPage('Agent Settings')
    fireEvent.click(screen.getByRole('tab', { name: agent }))
  }

  /** Click a sub-page by name, from the nav rather than the landing page.
   *
   *  Both offer the same label while the landing page is showing, so the
   *  first match — the sidebar, which renders before the content pane — is
   *  the unambiguous one to drive.
   */
  function openSubPage(label: string) {
    const [navItem] = screen.getAllByText(label)
    fireEvent.click(navItem)
  }

  /** Enter the Agents section and open its "Model Providers" sub-page.
   *
   *  The section opens on its own landing page — a description and links —
   *  so vendor credentials are one further click away.
   */
  function openModelProviders() {
    fireEvent.click(screen.getByText('Agents'))
    openSubPage('Model Providers')
  }

  it("the model dropdown lists the agent's own vendor plus its current value", async () => {
    await renderOpen()
    openAgentTuning('Lecturer')
    // The model select is scoped to the vendor chosen beside it, so it offers
    // Anthropic's models only — picking Ollama is the vendor select's job.
    const [lecturerModel] = await screen.findAllByDisplayValue('claude-sonnet-4-6')
    // The config's current model is kept even though the fetched list lacks it
    // — a hand-set or since-retired id must never be silently dropped.
    expect([...lecturerModel.querySelectorAll('option')].map((option) => option.value)).toEqual([
      'claude-sonnet-4-6',
      'claude-opus-4-8',
    ])
  })

  it('every vendor is listed, including ones not set up yet', async () => {
    // The whole point: the free options are exactly the ones a newcomer has
    // not set up, so a list of working vendors would hide them.
    await renderOpen()
    openModelProviders()
    // Each vendor is its own foldable group; the free ones say so in their
    // key-field hints rather than in a heading badge.
    expect(await screen.findByRole('button', { name: /Ollama/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Google/ })).toBeTruthy()
    expect(screen.queryByText('free tier')).toBeNull()
  })

  it('a group heading folds its own rows away', async () => {
    await renderOpen()
    openModelProviders()
    // Open on arrival — folding is for tidying, not for dismantling a wall.
    expect(await screen.findByText('Server URL')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Ollama/ }))
    expect(screen.queryByText('Server URL')).toBeNull()
    // Folding one leaves the others alone.
    expect(screen.getAllByText('API key').length).toBeGreaterThan(0)
  })

  it('switching an agent to another vendor rewrites both halves', async () => {
    await renderOpen()
    openAgentTuning()
    // First Vendor select on the page is the summarizer's — the agent rows are
    // rendered in config order.
    const [summarizerVendor] = await screen.findAllByLabelText('Vendor')
    fireEvent.change(summarizerVendor, { target: { value: 'ollama' } })
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    const body = fetchState.lastPutBody as { config: AppConfig }
    // The model must move with the vendor — an anthropic model name under an
    // ollama prefix would be a config that cannot run.
    expect(body.config.llm.agents.find((agent) => agent.id === 'summarizer')?.model).toBe(
      'ollama:qwen3:8b',
    )
  })

  it('picking a model from the dropdown edits llm.agents', async () => {
    await renderOpen()
    openAgentTuning('Lecturer')
    const [lecturerModel] = await screen.findAllByDisplayValue('claude-sonnet-4-6')
    fireEvent.change(lecturerModel, { target: { value: 'claude-opus-4-8' } })
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    const body = fetchState.lastPutBody as { config: AppConfig }
    expect(body.config.llm.agents.find((agent) => agent.id === 'lecturer')?.model).toBe(
      'anthropic:claude-opus-4-8',
    )
  })

  it('number fields clamp to the floor their config field enforces', async () => {
    await renderOpen()
    // Graph cache lifetime is a NonNegativeInt: a typed -5 lands as 0, and
    // the input advertises the same floor to the browser.
    const cacheTtl = screen.getByDisplayValue('86400')
    expect(cacheTtl.getAttribute('min')).toBe('0')
    fireEvent.change(cacheTtl, { target: { value: '-5' } })
    fireEvent.blur(cacheTtl)
    expect(await screen.findByDisplayValue('0')).toBeTruthy()
  })

  it('a positive-only agent knob cannot be driven below 1', async () => {
    await renderOpen()
    openAgentTuning('Researcher')
    const stepBudget = await screen.findByDisplayValue('20') // researcher max_steps
    expect(stepBudget.getAttribute('min')).toBe('1')
    fireEvent.change(stepBudget, { target: { value: '-3' } })
    fireEvent.blur(stepBudget)
    expect(await screen.findByDisplayValue('1')).toBeTruthy()
  })

  it('a section with sub-pages opens on its own landing page', async () => {
    await renderOpen()
    fireEvent.click(screen.getByText('Agents'))
    // Neither sub-page's rows yet — the landing page says what the section is
    // before dropping the reader into one side of it.
    expect(screen.queryByDisplayValue('sk-test')).toBeNull()
    expect(screen.queryByLabelText('Vendor')).toBeNull()
    expect(await screen.findByText(/Nova's crew/)).toBeTruthy()
    // And both ways in are offered.
    expect(screen.getAllByText('Model Providers').length).toBe(2)
  })

  it('lists every configured agent, not just the ones with knobs', async () => {
    await renderOpen()
    openAgentTuning()
    for (const agent of [
      'Summarizer',
      'Lecturer',
      'Researcher',
      'Paper scout',
      'Web scout',
      'Figure scout',
      'Tutor',
      'Visualizer',
      'Briefer',
    ]) {
      expect(await screen.findByText(agent)).toBeTruthy()
    }
  })

  it('keeps the three scouts together', async () => {
    await renderOpen()
    openAgentTuning()
    const names = screen.getAllByRole('tab').map((tab) => tab.textContent)
    expect(names.filter((name) => name?.endsWith('scout'))).toEqual(
      names.slice(names.indexOf('Paper scout'), names.indexOf('Paper scout') + 3),
    )
  })

  it('switches agent tabs with the keyboard and keeps edits while search reaches every agent', async () => {
    await renderOpen()
    openAgentTuning('Researcher')
    expect(screen.getAllByLabelText('Vendor')).toHaveLength(1)
    fireEvent.change(screen.getByDisplayValue('20'), { target: { value: '8' } })
    const researcherTab = screen.getByRole('tab', { name: 'Researcher' })
    fireEvent.keyDown(researcherTab, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Paper scout' }).getAttribute('aria-selected')).toBe(
      'true',
    )
    expect(screen.getByRole('tabpanel', { name: 'Paper scout' })).toBeTruthy()
    expect(screen.queryByDisplayValue('8')).toBeNull()
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Paper scout' }), { key: 'Home' })
    expect(screen.getByRole('tab', { name: 'Summarizer' }).getAttribute('aria-selected')).toBe(
      'true',
    )
    fireEvent.click(researcherTab)
    expect(screen.getByDisplayValue('8')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('Search settings'), { target: { value: 'Model' } })
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.getAllByLabelText('Vendor')).toHaveLength(11)
  })

  it('the Anthropic key edits llm.providers', async () => {
    await renderOpen()
    openModelProviders()
    const keyInput = await screen.findByDisplayValue('sk-test')
    // Masked on screen like a password, and kept out of the browser's autofill.
    expect(keyInput.getAttribute('type')).toBe('password')
    expect(keyInput.getAttribute('autocomplete')).toBe('new-password')
    // The eye reveals it in plain text, and hides it again.
    fireEvent.click(screen.getAllByRole('button', { name: 'Show the key' })[0])
    expect(keyInput.getAttribute('type')).toBe('text')
    fireEvent.click(screen.getByRole('button', { name: 'Hide the key' }))
    expect(keyInput.getAttribute('type')).toBe('password')
    fireEvent.change(keyInput, { target: { value: 'sk-new' } })
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    const body = fetchState.lastPutBody as { config: AppConfig }
    expect(body.config.llm.providers.anthropic?.api_key).toBe('sk-new')
  })

  it('the dead frontier-window knob is gone from the lecturer', async () => {
    // LecturerExtras dropped `frontier_window_months` in v7.17.0 and forbids
    // unknown keys, so the row it left behind could only produce a rejected save.
    await renderOpen()
    openAgentTuning()
    await screen.findAllByLabelText('Vendor')
    expect(screen.queryByText(/Frontier window/)).toBeNull()
  })

  it('says which model a key can’t use, and stays put when none can be listed', async () => {
    await renderOpen()
    openModelProviders()
    const ollama = async () => (await screen.findAllByText('Apply Default Models'))[3]
    fetchState.crew = {}
    fireEvent.click(await ollama())
    expect((await screen.findByRole('alert')).textContent).toMatch(/couldn’t be listed/)
    fetchState.crew = OLLAMA_CREW
    fetchState.refused = 'big-one'
    fireEvent.click(await ollama())
    expect(await screen.findByText(/can’t use big-one, so qwen3:8b was chosen/)).toBeTruthy()
    fireEvent.click(screen.getByText('Discard'))
    expect(screen.queryByText(/can’t use big-one/)).toBeNull()
  })

  it('shows what a model costs, in the list and in a table under it', async () => {
    fetchState.config.llm.agents[0].model = 'anthropic:claude-opus-4-8'
    await renderOpen()
    openAgentTuning()
    expect(await screen.findByText('claude-opus-4-8 · $2 / $10')).toBeTruthy()
    // Closed, the box says the name alone.
    expect(document.querySelector('.agent-model-name')?.textContent).toBe('claude-opus-4-8')
    const rows = [...document.querySelectorAll('.model-price tbody tr')].map((row) =>
      [...row.children].map((cell) => cell.textContent),
    )
    expect(rows).toEqual([
      ['Requests up to 272K (per 1M tokens)', '$2', '$10'],
      ['Requests over 272K (per 1M tokens)', '$4', '$15'],
    ])
    expect(screen.getByTitle('About 200,000 words read at once')).toBeTruthy()
  })

  it("a vendor's button puts the crew on its picks and shows the result", async () => {
    await renderOpen()
    openModelProviders()
    // A button under every vendor; only the two the backend listed are live.
    const buttons = await screen.findAllByText('Apply Default Models')
    expect(buttons.length).toBe(4)
    expect(buttons.filter((button) => !(button as HTMLButtonElement).disabled).length).toBe(2)
    // Clearing a key in the draft greys its button out at once — the listing
    // was fetched on open and would otherwise vouch for a vendor that is gone.
    const keyField = screen.getByDisplayValue('sk-test')
    fireEvent.change(keyField, { target: { value: '' } })
    expect((screen.getAllByText('Apply Default Models')[0] as HTMLButtonElement).disabled).toBe(
      true,
    )
    fireEvent.change(keyField, { target: { value: 'sk-test' } })
    // The picks are spelled out in the tooltip before pressing.
    expect(buttons[3].getAttribute('title')).toMatch(
      /qwen3:8b: researcher, visualizer, tutor.*\nllama3.2:1b: summarizer, paper scout/,
    )
    fireEvent.click(buttons[3]) // Ollama's — the groups follow VENDOR_LABELS order
    // The modal moves to Agent Settings — the per-agent Vendor selects only
    // render there — the selected agent immediately shows the new vendor.
    const vendors = (await screen.findAllByLabelText('Vendor')) as HTMLSelectElement[]
    expect(vendors.length).toBe(1)
    expect(new Set(vendors.map((select) => select.value))).toEqual(new Set(['ollama']))
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    const body = fetchState.lastPutBody as { config: AppConfig }
    const model = (id: string) => body.config.llm.agents.find((agent) => agent.id === id)?.model
    expect(model('lecturer')).toBe('ollama:qwen3:8b')
    expect(model('researcher')).toBe('ollama:qwen3:8b')
    expect(model('tutor')).toBe('ollama:qwen3:8b')
    expect(model('summarizer')).toBe('ollama:llama3.2:1b')
    expect(model('paper_scout')).toBe('ollama:llama3.2:1b')
    expect(model('web_scout')).toBe('ollama:llama3.2:1b')
    // The knobs are untouched — this changes who runs, not how.
    expect(body.config.llm.agents.find((agent) => agent.id === 'researcher')?.extras).toEqual({
      max_steps: 20,
    })
  })

  it('Library opens on its four ways in; the master switch is on General', async () => {
    await renderOpen()
    fireEvent.click(screen.getByText('Library'))
    expect(await screen.findByText(/Your library/)).toBeTruthy()
    expect(screen.getAllByText('Retrieval').length).toBe(2) // nav + landing link
    expect(screen.queryByText('Passages per search')).toBeNull()
    expect(screen.queryByLabelText('Semantic search over your library')).toBeNull()
    // General (the sub-page, not the top-level section) holds the switch —
    // second match, since the section's own nav item renders first.
    fireEvent.click(screen.getAllByText('General')[1])
    expect(await screen.findByLabelText('Semantic search over your library')).toBeTruthy()
    openSubPage('Retrieval')
    expect(await screen.findByText('Passages per search')).toBeTruthy()
    expect(screen.queryByLabelText('Semantic search over your library')).toBeNull()
  })

  it('the master switch and a retrieval count edit config.sources', async () => {
    await renderOpen()
    fireEvent.click(screen.getByText('Library'))
    fireEvent.click(screen.getAllByText('General')[1])
    fireEvent.click(await screen.findByLabelText('Semantic search over your library'))
    openSubPage('Retrieval')
    fireEvent.change(await screen.findByDisplayValue('6'), { target: { value: '9' } })
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    const body = fetchState.lastPutBody as { config: AppConfig }
    expect(body.config.sources.semantic_enabled).toBe(false)
    expect(body.config.sources.retrieval.search_k).toBe(9)
    // Everything else in the block rode along untouched.
    expect(body.config.sources.chunking).toEqual({
      strategy: 'fixed',
      unit: 'characters',
      size: 900,
      overlap: 150,
    })
  })

  it('Library → Figures edits the finder and the scan (v9.64.0)', async () => {
    await renderOpen()
    fireEvent.click(screen.getByText('Library'))
    openSubPage('Figures')
    const finder = (await screen.findByDisplayValue('Vision model')) as HTMLSelectElement
    fireEvent.change(finder, { target: { value: 'layout' } })
    fireEvent.change(screen.getByDisplayValue('Page by page, when needed'), {
      target: { value: 'upload' },
    })
    fireEvent.change(screen.getByDisplayValue('2'), { target: { value: '4' } })
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    const body = fetchState.lastPutBody as { config: AppConfig }
    expect(body.config.sources.figures).toEqual({
      finder: 'layout',
      scan: 'upload',
      neighbor_pages: 4,
    })
  })

  it('the figure pages-around count stops at 5', async () => {
    await renderOpen()
    fireEvent.click(screen.getByText('Library'))
    openSubPage('Figures')
    const pages = (await screen.findByDisplayValue('2')) as HTMLInputElement
    fireEvent.change(pages, { target: { value: '9' } })
    fireEvent.click(await screen.findByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    const body = fetchState.lastPutBody as { config: AppConfig }
    expect(body.config.sources.figures.neighbor_pages).toBe(5)
  })

  it('a library count refuses to be cleared — the file always carries a value', async () => {
    await renderOpen()
    fireEvent.click(screen.getByText('Library'))
    openSubPage('Chunking')
    const overlap = await screen.findByDisplayValue('150')
    fireEvent.change(overlap, { target: { value: '' } })
    // Empty while retyping — a field you can't empty can't be retyped
    // (Patrick, 2026-12-09) — but the draft keeps its value, and leaving the
    // field empty puts it back.
    expect((overlap as HTMLInputElement).value).toBe('')
    expect(screen.queryByText('Unsaved changes')).toBeNull()
    fireEvent.blur(overlap)
    expect(screen.getByDisplayValue('150')).toBeTruthy()
  })

  it('a chunking size is above 0, and in tokens no more than the model reads', async () => {
    await renderOpen()
    fireEvent.click(screen.getByText('Library'))
    openSubPage('Chunking')
    const size = (await screen.findByDisplayValue('900')) as HTMLInputElement
    fireEvent.change(size, { target: { value: '0' } })
    fireEvent.blur(size)
    expect(size.value).toBe('1') // a passage of nothing isn't a passage
    fireEvent.change(size, { target: { value: '900' } })
    fireEvent.blur(size)
    // Switching to tokens lowers 900 to the model's 254, not an impossible 900 tokens.
    fireEvent.change(screen.getByDisplayValue('Characters'), { target: { value: 'tokens' } })
    await waitFor(() => expect(size.value).toBe('254'))
    expect(size.max).toBe('254')
    fireEvent.change(size, { target: { value: '1000' } })
    fireEvent.blur(size)
    expect(size.value).toBe('254')
  })

  it('a number field can be emptied and retyped digit by digit', async () => {
    await renderOpen()
    fireEvent.click(screen.getByText('Library'))
    openSubPage('Chunking')
    const size = (await screen.findByDisplayValue('900')) as HTMLInputElement
    for (const raw of ['90', '9', '', '4', '45', '450']) {
      fireEvent.change(size, { target: { value: raw } })
      expect(size.value).toBe(raw) // every keystroke shows as typed, the empty field too
    }
    fireEvent.blur(size)
    expect(size.value).toBe('450')
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    expect((fetchState.lastPutBody as { config: AppConfig }).config.sources.chunking.size).toBe(450)
  })

  it('Graphs splits into Citation Graph and Knowledge Graph, each with its own settings', async () => {
    await renderOpen()
    fireEvent.click(screen.getByText('Graphs'))
    // The landing page: both pages offered, both open (the Knowledge Graph
    // was greyed out, with no settings, until v9.50.0).
    for (const knowledge of screen.getAllByText('Knowledge Graph'))
      expect(knowledge.closest('button')?.disabled).toBe(false)
    expect(screen.queryByLabelText('Size graphs automatically')).toBeNull()
    openSubPage('Citation Graph')
    expect(screen.getByLabelText('Size graphs automatically')).toBeTruthy()
    expect(screen.getByText('Papers per year')).toBeTruthy()
    openSubPage('Knowledge Graph')
    const autoTutor = screen.getByLabelText('Write lessons as items arrive') as HTMLInputElement
    // Off by default: every lesson is a model call.
    expect(autoTutor.checked).toBe(false)
    // Its count is open with the switch off: rewriting several lessons goes
    // by it too (2026-12-30).
    const atOnce = screen.getByLabelText('Lessons at once') as HTMLInputElement
    expect(atOnce.disabled).toBe(false)
    expect(atOnce.value).toBe('2')
    fireEvent.change(atOnce, { target: { value: '30' } })
    expect(atOnce.value).toBe('12')
    expect(autoTutor.checked).toBe(false)
    fireEvent.click(autoTutor)
    // Nothing kept until Save (2026-12-28): Discard puts both back.
    expect(keptAutoTutor()).toBe(false)
    fireEvent.click(screen.getByText('Discard'))
    expect(autoTutor.checked).toBe(false)
    expect(atOnce.value).toBe('2')
  })

  it('links each optional key to where it’s made, YouTube’s with the lessons (v10.40.0)', async () => {
    await renderOpen()
    fireEvent.click(screen.getByText('Data Providers'))
    const links = () =>
      [...document.querySelectorAll('.settings-hint a')].map((link) => link.textContent)
    expect(links()).toEqual([
      'semanticscholar.org/product/api',
      'openalex.org/signup',
      'openalex.org/settings/api-key',
    ])
    fireEvent.click(screen.getByText('Graphs'))
    openSubPage('Knowledge Graph')
    expect(screen.getByText('YouTube API key')).toBeTruthy()
    expect(links()).toEqual(['console.cloud.google.com/apis/library/youtube.googleapis.com'])
  })

  it('a browser setting raises the Save bar and is kept only on Save (2026-12-28)', async () => {
    await renderOpen()
    fireEvent.click(screen.getByText('Graphs'))
    openSubPage('Knowledge Graph')
    expect(screen.queryByText('Unsaved changes')).toBeNull()
    fireEvent.click(screen.getByLabelText('Write lessons as items arrive'))
    expect(screen.getByText('Unsaved changes')).toBeTruthy()
    // Switched back by hand: nothing left to save.
    fireEvent.click(screen.getByLabelText('Write lessons as items arrive'))
    expect(screen.queryByText('Unsaved changes')).toBeNull()
    fireEvent.click(screen.getByLabelText('Write lessons as items arrive'))
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull())
    expect(keptAutoTutor()).toBe(true)
    // The config file is left alone when only the browser's changed.
    expect(fetchState.lastPutBody).toBeNull()
    setAutoTutor(false)
  })

  it('the Citation Graph sizing waits for Save too', async () => {
    await renderOpen()
    fireEvent.click(screen.getByText('Graphs'))
    openSubPage('Citation Graph')
    fireEvent.click(screen.getByLabelText('Size graphs automatically'))
    expect(screen.getByText('Unsaved changes')).toBeTruthy()
    expect(getBuildShape().adaptive).toBe(true)
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(getBuildShape().adaptive).toBe(false))
    setBuildShape(DEFAULT_SHAPE)
  })

  it('the ? runs the settings tour, which walks the nav for its stops', async () => {
    await renderOpen()
    expect(screen.queryByRole('dialog', { name: 'Guided tour' })).toBeNull()
    fireEvent.click(screen.getByLabelText('Tour the settings'))
    const tour = await screen.findByRole('dialog', { name: 'Guided tour' })
    expect(tour.textContent).toContain('Find any setting')
    // Two Nexts in: the config-file stop, which stages General (already
    // there); a third stages Graphs ▸ Citation Graph and the pane follows the tour.
    fireEvent.click(screen.getByText('Next'))
    fireEvent.click(screen.getByText('Next'))
    fireEvent.click(screen.getByText('Next'))
    await waitFor(() => expect(tour.textContent).toContain('Graph size'))
    expect(screen.getByLabelText('Size graphs automatically')).toBeTruthy()
  })

  it('the settings tour auto-runs once on first open, then stays behind the ?', async () => {
    localStorage.removeItem('curious_astronaut.tour.settings')
    await renderOpen()
    expect(await screen.findByRole('dialog', { name: 'Guided tour' })).toBeTruthy()
    fireEvent.click(screen.getByText('Skip tips'))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Guided tour' })).toBeNull())
    expect(localStorage.getItem('curious_astronaut.tour.settings')).toBe('1')
  })
})

it('heads the Library section with the re-embed notice when the model changed (v10.0.0)', async () => {
  libraryStore = configureStore({ reducer: { library } })
  libraryStore.dispatch(
    loadLibrary.fulfilled(
      {
        available: true,
        sources: [],
        default_chunking: null,
        embedding: {
          model: 'old-model',
          dim: 384,
          current: 'new-model',
          stale: true,
          passages: 12,
        },
      },
      'req',
    ),
  )
  await renderOpen()
  fireEvent.click(screen.getAllByText('Library')[0])
  expect(await screen.findByRole('button', { name: /Re-embed 12 passages/ })).toBeTruthy()
  libraryStore = configureStore({ reducer: { library } })
})
