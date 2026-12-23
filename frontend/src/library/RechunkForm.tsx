/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Library's per-source re-chunk form: pick a strategy, a unit, a size and
 * an overlap for one source, and cut it again. It opens under the source's
 * row, starting from the spec that source was cut with (or the library
 * default, for a source from before strategies were recorded). The size is
 * a whole number above 0 and, in tokens, no more than the model reads.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { useState } from 'react'
import type { ChunkSpec, ChunkingStrategy, ChunkingUnit } from '../api'
import NumberInput from '../ui/NumberInput'
import { STRATEGIES, UNITS, fitSize, sizeLimit, withUnit } from './chunking'

/**
 * Render the re-chunk form for one source.
 *
 * @param props          The form's inputs.
 * @param props.initial  The spec the fields start from.
 * @param props.maxTokens The embedding model's token budget per passage — the
 *                        most a size in tokens can be; null while unknown.
 * @param props.disabled Lock the form (another ingest or re-chunk is running).
 * @param props.onSubmit Re-chunk the source with the chosen spec.
 * @param props.onCancel Close the form without re-chunking.
 * @returns The form.
 */
export default function RechunkForm({
  initial,
  maxTokens,
  disabled,
  onSubmit,
  onCancel,
}: {
  initial: ChunkSpec
  maxTokens: number | null
  disabled: boolean
  onSubmit: (spec: ChunkSpec) => void
  onCancel: () => void
}) {
  // A recorded spec from before the cap (or a hand-edited config) can start
  // above it; it opens already lowered, so the form never shows a size the
  // model can't read.
  const [spec, setSpec] = useState<ChunkSpec>(() => ({
    ...initial,
    size: fitSize(initial.size, initial.unit, maxTokens),
  }))
  const strategy = STRATEGIES.find((option) => option.value === spec.strategy)
  const limit = sizeLimit(spec.unit, maxTokens)
  const valid = spec.overlap >= 0 && spec.overlap < spec.size

  return (
    <form
      className="rechunk-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (valid && !disabled) onSubmit(spec)
      }}
    >
      <div className="rechunk-fields">
        <label>
          Strategy
          <span className="select-wrap">
            <select
              className="field"
              value={spec.strategy}
              title={strategy?.hint}
              disabled={disabled}
              onChange={(event) =>
                setSpec({ ...spec, strategy: event.target.value as ChunkingStrategy })
              }
            >
              {STRATEGIES.map((option) => (
                <option key={option.value} value={option.value} title={option.hint}>
                  {option.label}
                </option>
              ))}
            </select>
          </span>
        </label>
        <label>
          Measure in
          <span className="select-wrap">
            <select
              className="field"
              value={spec.unit}
              disabled={disabled}
              title={`Tokens are the embedding model's own word-pieces: no passage can run past what it reads${maxTokens ? ` (${maxTokens})` : ''}.`}
              onChange={(event) =>
                setSpec(withUnit(spec, event.target.value as ChunkingUnit, maxTokens))
              }
            >
              {UNITS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </span>
        </label>
        <label>
          Size
          <NumberInput
            className="field"
            min={1}
            max={limit}
            step={1}
            value={spec.size}
            disabled={disabled}
            title={
              limit
                ? `At most ${limit} tokens: the embedding model reads no more of a passage.`
                : 'At least 1.'
            }
            onChange={(value) => {
              // A cleared field keeps the last size rather than reading as 0.
              if (value === '') return
              setSpec({ ...spec, size: fitSize(value, spec.unit, maxTokens) })
            }}
          />
        </label>
        <label>
          Overlap
          <NumberInput
            className="field"
            min={0}
            step={1}
            value={spec.overlap}
            disabled={disabled}
            onChange={(value) => {
              if (value === '') return
              setSpec({ ...spec, overlap: Math.round(value) })
            }}
          />
        </label>
        <div className="rechunk-actions">
          <button
            type="button"
            className="btn-ghost btn-small"
            onClick={onCancel}
            disabled={disabled}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn-primary btn-small"
            disabled={disabled || !valid}
            title={
              valid
                ? 'Cut this source into passages again and re-embed it. The old passages are replaced.'
                : 'The overlap must be smaller than the size.'
            }
          >
            Re-chunk
          </button>
        </div>
      </div>
      {strategy && <p className="rechunk-hint">{strategy.hint}</p>}
    </form>
  )
}
