/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The settings modal's backend: read the active config file, write it back
 * validated, and repoint the app at a different file. The modal is a
 * config-file editor — the file stays the single source of truth, and the
 * server applies accepted writes to the running app without a restart.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { request } from './fetch'
import type { ChunkSpec } from './sources'

/**
 * The config file's parsed contents. Only the sections the modal edits are
 * typed; everything else rides along untouched (the whole object round-trips
 * back to the server on save, so unknown sections must be preserved).
 */
/** Settings → Library → Figures (v9.64.0): which finder, and when it scans. */
export interface FigureSettings {
  /** 'vision': a model looks at each page; 'layout': the free caption-anchored miner. */
  finder: 'vision' | 'layout'
  /** 'lazy': scan a page when a figure on it is first asked for; 'upload': every page, after upload. */
  scan: 'lazy' | 'upload'
  /** Pages scanned on each side of a requested one (0–5). */
  neighbor_pages: number
}

export interface AppConfig {
  storage: {
    data_dir: string
    s2_corpus: string | null
    [key: string]: unknown
  }
  providers: {
    default_provider: 's2' | 'openalex'
    s2: {
      api_key: string
      graph_url: string
      recs_url: string
      timeout: number
      min_interval: number
    }
    openalex: {
      api_key: string
      mailto: string
      base_url: string
      timeout: number
      min_interval: number
    }
    /** Lesson videos (v10.40.0); a config older than that has no block. */
    youtube?: { api_key: string }
  }
  graph: { cache_ttl: number; [key: string]: unknown }
  ui: { default_theme: 'dark' | 'light'; [key: string]: unknown }
  /** Skylab: the Jupyter server its files and kernels live on (v10.18.0;
   *  only there since v10.25.0). An empty url leaves Skylab off. */
  skylab?: {
    kernel_server?: { url: string; token: string }
    [key: string]: unknown
  }
  /** Lookout, the inbox of new papers (its own section since v10.29.0). A
   *  key left out takes the backend's default. */
  lookout?: {
    every_days?: number
    sound?: boolean
    recent_days?: number
    picks?: number
    related_from?: number
  }
  /** Memory (renamed from "What You Know" 2026-12-31), Nova's side of it
   *  (its own section since v10.44.0). A key left out takes the backend's
   *  default. */
  known?: {
    enabled?: boolean
  }
  sources: {
    semantic_enabled: boolean
    embedding: { model: string; query_prefix: string; device: string }
    chunking: ChunkSpec
    retrieval: { search_k: number; hybrid: boolean; rrf_k: number; chat_k: number }
    /** How figures are found in uploaded PDFs (v9.64.0). */
    figures: FigureSettings
  }
  llm: {
    providers: {
      anthropic?: { api_key: string; [key: string]: unknown }
      openai?: { api_key: string; base_url: string; [key: string]: unknown }
      google?: { api_key: string; [key: string]: unknown }
      ollama?: { base_url: string; [key: string]: unknown }
      [key: string]: unknown
    }
    agents: { id: string; model: string; extras?: Record<string, number>; [key: string]: unknown }[]
    [key: string]: unknown
  }
  [section: string]: unknown
}

/** What the settings endpoints return: the active file and its contents. */
export interface SettingsPayload {
  /** Absolute path of the config file the app is running on. */
  path: string
  config: AppConfig
}

/** One rejected setting: where it is in the config, and what's wrong with it. */
export interface SettingsFieldError {
  /** Dotted config path, e.g. "llm.agents.3.extras.min_beats". */
  path: string
  message: string
}

/**
 * A failed settings write. `message` is a one-line summary; `fields` carries
 * the per-setting detail the modal renders as a list.
 */
export class SettingsError extends Error {
  fields: SettingsFieldError[]

  constructor(message: string, fields: SettingsFieldError[] = []) {
    super(message)
    this.fields = fields
  }
}

/**
 * Parse a settings response, raising {@link SettingsError} on a 400.
 *
 * @param res The fetch response from any settings endpoint.
 * @returns The settings payload.
 */
async function parse(res: Response): Promise<SettingsPayload> {
  const body = (await res.json()) as SettingsPayload & {
    error?: string
    fields?: SettingsFieldError[]
  }
  if (!res.ok) {
    throw new SettingsError(
      body.error ?? `settings request failed (${res.status})`,
      body.fields ?? [],
    )
  }
  return body
}

/**
 * Fetch the active config file's path and contents.
 *
 * @returns The settings payload.
 */
export async function getSettings(): Promise<SettingsPayload> {
  return parse(await request('/api/settings'))
}

/**
 * Write a complete config back to the active file and apply it live.
 *
 * @param config The full config object (the edited copy of what GET returned).
 * @returns The fresh settings payload.
 */
export async function putSettings(config: AppConfig): Promise<SettingsPayload> {
  const res = await request('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ config }),
  })
  return parse(res)
}

/**
 * Repoint the app at a different config file — or back to the default.
 *
 * @param path The new config file's absolute path; an empty string returns to
 *   the repo's default config.json.
 * @returns The fresh settings payload (already loaded from the new file).
 */
export async function putSettingsLocation(path: string): Promise<SettingsPayload> {
  const res = await request('/api/settings/location', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path }),
  })
  return parse(res)
}

/**
 * Open the OS file chooser on the server's machine (same machine as the
 * browser in this app's model) and report the picked path — a browser's own
 * file input never reveals absolute paths, and the config sidecar needs one.
 *
 * @returns The chosen file's absolute path, or null when cancelled.
 */
export async function pickSettingsFile(): Promise<string | null> {
  const res = await request('/api/settings/pick', { method: 'POST' })
  const body = (await res.json()) as { path: string | null }
  return body.path
}

/** Model ids per configured vendor, plus which vendors exist and which work. */
export interface AgentModels {
  /** Vendor name -> its model ids. A vendor present with an empty list is
   *  configured but could not be listed (offline, bad key) — still selectable. */
  models: Record<string, string[]>
  /** Configured vendors, in config declaration order. Empty = no LLM set up. */
  vendors: string[]
  /** Every vendor the backend can build, configured or not — what the modal
   *  offers, so the free ones are discoverable before they are set up. */
  known: string[]
  /** Per listed vendor, what Apply Default Models would give each agent, by
   *  agent id (`agents/default_models.py`). Absent for a vendor with nothing
   *  listed. */
  defaults: Record<string, Record<string, string>>
  /** Per vendor, its models' list prices, where known. */
  prices: Record<string, Record<string, ModelPrice>>
}

/** A model's list price, in dollars per million tokens. */
export interface ModelPrice {
  input: number
  output: number
  /** The rates for a request of more than `over` tokens, when they differ. */
  long: { over: number; input: number; output: number } | null
}

/** Every agent's model on one vendor (`POST /api/settings/default-models`). */
export interface DefaultModels {
  /** By agent id; empty when the vendor's models couldn't be listed. */
  agents: Record<string, string>
  /** A model this key lists but can't call, already picked around. */
  refused: string | null
}

/**
 * Choose every agent's model on one vendor, by its saved key. Nothing is
 * saved: the caller puts them in its config. On Google this tries the top
 * model first, so it can take a few seconds.
 *
 * @param vendor The vendor id.
 * @returns The picks, and what was picked around.
 * @throws When the request fails.
 */
export async function pickDefaultModels(vendor: string): Promise<DefaultModels> {
  const res = await request('/api/settings/default-models', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vendor }),
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(body.error ?? `Couldn’t choose the models (${res.status})`)
  }
  return (await res.json()) as DefaultModels
}

/**
 * The model ids available per configured LLM vendor.
 *
 * Every failure degrades to "nothing known" rather than throwing: the model
 * field is a text input with suggestions, so an unreachable vendor costs the
 * user autocomplete, never the ability to configure one by hand.
 *
 * @returns The per-vendor listing, empty when no vendor is configured.
 */
export async function getAgentModels(): Promise<AgentModels> {
  try {
    const res = await request('/api/settings/models')
    const body = (await res.json()) as Partial<AgentModels>
    return {
      models: body.models ?? {},
      vendors: body.vendors ?? [],
      known: body.known ?? [],
      defaults: body.defaults ?? {},
      prices: body.prices ?? {},
    }
  } catch {
    return { models: {}, vendors: [], known: [], defaults: {}, prices: {} }
  }
}

/** One curated embedding model (`services/sources/catalog.py`). */
export interface SuggestedEmbeddingModel {
  id: string
  /** The weights' download, rounded. */
  size_mb: number
  /** What it's good for, in a few words. */
  note: string
  /** The prefix its queries want — empty for a symmetric model. */
  query_prefix: string
  /** It's in the local Hugging Face cache already: picking it downloads nothing. */
  downloaded: boolean
}

/** The embedding models to offer: the curated few, and a Hugging Face search. */
export interface EmbeddingModels {
  suggested: SuggestedEmbeddingModel[]
  /** Sentence-transformers embedders matching the query, most downloaded
   *  first — empty offline. */
  results: {
    id: string
    downloads: number
    /** Its download size, when the hub knows it. */
    size_mb: number | null
    downloaded: boolean
  }[]
}

/**
 * The embedding models to offer in Settings. Never throws: a failure is an
 * empty listing, and the picker still takes a typed model id.
 *
 * @param query Text to search Hugging Face's model ids for; empty lists the
 *              most downloaded.
 * @returns The curated list and the search's results.
 */
export async function getEmbeddingModels(query: string): Promise<EmbeddingModels> {
  try {
    const res = await request(`/api/settings/embedding-models?q=${encodeURIComponent(query)}`)
    if (!res.ok) return { suggested: [], results: [] }
    const body = (await res.json()) as Partial<EmbeddingModels>
    return { suggested: body.suggested ?? [], results: body.results ?? [] }
  } catch {
    return { suggested: [], results: [] }
  }
}

/**
 * Empty the derived-data cache: graph snapshots, search results, paper
 * hydration.
 *
 * Safe by construction — everything in it can be refetched, and saved
 * sessions live in a different store — so this never asks the backend for
 * confirmation. The confirming happens in the UI, because the *cost* is real
 * (a slow next few minutes against a rate-limited provider) even though the
 * risk isn't.
 *
 * @returns How many entries were removed.
 * @throws When the request fails — the modal shows it rather than claiming a
 *         success it can't vouch for.
 */
export async function dropCache(): Promise<number> {
  const res = await request('/api/settings/drop_cache', { method: 'POST' })
  if (!res.ok) throw new Error(`Couldn't drop the cache (${res.status})`)
  const body = (await res.json()) as { removed: number }
  return body.removed ?? 0
}

/** What can run right now, read off the config alone (`/api/settings/readiness`). */
export interface Readiness {
  /** Per agent id: whether its vendor is filled in. A filled-in key that is
   *  wrong still reads true — only a call can tell. */
  agents: Record<string, boolean>
  /** Per data provider: whether it has a key. Keyless still works, only
   *  rate-limited, so false here is advice, never a gate. */
  data: {
    s2: boolean
    openalex: boolean
    /** Without a key, lessons show no videos (v10.40.0). */
    youtube?: boolean
  }
  /** Per optional extra (`sources`, `pdf`, `corpus`, `lab`): whether it is
   *  installed (v9.48.0). Absent from a server older than that. */
  extras?: Record<string, boolean>
}

/**
 * What can run right now, with no network calls behind it — cheap enough to
 * ask on every load and after every save.
 *
 * @returns The readiness, or null when the server couldn't say (callers treat
 *   unknown as ready, so an unreachable probe never greys out a working app).
 */
export async function getReadiness(): Promise<Readiness | null> {
  try {
    const res = await request('/api/settings/readiness')
    if (!res.ok) return null
    return (await res.json()) as Readiness
  } catch {
    return null
  }
}
