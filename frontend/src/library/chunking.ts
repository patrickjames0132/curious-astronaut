/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The words for chunking strategies and units, shared by the two places that
 * choose them: Settings › Library › Chunking (the default for new uploads) and
 * the Library's per-source re-chunk form. One list, so the two can't drift —
 * and one set of size rules: a size is a whole number above 0, and measured
 * in tokens it can't pass what the embedding model reads.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
import type { ChunkSpec, ChunkingStrategy, ChunkingUnit } from '../api'

/** Each strategy's name and what it does, in the order the selects list them. */
export const STRATEGIES: { value: ChunkingStrategy; label: string; hint: string }[] = [
  {
    value: 'fixed',
    label: 'Fixed size',
    hint: 'Packs words up to the size, wherever sentences and paragraphs fall.',
  },
  {
    value: 'sentence',
    label: 'Sentences',
    hint: 'Never cuts a sentence in two, unless one alone is bigger than a passage.',
  },
  {
    value: 'paragraph',
    label: 'Paragraphs',
    hint: 'Keeps paragraphs whole where they fit; a long one is split on its sentences.',
  },
  {
    value: 'section',
    label: 'Sections',
    hint: "Also never lets a passage cross a heading from the PDF's outline, and may span pages (citing the one it starts on). A PDF without an outline, or a web page, gets Paragraphs.",
  },
]

/** Each unit's name, as the selects and a source's summary line read it. */
export const UNITS: { value: ChunkingUnit; label: string }[] = [
  { value: 'characters', label: 'Characters' },
  { value: 'tokens', label: 'Tokens' },
]

/**
 * One line describing a spec, for a source row: "Sections · 200 tokens".
 *
 * @param spec The spec a source was cut with.
 * @returns The summary.
 */
export function describeSpec(spec: ChunkSpec): string {
  const strategy = STRATEGIES.find((option) => option.value === spec.strategy)?.label
  const unit = spec.unit === 'tokens' ? 'tokens' : 'characters'
  return `${strategy ?? spec.strategy} · ${spec.size} ${unit}`
}

/**
 * The largest size a unit allows: in tokens, the embedding model's budget per
 * passage (anything past it is never embedded); in characters, no cap.
 *
 * @param unit      What the size counts.
 * @param maxTokens The model's token budget, or null while unknown.
 * @returns The cap, or undefined when there is none.
 */
export function sizeLimit(unit: ChunkingUnit, maxTokens: number | null): number | undefined {
  return unit === 'tokens' && maxTokens ? maxTokens : undefined
}

/**
 * A typed-in size made into one the server accepts: a whole number, at least
 * 1 (a passage of nothing isn't a passage), and within {@link sizeLimit}.
 *
 * @param value     The number typed.
 * @param unit      What the size counts.
 * @param maxTokens The model's token budget, or null while unknown.
 * @returns The size to keep.
 */
export function fitSize(value: number, unit: ChunkingUnit, maxTokens: number | null): number {
  const whole = Number.isFinite(value) ? Math.round(value) : 1
  return Math.min(sizeLimit(unit, maxTokens) ?? Infinity, Math.max(1, whole))
}

/**
 * A spec switched to another unit, its size lowered to fit the new one —
 * 900 characters become the model's 254 tokens, not an impossible 900 — and
 * its overlap kept below the size.
 *
 * @param spec      The spec as it stands.
 * @param unit      The unit switched to.
 * @param maxTokens The model's token budget, or null while unknown.
 * @returns The spec in the new unit.
 */
export function withUnit(spec: ChunkSpec, unit: ChunkingUnit, maxTokens: number | null): ChunkSpec {
  const size = fitSize(spec.size, unit, maxTokens)
  return { ...spec, unit, size, overlap: Math.min(spec.overlap, size - 1) }
}
