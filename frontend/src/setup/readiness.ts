/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Whether Nova can run: one module store over `/api/settings/readiness`,
 * read by everything that offers a model-backed feature so it can step
 * aside on a keyless install (v9.45.0). Since v9.48.0 it also says which
 * optional extras are installed, so the Library can step aside on an
 * install without `sources` (`useExtraReady`). Fetched once on load and again after
 * every settings save (`refreshReadiness`), never polled.
 *
 * **Unknown reads as ready.** Until the probe answers — or if it can't — every
 * check says yes, so a configured app never flashes its Nova features grey on
 * load, and a broken probe costs nothing worse than today's behavior.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useSyncExternalStore } from 'react'
import { getReadiness, type Readiness } from '../api/settings'

/** The agent behind each model-backed feature, by `config.llm.agents` id. */
export const FEATURE_AGENTS = {
  /** Nova herself: the chat, lectures, the Reader's Explain and lecture. */
  nova: ['researcher', 'lecturer'],
  /** The Knowledge Graph's breakdowns and lessons. */
  knowledge: ['tutor'],
  /** The Knowledge Graph's levels, foundational to advanced (2026-12-30). */
  ranking: ['ranker'],
  /** Criticisms: the researcher groups and places, the summarizer judges. */
  reviews: ['researcher', 'summarizer'],
  /** The detail panel's generated TL;DR. */
  tldr: ['summarizer'],
  /** Frontier's and Criticisms' briefings. */
  briefing: ['briefer'],
  /** Frontier's open questions: the researcher's model groups them. */
  open: ['researcher'],
  /** Frontier's news: the web scout's model searches (on a vendor that can). */
  news: ['web_scout'],
} as const

/** A model-backed feature, as {@link FEATURE_AGENTS} names it. */
export type Feature = keyof typeof FEATURE_AGENTS

let current: Readiness | null = null
const listeners = new Set<() => void>()

/**
 * Ask the server again and tell every subscriber. Called on load and after
 * a save (Settings, the first-run setup), so a key added takes effect at once.
 *
 * @returns Resolves once the store holds the fresh answer.
 */
export async function refreshReadiness(): Promise<void> {
  current = await getReadiness()
  for (const listener of listeners) listener()
}

/**
 * Subscribe to readiness changes (the `useSyncExternalStore` contract).
 *
 * @param listener Called after each refresh.
 * @returns The unsubscribe function.
 */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Whether a feature can run on this readiness.
 *
 * @param readiness The probe's answer, or null for unknown.
 * @param feature The feature.
 * @returns True when every agent it needs is ready, or when unknown.
 */
export function featureReady(readiness: Readiness | null, feature: Feature): boolean {
  if (!readiness) return true
  return FEATURE_AGENTS[feature].every((agent) => readiness.agents[agent] !== false)
}

/**
 * The latest readiness, re-rendering on change.
 *
 * @returns The probe's answer, or null while unknown.
 */
export function useReadiness(): Readiness | null {
  return useSyncExternalStore(subscribe, () => current)
}

/**
 * Whether a feature can run, re-rendering when that changes.
 *
 * @param feature The feature.
 * @returns True when it can (or while unknown).
 */
export function useFeatureReady(feature: Feature): boolean {
  return featureReady(useReadiness(), feature)
}

/** An optional extra, as `pyproject.toml` names it. */
export type Extra = 'sources' | 'pdf' | 'corpus' | 'lab'

/**
 * Whether an optional extra is installed.
 *
 * @param readiness The probe's answer, or null for unknown.
 * @param extra The extra.
 * @returns False only when the probe says it's missing: unknown reads as
 *   installed, as unknown reads as ready for a model.
 */
export function extraReady(readiness: Readiness | null, extra: Extra): boolean {
  return readiness?.extras?.[extra] !== false
}

/**
 * Whether an optional extra is installed, re-rendering when that changes.
 *
 * @param extra The extra.
 * @returns True when it is (or while unknown).
 */
export function useExtraReady(extra: Extra): boolean {
  return extraReady(useReadiness(), extra)
}

/**
 * The tooltip on anything greyed out for want of an extra: what to run.
 *
 * @param extra The extra.
 * @param what What it gives, in the reader's words.
 * @returns The tooltip.
 */
export function needsExtra(extra: Extra, what: string): string {
  return `${what} needs the “${extra}” add-on, which this install doesn’t have. Add it with pip install 'curious-astronaut[${extra}]' (or uv sync --extra ${extra} in a checkout), then restart the app.`
}

/** The tooltip on anything greyed out for want of a model. */
export const NEEDS_AI =
  'Needs an AI model — add an API key (or a local Ollama server) in Settings → Agents → Model Providers.'

/** The first-run setup's localStorage flag: set once it has been seen
 *  (finished or skipped). Here rather than beside `SetupModal`, which
 *  exports only its component. */
export const SETUP_KEY = 'curious_astronaut.setup'
