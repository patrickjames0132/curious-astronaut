/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The settings modal — a config-file editor in the style of Claude Desktop's
 * settings: a left sidebar (search + grouped nav) and a right content pane of
 * label-left / control-right rows.
 *
 * Rows are **data** (`ROW_DEFS`): each carries its section, an optional group
 * heading, label + hint text, and a control renderer. That one registry
 * drives rendering *and* the PyCharm-style search — typing filters the nav to
 * sections with a matching row and the pane to the matching rows themselves.
 *
 * The modal loads the active config file on open, edits a local draft, and
 * writes the whole draft back on Save — the server validates before writing
 * anything, applies accepted writes to the running app live, and returns the
 * exact field error on a rejection (shown red in the footer). General's
 * config-file row is the one hand-rendered control (a path field plus a Browse
 * button that opens the OS file chooser via the backend — a browser's own
 * picker never reveals absolute paths); a missing default config.json is
 * auto-created from the example server-side.
 *
 * The modal carries its own guided tour (`SETTINGS_TOUR`, the ? beside the
 * ✕): the same coach-mark engine as the app's tour, with steps that *stage*
 * the section or sub-page they spotlight, so the walk moves through the nav
 * on the reader's behalf.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import ReembedNote from '../library/ReembedNote'
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import Tour from '../tour/Tour'
import { SETTINGS_TOUR, TOUR_KEYS } from '../tour/steps'
import {
  dropCache,
  getAgentModels,
  pickDefaultModels,
  type AgentModels,
  getSettings,
  listSources,
  pickSettingsFile,
  putSettings,
  putSettingsLocation,
  SettingsError,
  type SettingsFieldError,
  type AppConfig,
  type FigureSettings,
  type ChunkingStrategy,
  type ChunkingUnit,
  type SettingsPayload,
} from '../api'
import { STRATEGIES, UNITS, fitSize, sizeLimit, withUnit } from '../library/chunking'
import { DEFAULT_SHAPE, setBuildShape, useBuildShape, type BuildShape } from '../graph/buildShape'
import {
  AT_ONCE_MAX,
  AUTO_AT_ONCE,
  clampAtOnce,
  setAutoTutor,
  setAutoTutorAtOnce,
  useAutoTutor,
  useAutoTutorAtOnce,
} from '../knowledge/autoTutor'
import { usePresence } from '../ui/usePresence'
import {
  RELATED_FROM,
  RELATED_FROM_MAX,
  clampRelatedFrom,
  setRelatedFrom,
  useRelatedFrom,
} from '../frontier/relatedFrom'
import Fold from '../ui/Fold'
import Switch from '../ui/Switch'
import { chime } from '../watch/chime'
import SentinelGlyph from '../watch/SentinelGlyph'
import NumberInput from '../ui/NumberInput'
import PriceTable, { priceTag } from './ModelPrice'
import AgentTabs, { agentTabId } from './AgentTabs'
import EmbeddingModelPicker from './EmbeddingModelPicker'
import KernelServerInput from './KernelServerInput'
import SecretInput from './SecretInput'
import { OpenAlexKeyHint, S2KeyHint, YouTubeKeyHint } from '../setup/KeyHints'
import '../ui/dialog.css'
import './settings.css'

/** Bounds for the band-shape inputs, mirroring the backend's own clamps. */
const CURRENT_YEAR = new Date().getFullYear()
const MAX_BANDS = 50
const MAX_PER_BAND = 200 // OpenAlex's page cap — no query can return more.

/** The sidebar's sections, in display order.
 *
 *  A section with `pages` is navigated as sub-pages in the nav tree rather
 *  than as tabs inside the pane: Agents holds two unrelated jobs — vendor
 *  credentials and per-agent tuning — and a tab strip framed them as two views
 *  of one thing.
 *
 *  The gear carries U+FE0F (the emoji variation selector) to match the
 *  other emoji. Graph uses connected nodes drawn in SVG, so it reads as a
 *  graph rather than a spider web. */
const SECTIONS = [
  {
    id: 'general',
    icon: '⚙\uFE0F',
    label: 'General',
    blurb:
      'App-wide preferences: which citation source new graphs open on, the colour theme, how long cached graph snapshots stay fresh, and a button to drop that cache.',
  },
  {
    id: 'graph',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        aria-hidden="true"
        focusable="false"
      >
        <path d="m6 7 10 3M6 7l3 11m7-8-7 8m7-8 3 9" />
        <circle cx="6" cy="7" r="2.5" fill="var(--panel)" />
        <circle cx="16" cy="10" r="2.5" fill="var(--panel)" />
        <circle cx="9" cy="18" r="2.5" fill="var(--panel)" />
        <circle cx="19" cy="19" r="2.5" fill="var(--panel)" />
      </svg>
    ),
    label: 'Graphs',
    blurb:
      "The app's two graphs. The Citation Graph is the map of papers a search builds: how big it comes back and how far back its recent-citer queries reach — left automatic, Curious Astronaut sizes each one from the seed's own citation pool; turn that off to size it yourself. The Knowledge Graph is the course of concepts Nova teaches a paper through: whether its lessons are written ahead, and the YouTube key that adds videos to them.",
    // Split like Agents (Patrick, 2026-12-03): one page per graph. The
    // Knowledge Graph's settings are its lessons'.
    pages: [
      { id: 'citation', label: 'Citation Graph' },
      { id: 'knowledge', label: 'Knowledge Graph' },
    ],
  },
  {
    // Its own section since v9.92.0 (Patrick: a new Settings section, not a
    // control on the table).
    id: 'frontier',
    icon: '🌅',
    label: 'Frontier',
    blurb:
      'The Frontier card: what’s new around a paper. Besides the papers that cited it, Semantic Scholar can add related ones, the papers it recommends for the newest citers that came out in the same window without citing the paper.',
  },
  {
    // Its own section since v10.29.0 (Patrick): these were on the Sentinel
    // tab of Agent Settings, which keeps the agent's model.
    id: 'lookout',
    icon: <SentinelGlyph />,
    label: 'Lookout',
    blurb:
      'The rail’s inbox of new papers around your explorations: when it checks, what it watches, how many papers it keeps, and whether it chimes. The model that picks them is Sentinel’s, in Agents ▸ Agent Settings.',
  },
  {
    id: 'providers',
    icon: '🌐',
    label: 'Data Providers',
    blurb:
      'Where the papers and citations come from — Semantic Scholar and OpenAlex. Both work without a key, just on tighter public rate limits. Also where the optional offline S2 citations corpus is pointed.',
  },
  {
    id: 'agents',
    icon: '🎓',
    label: 'Agents',
    blurb:
      "Nova's crew: the agents behind Nova that write lectures, answer questions, teach the Knowledge Graph, and scout papers and the web. Two halves — which vendors Curious Astronaut can reach, and which model each agent runs on. Every agent picks its own, so running the lecturer on a free local model while the web scout stays on a cloud one is a normal setup.",
    pages: [
      { id: 'providers', label: 'Model Providers' },
      { id: 'agents', label: 'Agent Settings' },
    ],
  },
  {
    // The config block is `sources`; the app calls the feature the Library.
    id: 'sources',
    icon: '📚',
    label: 'Library',
    blurb:
      'Your library — uploaded PDFs and fetched web pages — made searchable on this machine: how the text is cut into passages, the local model that embeds them, how many passages a search hands Nova, and how figures are found in your PDFs. Searching never calls an API; finding figures with a vision model shows it the pages it scans.',
    pages: [
      { id: 'general', label: 'General' },
      { id: 'embedding', label: 'Embedding' },
      { id: 'chunking', label: 'Chunking' },
      { id: 'retrieval', label: 'Retrieval' },
      { id: 'figures', label: 'Figures' },
    ],
  },
  {
    // Its own section since v9.21.0 (Patrick: not in General).
    id: 'skylab',
    icon: '🧪',
    label: 'Skylab',
    blurb: 'Your notes and notebooks: the Jupyter server they live on, and where notebooks run.',
  },
] as const

/** A section id from {@link SECTIONS}. */
type SectionId = (typeof SECTIONS)[number]['id']

/** Apply a mutation to a draft config clone (the `edit` callback's shape). */
type Edit = (mutate: (next: AppConfig) => void) => void

/**
 * One agent entry from `llm.agents`, found (or created) by id so a knob can
 * be edited even when the config file never listed that agent's extras.
 *
 * @param draft The draft config to look in / add to.
 * @param id The agent id (e.g. "lecturer").
 * @returns The agent entry, guaranteed to have an extras object.
 */
function agentEntry(
  draft: AppConfig,
  id: string,
): { model: string; extras: Record<string, number> } {
  let entry = draft.llm.agents.find((candidate) => candidate.id === id)
  if (!entry) {
    entry = { id, model: '', extras: {} }
    draft.llm.agents.push(entry)
  }
  entry.extras ??= {}
  return entry as { model: string; extras: Record<string, number> }
}

/**
 * A numeric agent-extras input: shows the config's override when present,
 * else the code default as a placeholder; clearing the field removes the
 * override (back to the code default). Bounded by the same floor the knob's
 * config field enforces.
 *
 * @returns The input element.
 */
function ExtrasNumber({
  draft,
  edit,
  agentId,
  extrasKey,
  fallback,
  min = 1,
  max,
}: {
  draft: AppConfig
  edit: Edit
  agentId: string
  extrasKey: string
  fallback: number
  /** 1 for a `PositiveInt` knob (the default), 0 where 0 disables the feature. */
  min?: number
  /** Largest accepted override, if bounded. */
  max?: number
}) {
  const entry = draft.llm.agents.find((candidate) => candidate.id === agentId)
  return (
    <NumberInput
      value={entry?.extras?.[extrasKey] ?? ''}
      min={min}
      max={max}
      placeholder={String(fallback)}
      onChange={(value) =>
        edit((next) => {
          const extras = agentEntry(next, agentId).extras
          if (value === '') delete extras[extrasKey]
          else extras[extrasKey] = value
        })
      }
    />
  )
}

/**
 * One of Lookout's numbers. Empty, the backend's default applies.
 *
 * @returns The number input.
 */
function LookoutNumber({
  draft,
  edit,
  field,
  fallback,
  min = 1,
  max,
}: {
  draft: AppConfig
  edit: Edit
  field: 'recent_days' | 'picks' | 'related_from'
  /** The backend's default, shown while the field is empty. */
  fallback: number
  /** 0 where 0 turns the feature off. */
  min?: number
  max: number
}) {
  return (
    <NumberInput
      value={draft.lookout?.[field] ?? ''}
      min={min}
      max={max}
      placeholder={String(fallback)}
      onChange={(value) =>
        edit((next) => {
          next.lookout ??= {}
          if (value === '') delete next.lookout[field]
          else next.lookout[field] = value
        })
      }
    />
  )
}

/** One agent-extras knob a slider edits: its key and the code default it falls back to. */
interface SliderKnob {
  key: string
  fallback: number
}

/**
 * The ↺ beside a slider: shown only while the knob is overridden, it deletes
 * the overrides so the code defaults apply again (a slider, unlike a number
 * box, can't be cleared).
 *
 * @returns The reset button, or null when nothing is overridden.
 */
function SliderReset({
  draft,
  edit,
  agentId,
  knobs,
}: {
  draft: AppConfig
  edit: Edit
  agentId: string
  knobs: SliderKnob[]
}) {
  const extras = draft.llm.agents.find((candidate) => candidate.id === agentId)?.extras ?? {}
  if (!knobs.some((knob) => knob.key in extras)) return null
  return (
    <button
      type="button"
      className="settings-slider-reset"
      title={`Back to the default (${knobs.map((knob) => knob.fallback).join(' – ')})`}
      aria-label="Back to the default"
      onClick={() =>
        edit((next) => {
          const nextExtras = agentEntry(next, agentId).extras
          for (const knob of knobs) delete nextExtras[knob.key]
        })
      }
    >
      ↺
    </button>
  )
}

/**
 * A two-thumb slider over a pair of agent-extras knobs, a floor and a cap
 * (lecture beats or images per lesson), on one track so the floor can never
 * stand above the cap: the floor's thumb stops at the cap's, and dragging
 * the cap below the floor pulls the floor down with it.
 *
 * @returns The slider row.
 */
function ExtrasRange({
  draft,
  edit,
  agentId,
  floor,
  cap,
  min,
  max,
  readout,
  labels,
}: {
  draft: AppConfig
  edit: Edit
  agentId: string
  floor: SliderKnob
  cap: SliderKnob
  min: number
  max: number
  /** The pair as the reader should read it ("2 – 3"). */
  readout: (low: number, high: number) => string
  /** Each thumb's accessible name. */
  labels: { floor: string; cap: string }
}) {
  const extras = draft.llm.agents.find((candidate) => candidate.id === agentId)?.extras ?? {}
  const high = extras[cap.key] ?? cap.fallback
  const low = Math.min(extras[floor.key] ?? floor.fallback, high)
  const pct = (value: number) => ((value - min) / (max - min)) * 100
  return (
    <div className="settings-slider">
      <div className="settings-range">
        <div className="settings-range-track" />
        <div
          className="settings-range-fill"
          style={{ left: `${pct(low)}%`, width: `${pct(high) - pct(low)}%` }}
        />
        {/* Two overlapping inputs share the track; the floor's thumb comes to
            the top at the far right, where the cap's would otherwise bury it. */}
        <input
          type="range"
          min={min}
          max={max}
          value={low}
          aria-label={labels.floor}
          style={{ zIndex: low >= max ? 3 : 1 }}
          onChange={(event) =>
            edit((next) => {
              agentEntry(next, agentId).extras[floor.key] = Math.min(
                Number(event.target.value),
                high,
              )
            })
          }
        />
        <input
          type="range"
          min={min}
          max={max}
          value={high}
          aria-label={labels.cap}
          style={{ zIndex: 2 }}
          onChange={(event) =>
            edit((next) => {
              const nextExtras = agentEntry(next, agentId).extras
              const value = Number(event.target.value)
              nextExtras[cap.key] = value
              if ((nextExtras[floor.key] ?? floor.fallback) > value) nextExtras[floor.key] = value
            })
          }
        />
      </div>
      <span className="settings-slider-readout">{readout(low, high)}</span>
      <SliderReset draft={draft} edit={edit} agentId={agentId} knobs={[floor, cap]} />
    </div>
  )
}

/**
 * The "Drop cache" control: a two-step button that empties the derived-data
 * cache (graph snapshots, search results, paper hydration).
 *
 * Two-step rather than a `window.confirm`, for two reasons: a native dialog
 * blocks the whole page (and every automated session driving it), and the
 * warning worth showing here is specific — what goes, what emphatically does
 * NOT go — which a one-line confirm can't say. Saved sessions live in their
 * own store and are untouched; that is the sentence a reader needs before
 * pressing this.
 *
 * @returns The button, its inline confirmation, and the result line.
 */
function DropCacheButton() {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string | null>(null)

  /** Empty the cache, then report what happened in place. */
  const drop = async () => {
    setBusy(true)
    try {
      const removed = await dropCache()
      setResult(removed ? `Dropped ${removed.toLocaleString()} cached entries.` : 'Already empty.')
    } catch (error) {
      setResult(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }

  if (confirming) {
    return (
      <div className="drop-cache confirming">
        <p className="drop-cache-warn">
          This clears every cached graph, search and paper detail. Nothing is lost — it all
          refetches on demand — but the next few graphs will be slow, and a rate-limited provider
          slower still. <strong>Your saved sessions and library are not touched.</strong>
        </p>
        <div className="drop-cache-actions">
          <button type="button" onClick={() => setConfirming(false)} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="danger" onClick={drop} disabled={busy}>
            {busy ? 'Dropping…' : 'Drop it'}
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="drop-cache">
      <button type="button" onClick={() => setConfirming(true)}>
        Drop cache…
      </button>
      {result && <span className="drop-cache-result">{result}</span>}
    </div>
  )
}

/** One settings row: its home section, search text, and control renderer. */
interface RowDef {
  key: string
  section: SectionId
  /** Optional group heading rendered above the row's cluster (e.g. an agent name). */
  group?: string
  label: string
  hint?: string
  /** Where to get what the field takes, with links: ends the hint. Not
   *  searched, as the hint is. */
  where?: React.ReactNode
  /** Which sub-page of its section this row belongs to. In a section with
   *  sub-pages, a row with none is the section's own — shown on the landing
   *  page only, never repeated on every sub-page. (No row uses this today;
   *  the Library's master switch lived there briefly before getting its own
   *  General sub-page.) */
  page?: PageId
  /** A `data-tour` anchor for the settings tour, when a step points here. */
  tour?: string
  /** Render the control alone, left-aligned, with no label column — for a
   *  control that says everything itself (a button with its own caption).
   *  `label` still feeds the search. */
  bare?: boolean
  control: (
    draft: AppConfig,
    edit: Edit,
    models: AgentModels,
    /** Move the modal to a sub-page of the current section — for a control
     *  whose effect is best shown somewhere else (a vendor's one-click crew
     *  lands on Agent Settings, where the change is visible), with a line
     *  for the reader when there is something to say about it. */
    goToPage: (page: PageId, note?: string) => void,
    /** Move the modal to one agent's tab in Agent Settings, by its name. */
    goToAgent: (name: string) => void,
  ) => React.ReactNode
}

/** A sub-page id from any section's `pages`. */
type PageId = Extract<(typeof SECTIONS)[number], { pages: unknown }>['pages'][number]['id']

/**
 * An agent's model, as two controls: which vendor, then which of its models.
 *
 * The single `"vendor:model"` dropdown this replaces made the vendor invisible
 * — it was a prefix inside a long string, and choosing one meant knowing that
 * options were grouped by a heading. Splitting it says the real thing out
 * loud: **each agent picks its own vendor**, so running the lecturer on a free
 * local model while the web scout stays on one that can actually search the
 * web is an obvious move rather than a discovery.
 *
 * Both degrade to text when nothing is listed (no vendor configured, or a
 * server that could not be reached), because a config file the modal cannot
 * describe must still be editable.
 *
 * @returns The vendor select and the model select.
 */
function ModelInput({
  draft,
  edit,
  agentId,
  models,
}: {
  draft: AppConfig
  edit: Edit
  agentId: string
  models: AgentModels
}) {
  const current = draft.llm.agents.find((entry) => entry.id === agentId)?.model ?? ''
  const separator = current.indexOf(':')
  const currentVendor = separator === -1 ? '' : current.slice(0, separator)
  const currentModel = separator === -1 ? current : current.slice(separator + 1)

  const apply = (value: string) =>
    edit((next) => {
      agentEntry(next, agentId).model = value
    })

  const usable = models.vendors.filter((vendor) => (models.models[vendor] ?? []).length > 0)
  if (usable.length === 0) {
    return (
      <input
        type="text"
        className="settings-wide"
        value={current}
        onChange={(event) => apply(event.target.value)}
      />
    )
  }

  // A vendor the agent is already on stays offered even when unconfigured —
  // switching vendors must not silently rewrite an entry the user set by hand.
  const vendors = usable.includes(currentVendor) ? usable : [currentVendor, ...usable]
  const forVendor = models.models[currentVendor] ?? []
  // Same rule one level down: keep a model the listing no longer offers.
  const options = forVendor.includes(currentModel) ? forVendor : [currentModel, ...forVendor]
  const prices = models.prices[currentVendor] ?? {}
  const price = prices[currentModel]

  return (
    <div className="agent-model-pick">
      <div className="agent-model">
        <select
          aria-label="Vendor"
          value={currentVendor}
          onChange={(event) => {
            const vendor = event.target.value
            const first = models.models[vendor]?.[0]
            apply(first ? `${vendor}:${first}` : `${vendor}:`)
          }}
        >
          {vendors.map((vendor) => (
            <option key={vendor} value={vendor}>
              {VENDOR_LABELS[vendor] ?? (vendor || '(none)')}
            </option>
          ))}
        </select>
        {/* A real <select>, listing every model the vendor's own API reported
          (see routes/settings.py). It was briefly an <input list=> combobox,
          because the model names were hardcoded and a stale list behind a
          dropdown is a trap with nothing but dead options in it. Fetching the
          list live removed that reason, and the combobox brought its own
          problem: a <datalist> is filtered by whatever text the box already
          holds, so a field set to "claude-haiku-4-5" offered the two ids
          containing that string and hid the other eight. A dropdown shows
          everything, which is the whole job. */}
        {forVendor.length === 0 ? (
          <input
            type="text"
            aria-label="Model"
            value={currentModel}
            placeholder="model name"
            onChange={(event) => apply(`${currentVendor}:${event.target.value}`)}
          />
        ) : (
          // The list prices every model; closed, the box shows the name alone
          // (Patrick). A <select> can only show its option's own text, so that
          // is hidden and the name drawn over it.
          <span className="agent-model-select">
            <select
              aria-label="Model"
              value={currentModel}
              onChange={(event) => apply(`${currentVendor}:${event.target.value}`)}
            >
              {options.map((option) => (
                <option key={option} value={option}>
                  {prices[option] ? `${option} · ${priceTag(prices[option])}` : option}
                </option>
              ))}
            </select>
            <span className="agent-model-name" aria-hidden="true">
              {currentModel}
            </span>
          </span>
        )}
      </div>
      {price && <PriceTable price={price} />}
    </div>
  )
}

/**
 * One credential field for one vendor, creating the vendor's config block on
 * first keystroke if the file predates it.
 *
 * @returns The text input.
 */
function VendorField({
  draft,
  edit,
  vendor,
  field,
}: {
  draft: AppConfig
  edit: Edit
  vendor: string
  field: string
}) {
  const block = (draft.llm.providers[vendor] ?? {}) as Record<string, unknown>
  const value = (block[field] as string) ?? ''
  const write = (next: string) =>
    edit((draftNext) => {
      const existing = (draftNext.llm.providers[vendor] ?? {}) as Record<string, unknown>
      draftNext.llm.providers[vendor] = { ...existing, [field]: next }
    })
  // A key is a secret; Ollama's base URL is not.
  if (field === 'api_key') return <SecretInput value={value} onChange={write} />
  return (
    <input
      type="text"
      className="settings-wide"
      value={value}
      onChange={(event) => write(event.target.value)}
    />
  )
}

/**
 * A crew's models, each with who gets it, as the button's tooltip lists them.
 *
 * @param crew The model per agent id.
 * @returns One line per model.
 */
function crewSummary(crew: Record<string, string>): string {
  const byModel = new Map<string, string[]>()
  for (const [agent, model] of Object.entries(crew))
    byModel.set(model, [...(byModel.get(model) ?? []), agent.replace('_', ' ')])
  return [...byModel].map(([model, agents]) => `${model}: ${agents.join(', ')}`).join('\n')
}

/**
 * A vendor's one-click crew, as a row of its own under its credentials.
 *
 * The button's tooltip says what it will do before it is pressed — every
 * pick, by name — and pressing it moves the modal to Agent Settings, where
 * every agent's row now shows the new vendor: the change is visible where it
 * happened rather than implied by a Save bar. Without a credential or a model
 * list there is nothing to pick from, so the button is disabled and the
 * tooltip says why.
 *
 * The picks are asked for again on the press (v10.44.0): Google lists its top
 * model on a free key that can't call it, which only trying it tells.
 *
 * @returns The button.
 */
function VendorApply({
  draft,
  edit,
  vendor,
  models,
  goToPage,
}: {
  draft: AppConfig
  edit: Edit
  vendor: string
  models: AgentModels
  goToPage: (page: PageId, note?: string) => void
}) {
  const [choosing, setChoosing] = useState(false)
  const [failure, setFailure] = useState('')
  // Left while it was choosing: the reader has gone on to something else.
  const shown = useRef(true)
  useEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
    }
  }, [])
  const crew = models.defaults[vendor]
  // Gated on the draft's credential as well as the backend's listing: the
  // listing was fetched on open, so a key cleared since would otherwise
  // leave the button live for a vendor that can no longer run anything.
  const block = (draft.llm.providers[vendor] ?? {}) as Record<string, unknown>
  const credential = vendor === 'ollama' ? block.base_url : block.api_key
  const configured = typeof credential === 'string' && credential.trim() !== ''
  const why = !configured
    ? `Enter ${vendor === 'ollama' ? 'the server URL' : 'an API key'} above, then Save, to pick its models.`
    : crew
      ? crewSummary(crew) +
        (vendor === 'google' && crew.researcher !== crew.tutor
          ? `\nA free key can’t use ${crew.researcher}, and gets ${crew.tutor} instead.`
          : '')
      : models.vendors.includes(vendor)
        ? 'No models listed — is the key valid and the server reachable?'
        : 'Save the key first, then reopen Settings to pick its models.'

  const choose = async () => {
    setChoosing(true)
    setFailure('')
    try {
      const { agents, refused } = await pickDefaultModels(vendor)
      if (!shown.current) return
      if (!Object.keys(agents).length)
        throw new Error('Its models couldn’t be listed. Is the key valid and the server reachable?')
      edit((next) => {
        for (const entry of next.llm.agents)
          if (agents[entry.id]) entry.model = `${vendor}:${agents[entry.id]}`
      })
      goToPage(
        'agents',
        refused
          ? `Your ${VENDOR_LABELS[vendor]} key can’t use ${refused}, so ${agents.researcher} was chosen instead.`
          : undefined,
      )
    } catch (caught) {
      if (shown.current) setFailure(caught instanceof Error ? caught.message : String(caught))
    } finally {
      if (shown.current) setChoosing(false)
    }
  }

  return (
    <div className="vendor-apply">
      <button
        type="button"
        disabled={crew === undefined || !configured || choosing}
        title={why}
        onClick={() => void choose()}
      >
        {choosing ? 'Choosing models…' : 'Apply Default Models'}
      </button>
      {failure && (
        <span className="vendor-apply-failure" role="alert">
          {failure}
        </span>
      )}
    </div>
  )
}

/**
 * Which model an agent runs on, as a button to its tab in Agent Settings:
 * shaped like the selects around it, its caret pointing onward.
 *
 * For the section of the feature the agent works behind (v10.33.0, Patrick):
 * every agent's model is set in Agents and nowhere else, but a reader in
 * Library ▸ Figures or Lookout looks for it there first. Shown rather than
 * editable, since two controls for one setting read as two settings.
 *
 * @param props Component props.
 * @param props.draft The settings as edited.
 * @param props.agentId The agent's id.
 * @param props.name Its name, as its tab says.
 * @param props.goToAgent Open its tab.
 * @returns The model's name and the button.
 */
function AgentModelLink({
  draft,
  agentId,
  name,
  goToAgent,
}: {
  draft: AppConfig
  agentId: string
  name: string
  goToAgent: (name: string) => void
}) {
  const current = draft.llm.agents.find((entry) => entry.id === agentId)?.model ?? ''
  const [vendor, ...model] = current.split(':')
  const shown = current ? `${VENDOR_LABELS[vendor] ?? vendor} · ${model.join(':')}` : 'Not set up'
  return (
    <button
      type="button"
      className="agent-model-link"
      title={`${shown}. Change it on ${name}’s tab in Agent Settings`}
      aria-label={`${shown}. Change ${name}’s model`}
      onClick={() => goToAgent(name)}
    >
      {shown}
    </button>
  )
}

/** What each agent *is*, shown under its heading on Agent Settings. The
 *  rows below a heading are the agent's knobs, and the Model row is only the
 *  LLM that drives it — so the description of the job belongs to the group,
 *  not to the model field. */
const GROUP_BLURBS: Record<string, string> = {
  Summarizer:
    'Makes long things short: one-sentence paper TL;DRs, summaries of a paper’s or book’s sections in the Knowledge Graph, and the names of your explorations.',
  Lecturer:
    'Narrates the lecture: the beat-by-beat story of whatever the reader scoped, each beat lighting the papers it is about. The longest single generation in the app.',
  Researcher:
    'Answers questions. Plans the research, reads papers in full, walks the citation graph, searches your library and the open web through the scouts, and writes the grounded answer — the most tool calls and the most judgment of any agent.',
  'Paper scout':
    "Finds papers by free-text search — on the researcher's behalf mid-answer, and directly from the search bar.",
  Tutor:
    'Builds the Knowledge Graph: breaks a paper into the ideas you need to understand first, expands their prerequisites, and writes lessons that teach each concept with examples and images.',
  'Web scout':
    "Searches the open web for the researcher. The search itself runs on the vendor's side, so it needs a cloud vendor that offers one.",
  'Figure scout':
    'Looks at the pages of your PDFs in the Library and boxes every figure, diagram, table and algorithm, so Nova and lessons can show them. How figures are found, and when pages are scanned, are in Library ▸ Figures.',
  Visualizer:
    'Draws the interactive visuals behind a lesson’s “Show me”, and changes them on request: a React module in the house kit, drawn from the lesson, checked in a sandbox before you see it.',
  Briefer:
    'Writes the briefings: the ones atop a paper’s Frontier and Criticisms cards, Lookout’s after each check, and the recap when you’ve been away. It only writes up what other agents and searches found, citing the papers.',
  Sentinel:
    'Works behind Lookout, the rail’s inbox: from the new papers around your explorations it keeps the few that matter, each with a line on why. When it checks, what it watches and how much it keeps are in the Lookout section.',
}

/** Display names for the vendors the backend can construct. */
const VENDOR_LABELS: Record<string, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google',
  ollama: 'Ollama',
}

/**
 * The settings kept in this browser rather than the config file: the
 * Citation Graph's build shape, the Knowledge Graph's lesson switch and its
 * count, and Frontier's related-papers count.
 */
interface BrowserSettings {
  shape: BuildShape
  autoTutor: boolean
  atOnce: number
  relatedFrom: number
}

/**
 * The browser rows' draft, shared with their controls. Until 2026-12-28 these
 * rows wrote their stores on every change, so the Save bar never appeared for
 * them (Patrick: switching a Knowledge Graph setting didn't bring up Save);
 * now they edit this draft and wait for Save like every other row.
 */
const BrowserDraftContext = createContext<{
  values: BrowserSettings
  edit: (change: Partial<BrowserSettings>) => void
} | null>(null)

/**
 * The browser rows' values as edited, and how to edit them.
 *
 * @returns The draft and its editor.
 */
function useBrowserDraft() {
  const draft = useContext(BrowserDraftContext)
  if (!draft) throw new Error('A browser setting is drawn outside the settings modal')
  return draft
}

/**
 * The browser settings as saved, re-rendering when any of them changes.
 *
 * @returns Them.
 */
function useSavedBrowserSettings(): BrowserSettings {
  return {
    shape: useBuildShape(),
    autoTutor: useAutoTutor(),
    atOnce: useAutoTutorAtOnce(),
    relatedFrom: useRelatedFrom(),
  }
}

/**
 * Which browser settings an edit changed from what's saved.
 *
 * @param saved As saved.
 * @param edited The draft's edits.
 * @returns Only the ones that differ.
 */
function changedBrowserSettings(
  saved: BrowserSettings,
  edited: Partial<BrowserSettings>,
): Partial<BrowserSettings> {
  const changed: Partial<BrowserSettings> = {}
  if (edited.shape && JSON.stringify(edited.shape) !== JSON.stringify(saved.shape))
    changed.shape = edited.shape
  if (edited.autoTutor !== undefined && edited.autoTutor !== saved.autoTutor)
    changed.autoTutor = edited.autoTutor
  if (edited.atOnce !== undefined && edited.atOnce !== saved.atOnce) changed.atOnce = edited.atOnce
  if (edited.relatedFrom !== undefined && edited.relatedFrom !== saved.relatedFrom)
    changed.relatedFrom = edited.relatedFrom
  return changed
}

/**
 * Write the browser settings Save carries into their stores.
 *
 * @param changed The changed ones.
 */
function commitBrowserSettings(changed: Partial<BrowserSettings>): void {
  if (changed.shape) setBuildShape(changed.shape)
  if (changed.autoTutor !== undefined) setAutoTutor(changed.autoTutor)
  if (changed.atOnce !== undefined) setAutoTutorAtOnce(changed.atOnce)
  if (changed.relatedFrom !== undefined) setRelatedFrom(changed.relatedFrom)
}

/**
 * The adaptive switch — the Graphs section's headline control.
 *
 * It edits **no config draft**: the build shape belongs to the browser, not
 * the file (see `graph/buildShape.ts`), so it edits the browser draft, which
 * Save writes to the store (2026-12-28; it applied at once before).
 *
 * @returns The switch.
 */
function AdaptiveToggle() {
  const { values, edit } = useBrowserDraft()
  const shape = values.shape
  return (
    <Switch
      checked={shape.adaptive}
      label="Size graphs automatically"
      onChange={(adaptive) => edit({ shape: { ...shape, adaptive } })}
    />
  )
}

/**
 * The Knowledge Graph's "write lessons as items arrive" switch: a browser
 * setting (`knowledge/autoTutor.ts`), like the graph's automatic sizing,
 * kept on Save.
 *
 * @returns The switch.
 */
function AutoTutorToggle() {
  const { values, edit } = useBrowserDraft()
  return (
    <Switch
      checked={values.autoTutor}
      label="Write lessons as items arrive"
      onChange={(autoTutor) => edit({ autoTutor })}
    />
  )
}

/**
 * How many lessons are written at once: whole, 1 to `AT_ONCE_MAX`. Open
 * whether or not lessons are written as items arrive (2026-12-30, Patrick):
 * rewriting several picked lessons goes by it too.
 *
 * @returns The number input.
 */
function AutoTutorAtOnce() {
  const { values, edit } = useBrowserDraft()
  const count = values.atOnce
  return (
    <input
      type="number"
      min={1}
      max={AT_ONCE_MAX}
      step={1}
      aria-label="Lessons at once"
      value={count}
      onChange={(event) => {
        const parsed = Number(event.target.value)
        // Cleared or not a number: keep the count until a real one is typed.
        if (event.target.value === '' || Number.isNaN(parsed)) return
        edit({ atOnce: clampAtOnce(parsed) })
      }}
    />
  )
}

/**
 * How many of a Frontier window's newest citers are asked for related
 * papers: whole, 0 to `RELATED_FROM_MAX`, kept in this browser.
 *
 * @returns The number input.
 */
function FrontierRelatedFrom() {
  const { values, edit } = useBrowserDraft()
  const count = values.relatedFrom
  return (
    <input
      type="number"
      min={0}
      max={RELATED_FROM_MAX}
      step={1}
      aria-label="Related papers from the newest citers"
      value={count}
      onChange={(event) => {
        const parsed = Number(event.target.value)
        // Cleared or not a number: keep the count until a real one is typed.
        if (event.target.value === '' || Number.isNaN(parsed)) return
        edit({ relatedFrom: clampRelatedFrom(parsed) })
      }}
    />
  )
}

/**
 * Why a settings page is greyed out, when it is: a page with nothing on it
 * yet carries a `disabled` reason, shown as its tooltip. None does today
 * (the Knowledge Graph's was the last, until v9.50.0), so it's read without
 * leaning on the list's literal type.
 *
 * @param sub The page.
 * @returns The reason, or undefined for a page that opens.
 */
function pageDisabled(sub: object): string | undefined {
  return 'disabled' in sub && typeof sub.disabled === 'string' ? sub.disabled : undefined
}

/** The three typed sub-blocks of `config.sources`. */
type SourcesGroup = 'embedding' | 'chunking' | 'retrieval' | 'figures'

/**
 * A text field on one of `config.sources`' sub-blocks.
 *
 * @returns The text input.
 */
function SourcesText({
  draft,
  edit,
  group,
  field,
  placeholder,
}: {
  draft: AppConfig
  edit: Edit
  group: SourcesGroup
  field: string
  placeholder?: string
}) {
  const block = draft.sources[group] as unknown as Record<string, string>
  return (
    <input
      type="text"
      className="settings-wide"
      value={block[field] ?? ''}
      placeholder={placeholder}
      onChange={(event) =>
        edit((next) => {
          ;(next.sources[group] as unknown as Record<string, string>)[field] = event.target.value
        })
      }
    />
  )
}

/**
 * The embedding model's token budget per passage (254 for MiniLM), fetched
 * when the modal opens: the cap on a chunking size measured in tokens. Null
 * while unknown — the model isn't loaded — and then nothing is capped here;
 * ingestion still lowers an oversized size to the real budget.
 */
const TokenLimit = createContext<number | null>(null)

/**
 * The chunking unit select. Switching to tokens lowers the size to what the
 * model reads (900 characters don't become an impossible 900 tokens), and
 * keeps the overlap below it.
 *
 * @param props       The control's inputs.
 * @param props.draft The settings draft.
 * @param props.edit  Applies a change to the draft.
 * @returns The select.
 */
function ChunkUnitSelect({ draft, edit }: { draft: AppConfig; edit: Edit }) {
  const maxTokens = useContext(TokenLimit)
  return (
    <select
      value={draft.sources.chunking.unit}
      onChange={(event) =>
        edit((next) => {
          next.sources.chunking = withUnit(
            next.sources.chunking,
            event.target.value as ChunkingUnit,
            maxTokens,
          )
        })
      }
    >
      {UNITS.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

/**
 * The chunking size: a whole number above 0, and measured in tokens no more
 * than the model reads.
 *
 * @param props       The control's inputs.
 * @param props.draft The settings draft.
 * @param props.edit  Applies a change to the draft.
 * @returns The number input.
 */
function ChunkSizeNumber({ draft, edit }: { draft: AppConfig; edit: Edit }) {
  const maxTokens = useContext(TokenLimit)
  const { unit, size } = draft.sources.chunking
  return (
    <NumberInput
      value={size}
      min={1}
      max={sizeLimit(unit, maxTokens)}
      step={1}
      onChange={(value) => {
        if (value === '') return
        edit((next) => {
          next.sources.chunking.size = fitSize(value, unit, maxTokens)
        })
      }}
    />
  )
}

/**
 * A number field on one of `config.sources`' sub-blocks. Unlike an agent
 * knob these have no code default to fall back to — the file always carries
 * a value — so clearing the field is refused rather than deleting anything.
 *
 * @returns The number input.
 */
function SourcesNumber({
  draft,
  edit,
  group,
  field,
  min,
  max,
}: {
  draft: AppConfig
  edit: Edit
  group: SourcesGroup
  field: string
  /** 1 for a `PositiveInt` field, 0 for `NonNegativeInt`. */
  min: number
  /** The field's upper bound, when it has one. */
  max?: number
}) {
  const block = draft.sources[group] as unknown as Record<string, number>
  return (
    <NumberInput
      value={block[field] ?? ''}
      min={min}
      max={max}
      onChange={(value) => {
        if (value === '') return
        edit((next) => {
          ;(next.sources[group] as unknown as Record<string, number>)[field] = value
        })
      }}
    />
  )
}

/**
 * One band-shape number, live only while `adaptive` is off.
 *
 * Disabled rather than hidden with adaptive on: the values still describe what
 * turning it off would do, and a row that vanishes mid-search is worse than one
 * that greys out.
 *
 * @returns The number input.
 */
function BandNumber({
  field,
  min,
  max,
  placeholder,
}: {
  field: 'clusterStart' | 'numberOfBands' | 'nodesPerBand'
  min: number
  max: number
  placeholder?: string
}) {
  const { values, edit } = useBrowserDraft()
  const shape = values.shape
  const value = shape[field]
  return (
    <input
      type="number"
      min={min}
      max={max}
      disabled={shape.adaptive}
      placeholder={placeholder}
      value={value ?? ''}
      onChange={(event) => {
        const raw = event.target.value
        // Cleared -> null is meaningful for clusterStart ("no start named",
        // i.e. keep the fixed span); the two counts fall back to their default.
        if (raw === '') {
          edit({
            shape: {
              ...shape,
              [field]: field === 'clusterStart' ? null : DEFAULT_SHAPE[field],
            },
          })
          return
        }
        const parsed = Number(raw)
        if (Number.isNaN(parsed)) return
        edit({
          shape: { ...shape, [field]: Math.max(min, Math.min(max, Math.round(parsed))) },
        })
      }}
    />
  )
}

/** Every editable row, in display order — the registry search + render share. */
const ROW_DEFS: RowDef[] = [
  {
    key: 'drop-cache',
    section: 'general',
    label: 'Cached data',
    hint: 'Graph snapshots, search results and paper details are cached for a day so repeat work is instant. Drop them when something is stale — a snapshot built under an older shape, or a search cached before a prompt changed — rather than waiting out the TTL.',
    control: () => <DropCacheButton />,
  },
  {
    key: 'default-provider',
    section: 'general',
    label: 'Default data source',
    hint: 'Which academic database builds a graph when none is chosen; the header dropdown overrides it per graph.',
    control: (draft, edit) => (
      <select
        value={draft.providers.default_provider}
        onChange={(event) =>
          edit((next) => {
            next.providers.default_provider = event.target.value as 's2' | 'openalex'
          })
        }
      >
        <option value="s2">Semantic Scholar</option>
        <option value="openalex">OpenAlex</option>
      </select>
    ),
  },
  {
    key: 'default-theme',
    section: 'general',
    label: 'Colour theme',
    hint: 'What a browser with no saved preference opens in. The header toggle overrides it and remembers the choice locally, so this is the default, not a lock.',
    control: (draft, edit) => (
      <select
        value={draft.ui.default_theme}
        onChange={(event) =>
          edit((next) => {
            next.ui.default_theme = event.target.value as 'dark' | 'light'
          })
        }
      >
        <option value="dark">Dark</option>
        <option value="light">Light</option>
      </select>
    ),
  },
  {
    key: 'skylab-kernel-server',
    section: 'skylab',
    label: 'Jupyter server',
    hint: 'Skylab works on a Jupyter server: your notes and notebooks live in its folder, and notebooks (and Nova’s code) run there. A Docker container here, or a machine of your own. It must allow hidden files (--ContentsManager.allow_hidden=True), where Skylab marks whose each folder is. Check asks the server before you save. With no address, Skylab is off.',
    control: (draft, edit) => (
      <KernelServerInput
        value={draft.skylab?.kernel_server ?? { url: '', token: '' }}
        onChange={(server) =>
          edit((next) => {
            next.skylab = { ...next.skylab, kernel_server: server }
          })
        }
      />
    ),
  },
  {
    key: 'cache-ttl',
    section: 'general',
    label: 'Graph cache lifetime',
    hint: 'Seconds a built graph snapshot is reused before rebuilding. Citation data changes slowly — a day keeps exploration instant.',
    control: (draft, edit) => (
      <NumberInput
        value={draft.graph.cache_ttl}
        min={0}
        onChange={(value) =>
          edit((next) => {
            next.graph.cache_ttl = value === '' ? 0 : value
          })
        }
      />
    ),
  },
  {
    key: 'adaptive',
    section: 'graph',
    page: 'citation',
    tour: 'settings-adaptive',
    group: 'Sizing',
    label: 'Size graphs automatically',
    hint: 'On, the app picks how many most-cited citers to ship and how far back the per-year recent-citer queries reach, per seed. Off, it ships everything it can and you set those yourself — and the filter chips gain count sliders to trim what you see. Kept in this browser, not the config file.',
    control: () => <AdaptiveToggle />,
  },
  {
    key: 'cluster-start',
    section: 'graph',
    page: 'citation',
    group: 'Recent years',
    label: 'Cluster start year',
    hint: 'Earliest year to run a per-year citer query for. These queries are what puts a paper too new to have out-cited anything on the graph at all. Blank falls back to the count below. Only used while automatic sizing is off.',
    control: () => (
      <BandNumber field="clusterStart" min={1800} max={CURRENT_YEAR} placeholder="auto" />
    ),
  },
  {
    key: 'number-of-bands',
    section: 'graph',
    page: 'citation',
    group: 'Recent years',
    label: 'Number of years',
    hint: 'How many one-year queries to run below the most-cited cutoff, when no cluster start year is set.',
    control: () => <BandNumber field="numberOfBands" min={1} max={MAX_BANDS} />,
  },
  {
    key: 'nodes-per-band',
    section: 'graph',
    page: 'citation',
    group: 'Recent years',
    label: 'Papers per year',
    hint: 'Top-N most-cited papers each one-year query keeps. Capped at 200 — a single provider query can return no more.',
    control: () => <BandNumber field="nodesPerBand" min={1} max={MAX_PER_BAND} />,
  },
  {
    // The Knowledge Graph's first setting (v9.50.0, Patrick: "finally!").
    key: 'knowledge-auto-tutor',
    section: 'graph',
    page: 'knowledge',
    tour: 'settings-auto-tutor',
    label: 'Write lessons as items arrive',
    hint: 'On, the tutor writes the lesson of every new item on the course as soon as it appears, in teaching order, so it’s ready when you click. Off, a lesson is written only when you ask for it, or go on to it with Next lesson. Items you’ve checked off as known are skipped. A course shown by its contents has every section written, a hundred or more for a book. Each lesson is a call to your model, so it’s off by default. Kept in this browser, not the config file.',
    control: () => <AutoTutorToggle />,
  },
  {
    key: 'knowledge-auto-tutor-at-once',
    section: 'graph',
    page: 'knowledge',
    label: 'Lessons at once',
    hint: `How many lessons are written at the same time, 1 to ${AT_ONCE_MAX} (${AUTO_AT_ONCE} by default): when you rewrite several together, and as items arrive with the switch above on. A lesson you open and ask for always starts right away. Higher gets through them sooner; each lesson also searches papers and the web for its images, so a keyless Semantic Scholar or a local model may slow down or refuse past a few.`,
    control: () => <AutoTutorAtOnce />,
  },
  {
    // Not a data provider (Patrick, 2026-12-29): no papers come from it.
    key: 'youtube-key',
    section: 'graph',
    page: 'knowledge',
    label: 'YouTube API key',
    hint: 'Optional. With one, a lesson ends with up to two YouTube videos that teach its idea, picked by the tutor from a real search; without one, lessons have no videos.',
    where: <YouTubeKeyHint />,
    control: (draft, edit) => (
      <SecretInput
        value={draft.providers.youtube?.api_key ?? ''}
        onChange={(value) =>
          edit((next) => {
            next.providers.youtube = { api_key: value }
          })
        }
      />
    ),
  },
  {
    // Memory's own switch (2026-12-30, renamed from "What You Know"
    // 2026-12-31): off, no answer's prompt carries the shared list and
    // Nova stops adding to it from chat.
    key: 'known-enabled',
    section: 'graph',
    page: 'knowledge',
    label: 'Memory',
    hint: 'Whether Nova reads the shared Memory list to shape its explanations, and adds to it when you tell it something in chat. Off, the page and a course’s check-offs still sync to it — this only stops Nova from reading or writing it. On by default. Applies live.',
    control: (draft, edit) => (
      <Switch
        checked={draft.known?.enabled ?? true}
        label="Nova reads and adds to Memory"
        onChange={(enabled) =>
          edit((next) => {
            next.known = { ...next.known, enabled }
          })
        }
      />
    ),
  },
  {
    key: 'frontier-related-from',
    section: 'frontier',
    label: 'Related papers from the newest citers',
    hint: `How many of the window’s newest citers Frontier asks Semantic Scholar for related papers, 0 to ${RELATED_FROM_MAX} (${RELATED_FROM} by default, a page of the table). Each is one request, so a higher number finds more related work but loads slower, and may hit the rate limit without a Semantic Scholar key. 0 turns related papers off. OpenAlex has none yet. Kept in this browser, not the config file.`,
    control: () => <FrontierRelatedFrom />,
  },
  {
    key: 's2-key',
    section: 'providers',
    tour: 'settings-s2-key',
    group: 'Semantic Scholar',
    label: 'API key',
    hint: 'Optional — keyless works, just rate-limited harder.',
    where: <S2KeyHint />,
    control: (draft, edit) => (
      <SecretInput
        value={draft.providers.s2.api_key}
        onChange={(value) =>
          edit((next) => {
            next.providers.s2.api_key = value
          })
        }
      />
    ),
  },
  {
    key: 's2-interval',
    section: 'providers',
    group: 'Semantic Scholar',
    label: 'Request interval',
    hint: 'Seconds between S2 requests (even keyed callers get ~1 req/s).',
    control: (draft, edit) => (
      <NumberInput
        value={draft.providers.s2.min_interval}
        min={0}
        step={0.1}
        onChange={(value) =>
          edit((next) => {
            next.providers.s2.min_interval = value === '' ? 0 : value
          })
        }
      />
    ),
  },
  {
    key: 'corpus-path',
    section: 'providers',
    group: 'Semantic Scholar',
    label: 'Citations corpus',
    hint: 'Root directory of the offline S2 citations corpus (shards, Parquet, and the CURRENT pointer). Empty = corpus off — the live S2 citation endpoint serves instead.',
    control: (draft, edit) => (
      <input
        type="text"
        className="settings-wide"
        placeholder="(not configured)"
        value={draft.storage.s2_corpus ?? ''}
        onChange={(event) =>
          edit((next) => {
            next.storage.s2_corpus = event.target.value.trim() || null
          })
        }
      />
    ),
  },
  {
    key: 'openalex-key',
    section: 'providers',
    group: 'OpenAlex',
    label: 'API key',
    hint: 'Optional — keyless works, with a smaller daily cap.',
    where: <OpenAlexKeyHint />,
    control: (draft, edit) => (
      <SecretInput
        value={draft.providers.openalex.api_key}
        onChange={(value) =>
          edit((next) => {
            next.providers.openalex.api_key = value
          })
        }
      />
    ),
  },
  {
    key: 'openalex-mailto',
    section: 'providers',
    group: 'OpenAlex',
    label: 'Polite-pool email',
    hint: "Joins OpenAlex's faster polite pool, even keyless.",
    control: (draft, edit) => (
      <input
        type="text"
        className="settings-wide"
        value={draft.providers.openalex.mailto}
        onChange={(event) =>
          edit((next) => {
            next.providers.openalex.mailto = event.target.value
          })
        }
      />
    ),
  },
  {
    key: 'anthropic-key',
    section: 'agents',
    page: 'providers',
    group: 'Anthropic',
    label: 'API key',
    hint: 'From console.anthropic.com. Used by every agent on an anthropic:* model, and billed per lecture and per question.',
    control: (draft, edit) => (
      <VendorField draft={draft} edit={edit} vendor="anthropic" field="api_key" />
    ),
  },
  {
    key: 'anthropic-apply',
    section: 'agents',
    page: 'providers',
    group: 'Anthropic',
    label: 'Apply Default Models',
    bare: true,
    tour: 'settings-vendor-apply',
    control: (draft, edit, models, goToPage) => (
      <VendorApply
        draft={draft}
        edit={edit}
        vendor="anthropic"
        models={models}
        goToPage={goToPage}
      />
    ),
  },
  {
    key: 'openai-key',
    section: 'agents',
    page: 'providers',
    group: 'OpenAI',
    label: 'API key',
    hint: 'From platform.openai.com/api-keys.',
    control: (draft, edit) => (
      <VendorField draft={draft} edit={edit} vendor="openai" field="api_key" />
    ),
  },
  {
    key: 'openai-apply',
    section: 'agents',
    page: 'providers',
    group: 'OpenAI',
    label: 'Apply Default Models',
    bare: true,
    control: (draft, edit, models, goToPage) => (
      <VendorApply draft={draft} edit={edit} vendor="openai" models={models} goToPage={goToPage} />
    ),
  },
  {
    key: 'google-key',
    section: 'agents',
    page: 'providers',
    group: 'Google',
    label: 'API key',
    hint: 'From aistudio.google.com/apikey. The free tier is quota-limited but costs nothing, making this one of the two ways to run Nova for free.',
    control: (draft, edit) => (
      <VendorField draft={draft} edit={edit} vendor="google" field="api_key" />
    ),
  },
  {
    key: 'google-apply',
    section: 'agents',
    page: 'providers',
    group: 'Google',
    label: 'Apply Default Models',
    bare: true,
    control: (draft, edit, models, goToPage) => (
      <VendorApply draft={draft} edit={edit} vendor="google" models={models} goToPage={goToPage} />
    ),
  },
  {
    key: 'ollama-base-url',
    section: 'agents',
    page: 'providers',
    group: 'Ollama',
    label: 'Server URL',
    hint: 'Normally http://localhost:11434/v1 — keep the /v1. No key, no signup, and nothing leaves this machine. Local models cannot search the web, so the web scout goes quiet rather than inventing sources.',
    control: (draft, edit) => (
      <VendorField draft={draft} edit={edit} vendor="ollama" field="base_url" />
    ),
  },
  {
    key: 'ollama-apply',
    section: 'agents',
    page: 'providers',
    group: 'Ollama',
    label: 'Apply Default Models',
    bare: true,
    control: (draft, edit, models, goToPage) => (
      <VendorApply draft={draft} edit={edit} vendor="ollama" models={models} goToPage={goToPage} />
    ),
  },
  {
    key: 'summarizer-model',
    section: 'agents',
    page: 'agents',
    group: 'Summarizer',
    label: 'Model',
    hint: 'The LLM that drives this agent. A small, fast model does the job.',
    control: (draft, edit, models) => (
      <ModelInput draft={draft} edit={edit} agentId="summarizer" models={models} />
    ),
  },
  {
    key: 'summarizer-words',
    section: 'agents',
    page: 'agents',
    group: 'Summarizer',
    label: 'Summary length',
    hint: 'Roughly how long a full summary runs, in words (100–1500), such as a section’s in the Knowledge Graph. A short text gets a shorter one, and a TL;DR is always one sentence. Summaries already written stay as they are. Empty = the code default.',
    control: (draft, edit) => (
      <ExtrasNumber
        draft={draft}
        edit={edit}
        agentId="summarizer"
        extrasKey="summary_words"
        fallback={800}
        min={100}
        max={1500}
      />
    ),
  },
  {
    key: 'summarizer-figures',
    section: 'agents',
    page: 'agents',
    group: 'Summarizer',
    label: 'Figures per summary',
    hint: 'The most figures a full summary shows (up to 6), only ever ones from the text it summarizes. A TL;DR has none. 0 = no figures. Empty = the code default.',
    control: (draft, edit) => (
      <ExtrasNumber
        draft={draft}
        edit={edit}
        agentId="summarizer"
        extrasKey="figures"
        fallback={3}
        min={0}
        max={6}
      />
    ),
  },
  {
    key: 'lecturer-model',
    section: 'agents',
    page: 'agents',
    group: 'Lecturer',
    label: 'Model',
    hint: 'The LLM that drives this agent. This is where model quality shows most — a lecture is long and has to hold a story together.',
    tour: 'settings-agent-model',
    control: (draft, edit, models) => (
      <ModelInput draft={draft} edit={edit} agentId="lecturer" models={models} />
    ),
  },
  {
    key: 'lecturer-beats',
    section: 'agents',
    page: 'agents',
    group: 'Lecturer',
    label: 'Lecture length',
    hint: 'Minimum and maximum lecture beats. Raising the upper end makes lectures longer and slower to write. ↺ goes back to the default (7–12 beats).',
    control: (draft, edit) => (
      <ExtrasRange
        draft={draft}
        edit={edit}
        agentId="lecturer"
        floor={{ key: 'min_beats', fallback: 7 }}
        cap={{ key: 'max_beats', fallback: 12 }}
        min={1}
        max={Math.max(
          30,
          draft.llm.agents.find((agent) => agent.id === 'lecturer')?.extras?.max_beats ?? 12,
        )}
        labels={{ floor: 'Minimum lecture beats', cap: 'Maximum lecture beats' }}
        readout={(low, high) => (low === high ? `${high} beats` : `${low} – ${high} beats`)}
      />
    ),
  },
  {
    key: 'researcher-model',
    section: 'agents',
    page: 'agents',
    group: 'Researcher',
    label: 'Model',
    hint: 'The LLM that drives this agent. The other place model quality shows: it has to plan, judge sources, and stay grounded across many tool calls.',
    control: (draft, edit, models) => (
      <ModelInput draft={draft} edit={edit} agentId="researcher" models={models} />
    ),
  },
  {
    key: 'researcher-max-steps',
    section: 'agents',
    page: 'agents',
    group: 'Researcher',
    label: 'Step budget',
    hint: 'Total tool calls per question — the hard stop on a research run. Empty = the code default.',
    control: (draft, edit) => (
      <ExtrasNumber
        draft={draft}
        edit={edit}
        agentId="researcher"
        extrasKey="max_steps"
        fallback={12}
      />
    ),
  },
  {
    key: 'researcher-full-reads',
    section: 'agents',
    page: 'agents',
    group: 'Researcher',
    label: 'Full-text reads',
    hint: 'Whole-paper reads per question (the priciest tokens).',
    control: (draft, edit) => (
      <ExtrasNumber
        draft={draft}
        edit={edit}
        agentId="researcher"
        extrasKey="full_reads"
        fallback={4}
        min={0}
      />
    ),
  },
  {
    key: 'researcher-hops',
    section: 'agents',
    page: 'agents',
    group: 'Researcher',
    label: 'Graph hops',
    hint: 'expand_node calls per question — bounds how far the graph grows per answer.',
    control: (draft, edit) => (
      <ExtrasNumber
        draft={draft}
        edit={edit}
        agentId="researcher"
        extrasKey="hops"
        fallback={5}
        min={0}
      />
    ),
  },
  {
    key: 'researcher-searches',
    section: 'agents',
    page: 'agents',
    group: 'Researcher',
    label: 'Topic searches',
    hint: 'find_papers calls per question — bounds off-graph reach.',
    control: (draft, edit) => (
      <ExtrasNumber
        draft={draft}
        edit={edit}
        agentId="researcher"
        extrasKey="searches"
        fallback={3}
        min={0}
      />
    ),
  },
  {
    key: 'researcher-figures',
    section: 'agents',
    page: 'agents',
    group: 'Researcher',
    label: 'Inline figures',
    hint: 'show_source_figure calls per answer.',
    control: (draft, edit) => (
      <ExtrasNumber
        draft={draft}
        edit={edit}
        agentId="researcher"
        extrasKey="figures"
        fallback={3}
        min={0}
      />
    ),
  },
  {
    key: 'paper-scout-model',
    section: 'agents',
    page: 'agents',
    group: 'Paper scout',
    label: 'Model',
    hint: 'The LLM that drives this agent. A small, fast model earns its keep here.',
    control: (draft, edit, models) => (
      <ModelInput draft={draft} edit={edit} agentId="paper_scout" models={models} />
    ),
  },
  {
    key: 'paper-scout-searches',
    section: 'agents',
    page: 'agents',
    group: 'Paper scout',
    label: 'Searches per run',
    hint: 'Queries one scouting run may issue before it must report. Empty = the code default.',
    control: (draft, edit) => (
      <ExtrasNumber
        draft={draft}
        edit={edit}
        agentId="paper_scout"
        extrasKey="searches"
        fallback={4}
      />
    ),
  },
  {
    key: 'paper-scout-search-limit',
    section: 'agents',
    page: 'agents',
    group: 'Paper scout',
    label: 'Hits per query',
    hint: 'How many results each query fetches. Empty = the code default.',
    control: (draft, edit) => (
      <ExtrasNumber
        draft={draft}
        edit={edit}
        agentId="paper_scout"
        extrasKey="search_limit"
        fallback={8}
      />
    ),
  },
  {
    key: 'web-scout-model',
    section: 'agents',
    page: 'agents',
    group: 'Web scout',
    label: 'Model',
    hint: 'The LLM that drives this agent. The one agent a local Ollama model cannot run — it goes quiet rather than inventing sources — so keep this on a cloud vendor for web grounding.',
    control: (draft, edit, models) => (
      <ModelInput draft={draft} edit={edit} agentId="web_scout" models={models} />
    ),
  },
  {
    key: 'web-scout-max-uses',
    section: 'agents',
    page: 'agents',
    group: 'Web scout',
    label: 'Searches per run',
    hint: 'Web searches one run may make, enforced provider-side. Empty = the code default.',
    control: (draft, edit) => (
      <ExtrasNumber
        draft={draft}
        edit={edit}
        agentId="web_scout"
        extrasKey="max_uses"
        fallback={4}
      />
    ),
  },
  {
    key: 'web-scout-news-searches',
    section: 'agents',
    page: 'agents',
    group: 'Web scout',
    label: 'Searches for Frontier news',
    hint: 'Web searches one Find news run may make on the Frontier card, enforced provider-side. Its own budget, so news can dig further without slowing Nova’s answers. Empty = the code default.',
    control: (draft, edit) => (
      <ExtrasNumber
        draft={draft}
        edit={edit}
        agentId="web_scout"
        extrasKey="news_searches"
        fallback={4}
      />
    ),
  },
  {
    key: 'figure-scout-model',
    section: 'agents',
    page: 'agents',
    group: 'Figure scout',
    label: 'Model',
    hint: 'The LLM that looks at pages, when Library ▸ Figures finds them with a vision model. It must be able to read images. Haiku is as good at this as the bigger Claude models and costs far less. Pages already scanned keep their figures.',
    control: (draft, edit, models) => (
      <ModelInput draft={draft} edit={edit} agentId="figure_scout" models={models} />
    ),
  },
  {
    key: 'tutor-model',
    section: 'agents',
    page: 'agents',
    group: 'Tutor',
    label: 'Model',
    hint: 'The LLM that drives this agent. Teaching quality shows here, so choose a capable model on the same tier as the lecturer.',
    control: (draft, edit, models) => (
      <ModelInput draft={draft} edit={edit} agentId="tutor" models={models} />
    ),
  },
  {
    key: 'tutor-children',
    section: 'agents',
    page: 'agents',
    group: 'Tutor',
    label: 'Concepts per breakdown',
    hint: 'The most concepts one breakdown may list (up to 12). The tutor lists fewer when fewer are really needed; wider trees make a longer course. A breakdown by contents isn’t held to it: every chapter and section shows, however many. Empty = the code default.',
    control: (draft, edit) => (
      <ExtrasNumber draft={draft} edit={edit} agentId="tutor" extrasKey="children" fallback={6} />
    ),
  },
  {
    key: 'tutor-lesson-words',
    section: 'agents',
    page: 'agents',
    group: 'Tutor',
    label: 'Lesson length',
    hint: 'Roughly how long a lesson runs, in words (100–1500). Longer lessons cost more and take longer to write. Lessons already written stay as they are; new ones use the new length. Empty = the code default.',
    control: (draft, edit) => (
      <ExtrasNumber
        draft={draft}
        edit={edit}
        agentId="tutor"
        extrasKey="lesson_words"
        fallback={350}
        min={100}
        max={1500}
      />
    ),
  },
  {
    key: 'tutor-images',
    section: 'agents',
    page: 'agents',
    group: 'Tutor',
    label: 'Images per lesson',
    hint: 'The fewest and most images a lesson shows (up to 6), which the tutor finds in your library, papers and the web while it writes, each credited and described. A lesson with fewer than the fewest is sent back to find and place more, unless nothing it finds shows the idea, since a wrong picture is worse than none; each extra image can mean another search, so a higher floor makes lessons slower. Fewest at 0 = the tutor decides; most at 0 = no lesson images (every lesson a quick response). Choosing them needs a model that can see images; web images need one with web search. ↺ goes back to the default.',
    control: (draft, edit) => (
      <ExtrasRange
        draft={draft}
        edit={edit}
        agentId="tutor"
        floor={{ key: 'min_images', fallback: 2 }}
        cap={{ key: 'images', fallback: 3 }}
        min={0}
        max={6}
        labels={{ floor: 'Fewest images per lesson', cap: 'Most images per lesson' }}
        readout={(low, high) =>
          high === 0 ? 'Off' : low === high ? `${high}` : `${low} – ${high}`
        }
      />
    ),
  },
  {
    key: 'tutor-image-searches',
    section: 'agents',
    page: 'agents',
    group: 'Tutor',
    label: 'Image searches per lesson',
    hint: 'How many times the tutor may search for images while writing one lesson (up to 8), like the researcher’s search limits. Each search looks in your library, papers and the web at once; more searches find more images but cost more and take longer. Empty = the code default.',
    control: (draft, edit) => (
      <ExtrasNumber
        draft={draft}
        edit={edit}
        agentId="tutor"
        extrasKey="image_searches"
        fallback={4}
      />
    ),
  },
  {
    key: 'ranker-model',
    section: 'agents',
    page: 'agents',
    group: 'Ranker',
    label: 'Model',
    hint: 'The LLM that ranks a Knowledge Graph’s concepts from foundational to advanced, for the Pyramid’s rows and Next lesson. One short call after each breakdown, while you watch, so choose a quick model: one that thinks at length can take a minute or more. Not set up, the rows follow the links alone.',
    control: (draft, edit, models) => (
      <ModelInput draft={draft} edit={edit} agentId="ranker" models={models} />
    ),
  },
  {
    key: 'visualizer-model',
    section: 'agents',
    page: 'agents',
    group: 'Visualizer',
    label: 'Model',
    hint: 'The LLM that drives this agent. Each draft, change or repair is a whole module, the course’s costliest call, and it must compile and pass the sandbox’s checks: a strong coding model draws the most reliable visuals. It started on the tutor’s model.',
    control: (draft, edit, models) => (
      <ModelInput draft={draft} edit={edit} agentId="visualizer" models={models} />
    ),
  },
  {
    key: 'briefer-model',
    section: 'agents',
    page: 'agents',
    group: 'Briefer',
    label: 'Model',
    hint: 'The LLM that writes every briefing. On Frontier and Criticisms it runs when you ask. For Lookout it runs unattended after each check, up to three short calls per exploration and one for the week, so an expensive model adds up there.',
    control: (draft, edit, models) => (
      <ModelInput draft={draft} edit={edit} agentId="briefer" models={models} />
    ),
  },
  {
    key: 'sentinel-model',
    section: 'agents',
    page: 'agents',
    group: 'Sentinel',
    label: 'Model',
    hint: 'The LLM that picks, from what’s new around your recent explorations, the few papers that matter, with a line on why. One call per exploration per check, unattended, so a cheap model does well; it started on the summarizer’s. Not set up, Sentinel still lists what it finds, ranked without its picks.',
    control: (draft, edit, models) => (
      <ModelInput draft={draft} edit={edit} agentId="sentinel" models={models} />
    ),
  },
  {
    key: 'lookout-model',
    section: 'lookout',
    label: 'Model',
    hint: 'The model that picks the papers. It’s Sentinel’s, set with every other agent’s in Agents ▸ Agent Settings.',
    control: (draft, _edit, _models, _goToPage, goToAgent) => (
      <AgentModelLink draft={draft} agentId="sentinel" name="Sentinel" goToAgent={goToAgent} />
    ),
  },
  {
    key: 'lookout-briefing-model',
    section: 'lookout',
    label: 'Briefing model',
    hint: 'The model that writes up each check. It’s the Briefer’s, which also writes Frontier’s and Criticisms’ briefings, set in Agents ▸ Agent Settings.',
    control: (draft, _edit, _models, _goToPage, goToAgent) => (
      <AgentModelLink draft={draft} agentId="briefer" name="Briefer" goToAgent={goToAgent} />
    ),
  },
  {
    key: 'lookout-every-days',
    section: 'lookout',
    label: 'Check automatically',
    hint: 'How often Lookout looks for new papers on its own, while the app is running; a check that came due while it was closed runs soon after you start it. A first check of an exploration looks back one period. Off = only when you press Check now.',
    control: (draft, edit) => (
      <select
        value={String(draft.lookout?.every_days ?? 7)}
        onChange={(event) =>
          edit((next) => {
            next.lookout = { ...next.lookout, every_days: Number(event.target.value) }
          })
        }
      >
        <option value="0">Off</option>
        <option value="1">Daily</option>
        <option value="7">Weekly</option>
        <option value="14">Every two weeks</option>
      </select>
    ),
  },
  {
    key: 'lookout-sound',
    section: 'lookout',
    label: 'Sound',
    hint: 'A soft chime when a check keeps new papers for you, as the corner notice shows. Turning it on plays it once, so you know what it sounds like.',
    control: (draft, edit) => (
      <Switch
        checked={draft.lookout?.sound ?? false}
        label="Chime for new papers"
        onChange={(on) => {
          if (on) chime()
          edit((next) => {
            next.lookout = { ...next.lookout, sound: on }
          })
        }}
      />
    ),
  },
  {
    key: 'lookout-recent-days',
    section: 'lookout',
    label: 'Watch explorations opened in the last',
    hint: 'How many days back an exploration counts as recent (up to 365): Lookout watches every exploration you’ve opened in that time, and an older one drops out until you open it again. Pinning anything (📌 in the rail’s ⋮ menus) narrows the watch to just the pins, however old. Empty = 30.',
    control: (draft, edit) => (
      <LookoutNumber draft={draft} edit={edit} field="recent_days" fallback={30} max={365} />
    ),
  },
  {
    key: 'lookout-picks',
    section: 'lookout',
    label: 'Papers kept per exploration',
    hint: 'The most new papers one check keeps for an exploration (up to 10), the ones that matter most to it. Empty = 5.',
    control: (draft, edit) => (
      <LookoutNumber draft={draft} edit={edit} field="picks" fallback={5} max={10} />
    ),
  },
  {
    key: 'lookout-related-from',
    section: 'lookout',
    label: 'Related papers from',
    hint: 'For each paper Lookout watches, how many of its newest citers to ask Semantic Scholar for related papers, as Frontier does (0 to 20; 0 for citers only). Each is a provider call, and a check runs over every paper in every watched exploration, so it stays lower than Frontier’s. Empty = 5.',
    control: (draft, edit) => (
      <LookoutNumber draft={draft} edit={edit} field="related_from" fallback={5} min={0} max={20} />
    ),
  },
  {
    key: 'sources-enabled',
    section: 'sources',
    page: 'general',
    label: 'Semantic search',
    hint: 'The master switch for searching your library by meaning. Off, the local embedding model is never loaded and nothing new can be added; what’s already in your library is searched by exact words only. Applies live.',
    tour: 'settings-sources-enabled',
    control: (draft, edit) => (
      <Switch
        checked={draft.sources.semantic_enabled}
        label="Semantic search over your library"
        onChange={(enabled) =>
          edit((next) => {
            next.sources.semantic_enabled = enabled
          })
        }
      />
    ),
  },
  {
    key: 'embedding-model',
    section: 'sources',
    page: 'embedding',
    label: 'Model',
    hint: 'The sentence-transformers model that embeds your library, downloaded once and run locally. Pick a suggested one, search Hugging Face, or type a model id. Changing it means re-embedding your library — its stored vectors were made by the old model — which the Library offers to do; until then, search there goes by keywords only.',
    control: (draft, edit) => (
      <EmbeddingModelPicker
        value={draft.sources.embedding.model}
        onPick={(model, queryPrefix) =>
          edit((next) => {
            next.sources.embedding.model = model
            next.sources.embedding.query_prefix = queryPrefix
          })
        }
      />
    ),
  },
  {
    key: 'embedding-query-prefix',
    section: 'sources',
    page: 'embedding',
    label: 'Query prefix',
    hint: "Text put in front of search queries only, never stored passages. Picking a suggested model fills it in; choosing any other model empties it. Asymmetric-retrieval models (bge) want an instruction here — check the model's card; MiniLM wants it empty. Models that also want their passages prefixed (e5) aren't supported.",
    control: (draft, edit) => (
      <SourcesText draft={draft} edit={edit} group="embedding" field="query_prefix" />
    ),
  },
  {
    key: 'embedding-device',
    section: 'sources',
    page: 'embedding',
    label: 'Device',
    hint: "'auto' lets sentence-transformers pick the best available — CUDA, Apple's mps, else CPU. Set a torch device ('cpu', 'cuda:1', 'mps') to override; one that will not load falls back to CPU rather than breaking search.",
    control: (draft, edit) => (
      <SourcesText draft={draft} edit={edit} group="embedding" field="device" placeholder="auto" />
    ),
  },
  {
    key: 'chunking-strategy',
    section: 'sources',
    page: 'chunking',
    label: 'Strategy',
    hint: `Where passage boundaries fall, for new uploads. ${STRATEGIES.map((option) => `${option.label}: ${option.hint}`).join(' ')} A source already in your library keeps its own until you re-chunk it from the Library.`,
    control: (draft, edit) => (
      <select
        value={draft.sources.chunking.strategy}
        onChange={(event) =>
          edit((next) => {
            next.sources.chunking.strategy = event.target.value as ChunkingStrategy
          })
        }
      >
        {STRATEGIES.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    ),
  },
  {
    key: 'chunking-unit',
    section: 'sources',
    page: 'chunking',
    label: 'Measure in',
    hint: "What the passage size and overlap count. Tokens are the embedding model's own word-pieces, so no passage can run past what it reads: the size stops at the model's limit (254 for MiniLM), and switching to tokens lowers a bigger size to it. Characters only approximate that limit.",
    control: (draft, edit) => <ChunkUnitSelect draft={draft} edit={edit} />,
  },
  {
    key: 'chunking-size',
    section: 'sources',
    page: 'chunking',
    label: 'Passage size',
    hint: "How long each embedded passage is, in the unit above — a whole number, at least 1. Bigger passages carry more context but must fit the model — MiniLM reads 254 tokens (about 1,000 characters), and anything beyond is embedded into nothing, i.e. unsearchable. In tokens the size can't go past that limit; in characters it can, so around 900 fits. Around 200 tokens is a good start.",
    control: (draft, edit) => <ChunkSizeNumber draft={draft} edit={edit} />,
  },
  {
    key: 'chunking-overlap',
    section: 'sources',
    page: 'chunking',
    label: 'Overlap',
    hint: "How much of a passage's end is repeated at the start of the next, in the unit above, so a sentence straddling a boundary stays findable from either side. Whole words, sentences or paragraphs are carried, never part of one. Must be smaller than the passage size.",
    control: (draft, edit) => (
      <SourcesNumber draft={draft} edit={edit} group="chunking" field="overlap" min={0} />
    ),
  },
  {
    key: 'figures-finder',
    section: 'sources',
    page: 'figures',
    label: 'Find figures with',
    hint: 'How figures are found in your PDFs, for Nova and lessons to show. A vision model looks at each page like a reader and boxes every figure, diagram, table and algorithm, captioned or not, trimmed tight to the figure itself; it shows the model the pages it scans and costs a little per page (about $0.001 with Haiku). Layout rules are free and local, but find only captioned figures and can take in nearby text. Without a working model, layout rules are used.',
    control: (draft, edit) => (
      <select
        value={draft.sources.figures.finder}
        onChange={(event) =>
          edit((next) => {
            next.sources.figures.finder = event.target.value as FigureSettings['finder']
          })
        }
      >
        <option value="vision">Vision model</option>
        <option value="layout">Layout rules</option>
      </select>
    ),
  },
  {
    key: 'figures-model',
    section: 'sources',
    page: 'figures',
    label: 'Model',
    hint: 'The vision model that looks at pages. It’s Figure scout’s, set with every other agent’s in Agents ▸ Agent Settings.',
    control: (draft, _edit, _models, _goToPage, goToAgent) => (
      <AgentModelLink
        draft={draft}
        agentId="figure_scout"
        name="Figure scout"
        goToAgent={goToAgent}
      />
    ),
  },
  {
    key: 'figures-scan',
    section: 'sources',
    page: 'figures',
    label: 'When to scan',
    hint: 'Page by page scans a page the first time a figure on it is asked for, so you pay only for pages that are used; the first figure from a page takes a few seconds. Whole book scans every page in the background after a PDF is added (a 500-page book is about $0.50 with Haiku), for books added from now on. Pages already scanned are kept either way.',
    control: (draft, edit) => (
      <select
        value={draft.sources.figures.scan}
        onChange={(event) =>
          edit((next) => {
            next.sources.figures.scan = event.target.value as FigureSettings['scan']
          })
        }
      >
        <option value="lazy">Page by page, when needed</option>
        <option value="upload">Whole book, after upload</option>
      </select>
    ),
  },
  {
    key: 'figures-neighbor-pages',
    section: 'sources',
    page: 'figures',
    label: 'Pages around',
    hint: 'Pages scanned on each side of the one asked for (0–5), at the same time. A figure is often set a page after the text about it, and Nova is shown the figures on these pages when the one it asked for has none.',
    control: (draft, edit) => (
      <SourcesNumber
        draft={draft}
        edit={edit}
        group="figures"
        field="neighbor_pages"
        min={0}
        max={5}
      />
    ),
  },
  {
    key: 'retrieval-search-k',
    section: 'sources',
    page: 'retrieval',
    label: 'Passages per search',
    hint: "How many passages one search of the library returns — to Nova's search_sources tool during research, and to every other search of your library. More is more grounding and a longer prompt.",
    tour: 'settings-search-k',
    control: (draft, edit) => (
      <SourcesNumber draft={draft} edit={edit} group="retrieval" field="search_k" min={1} />
    ),
  },
  {
    key: 'retrieval-chat-k',
    section: 'sources',
    page: 'retrieval',
    label: 'Passages for a library-only answer',
    hint: 'Retrieved when a question is answered from your library alone, with no graph — higher than a search, because these passages are the only grounding the answer gets.',
    control: (draft, edit) => (
      <SourcesNumber draft={draft} edit={edit} group="retrieval" field="chat_k" min={1} />
    ),
  },
  {
    key: 'retrieval-hybrid',
    section: 'sources',
    page: 'retrieval',
    label: 'Hybrid ranking',
    hint: 'Fuse the semantic ranking with an exact-words one (BM25), so proper nouns and rare terms the embedder blurs together still surface. Off is pure vector search.',
    control: (draft, edit) => (
      <Switch
        checked={draft.sources.retrieval.hybrid}
        label="Hybrid ranking"
        onChange={(hybrid) =>
          edit((next) => {
            next.sources.retrieval.hybrid = hybrid
          })
        }
      />
    ),
  },
  {
    key: 'retrieval-rrf-k',
    section: 'sources',
    page: 'retrieval',
    label: 'Rank fusion constant',
    hint: 'The damping constant in Reciprocal Rank Fusion, which merges the two rankings when hybrid is on. 60 is the value from the RRF paper; there is rarely a reason to move it.',
    control: (draft, edit) => (
      <SourcesNumber draft={draft} edit={edit} group="retrieval" field="rrf_k" min={1} />
    ),
  },
]

/** The config-file row's search text — it lives in General and renders
 *  custom (a path field + native picker), not through ROW_DEFS. */
const FILE_ROW_TEXT = 'Config file location choose file explorer finder json'

/**
 * Render the settings modal.
 *
 * @param props Component props.
 * @param props.open Whether it's open.
 * @param props.onClose Close it.
 * @param props.at The section to open at (v10.0.0: the rail Library's
 *        re-embed link opens the Library's); none keeps where it was.
 * @returns The modal, or null while closed.
 */
export default function SettingsModal({
  open,
  onClose,
  at,
}: {
  open: boolean
  onClose: () => void
  at?: SectionId
}) {
  const [payload, setPayload] = useState<SettingsPayload | null>(null)
  const [draft, setDraft] = useState<AppConfig | null>(null)
  const [section, setSection] = useState<SectionId>('general')
  const [filter, setFilter] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [errorFields, setErrorFields] = useState<SettingsFieldError[]>([])
  const [saving, setSaving] = useState(false)
  const [locationDraft, setLocationDraft] = useState('')
  // The browser rows' edits, waiting for Save (2026-12-28): only what was
  // touched, read over the saved values, so a store changed elsewhere shows.
  const savedBrowser = useSavedBrowserSettings()
  const [browserEdits, setBrowserEdits] = useState<Partial<BrowserSettings>>({})
  const [models, setModels] = useState<AgentModels>({
    models: {},
    vendors: [],
    known: [],
    defaults: {},
    prices: {},
  })
  // What a control had to say as it moved the modal on, until the next save,
  // discard or opening.
  const [note, setNote] = useState('')
  // '' is the section's own landing page. A section with sub-pages opens
  // there rather than dropping you into an arbitrary first child.
  const [page, setPage] = useState<PageId | ''>('')
  const [agentTab, setAgentTab] = useState('Summarizer')
  const agentTabsId = useId()
  // The settings tour: auto-runs once ever on the first open (its own
  // seen-flag, like the app's two phases), then only from the ? button.
  const [tourOpen, setTourOpen] = useState(false)
  // Which group headings the reader has folded away. Tracked as the negative
  // so everything is open on arrival: folding is for tidying a section you are
  // done with, not a wall you have to dismantle before you can read anything.
  const [foldedGroups, setFoldedGroups] = useState<ReadonlySet<string>>(new Set())
  // The model's token budget, for the chunking size's cap (TokenLimit).
  const [maxTokens, setMaxTokens] = useState<number | null>(null)

  const refresh = useCallback(async () => {
    try {
      const fresh = await getSettings()
      setPayload(fresh)
      setDraft(structuredClone(fresh.config))
      setLocationDraft(fresh.path)
      setError(null)
      setErrorFields([])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  useEffect(() => {
    if (open && at) {
      setSection(at)
      setPage('')
    }
  }, [open, at])

  useEffect(() => {
    if (open) {
      // Opening again starts clean, as the config draft does on refresh.
      setBrowserEdits({})
      setNote('')
      void refresh()
      void getAgentModels().then(setModels)
      void listSources().then((library) => setMaxTokens(library.max_tokens ?? null))
      if (!localStorage.getItem(TOUR_KEYS.settings)) setTourOpen(true)
    }
  }, [open, refresh])

  /** Done, Skip, ✕ and Esc all mark the tour seen — it never nags twice. */
  const closeTour = useCallback(() => {
    localStorage.setItem(TOUR_KEYS.settings, '1')
    setTourOpen(false)
  }, [])

  /** Walk the nav for a tour step: a stage is `<section>` or `<section>/<page>`. */
  const onTourStage = useCallback((stage?: string) => {
    if (!stage) return
    const [target, sub] = stage.split('/')
    setFilter('')
    setSection(target as SectionId)
    setPage((sub ?? '') as PageId | '')
    if (target === 'agents' && sub === 'agents') setAgentTab('Lecturer')
  }, [])

  /** Move to a sub-page for a control, with what it had to say, if anything. */
  const goToPage = useCallback((next: PageId, said = '') => {
    setPage(next)
    setNote(said)
  }, [])

  /** Open one agent's tab in Agent Settings, out of a search if one is on. */
  const goToAgent = useCallback((name: string) => {
    setFilter('')
    setSection('agents')
    setPage('agents')
    setAgentTab(name)
  }, [])

  const query = filter.trim().toLowerCase()

  /**
   * Whether any of the texts matches the search query (empty query = all).
   *
   * @param texts Candidate strings (labels, hints, group names).
   * @returns True when visible under the current filter.
   */
  const matches = useCallback(
    (...texts: (string | undefined)[]) =>
      query === '' || texts.some((text) => text?.toLowerCase().includes(query)),
    [query],
  )

  /**
   * Whether a section has at least one visible row under the filter.
   *
   * @param id The section to check.
   * @returns True when the section (or any of its rows) matches the query.
   */
  const sectionHasHits = (id: SectionId): boolean => {
    const label = SECTIONS.find((entry) => entry.id === id)?.label
    if (matches(label) && query !== '') return true
    if (id === 'general' && matches(FILE_ROW_TEXT)) return true
    return ROW_DEFS.some((row) => row.section === id && matches(row.label, row.hint, row.group))
  }

  const visibleSections = SECTIONS.filter((entry) => query === '' || sectionHasHits(entry.id))

  // When the filter hides the active section, jump to the first one with hits.
  useEffect(() => {
    if (query !== '' && !sectionHasHits(section) && visibleSections.length > 0) {
      setSection(visibleSections[0].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute on filter change only
  }, [query])

  // Fades out rather than vanishing (ui/usePresence); nothing here resets on
  // close, so the content holds still while it leaves.
  const presence = usePresence(open)
  if (!presence.present) return null

  const configDirty =
    payload !== null && draft !== null && JSON.stringify(draft) !== JSON.stringify(payload.config)
  // A browsed (or typed) config path waits for Save like any edit, rather
  // than switching files the moment it's picked (Patrick, 2026-12-13).
  const locationDirty =
    payload !== null && locationDraft.trim() !== '' && locationDraft !== payload.path
  const browserChanged = changedBrowserSettings(savedBrowser, browserEdits)
  const browserDirty = Object.keys(browserChanged).length > 0
  const dirty = configDirty || locationDirty || browserDirty
  const browserDraft = {
    values: { ...savedBrowser, ...browserEdits },
    edit: (change: Partial<BrowserSettings>) => setBrowserEdits((prev) => ({ ...prev, ...change })),
  }

  const edit: Edit = (mutate) => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = structuredClone(prev)
      mutate(next)
      return next
    })
  }

  /**
   * Write the draft's edits to the current file.
   *
   * @returns Whether it saved.
   */
  const saveConfig = async (): Promise<boolean> => {
    if (!draft) return false
    setSaving(true)
    try {
      const fresh = await putSettings(draft)
      setPayload(fresh)
      setDraft(structuredClone(fresh.config))
      setError(null)
      setErrorFields([])
      return true
    } catch (err) {
      setError(err instanceof SettingsError ? err.message : 'Save failed — is the server up?')
      setErrorFields(err instanceof SettingsError ? err.fields : [])
      return false
    } finally {
      setSaving(false)
    }
  }

  /** Save: the edits into the current file first, then the switch to a new
   *  one, so nothing typed is lost to the file being left. */
  const save = async () => {
    // The browser's first: they can't fail, and a config file that refuses
    // its edits shouldn't hold them back.
    if (browserDirty) {
      commitBrowserSettings(browserChanged)
      setBrowserEdits({})
    }
    if (configDirty && !(await saveConfig())) return
    if (locationDirty) await switchLocation(locationDraft)
  }

  const switchLocation = async (path: string) => {
    setSaving(true)
    try {
      const fresh = await putSettingsLocation(path)
      setPayload(fresh)
      setDraft(structuredClone(fresh.config))
      setLocationDraft(fresh.path)
      setError(null)
      setErrorFields([])
    } catch (err) {
      setError(err instanceof SettingsError ? err.message : 'Switch failed — is the server up?')
      setErrorFields(err instanceof SettingsError ? err.fields : [])
    } finally {
      setSaving(false)
    }
  }

  const chooseConfigFile = async () => {
    try {
      const chosen = await pickSettingsFile()
      if (chosen) setLocationDraft(chosen)
    } catch {
      setError('Could not open the file chooser — is the server up?')
      setErrorFields([])
    }
  }

  // A search reaches across sub-pages and ignores tabs and folding — hiding a matching
  // row behind either is the thing search exists to avoid.
  const searching = query !== ''

  const activeSection = SECTIONS.find((entry) => entry.id === section)
  const pages = activeSection && 'pages' in activeSection ? activeSection.pages : undefined
  const pageLabel = searching ? undefined : pages?.find((sub) => sub.id === page)?.label
  // The landing page has no rows of its own — its whole job is to say what the
  // section is before you pick a side of it.
  const onLanding = pages !== undefined && page === '' && !searching

  /** The active section's rows under the current filter, grouped for headings. */
  const rows = ROW_DEFS.filter(
    (row) =>
      row.section === section &&
      (searching || pages === undefined || (row.page ?? '') === page) &&
      matches(row.label, row.hint, row.group),
  )

  /** The rows above, cut into consecutive same-heading runs. */
  const groups: { name?: string; rows: RowDef[] }[] = []
  for (const row of rows) {
    const last = groups.at(-1)
    if (last && last.name === row.group) last.rows.push(row)
    else groups.push({ name: row.group, rows: [row] })
  }

  const tabbedAgents = section === 'agents' && page === 'agents' && !searching
  const selectedAgent = groups.find((group) => group.name === agentTab) ?? groups[0]
  const shownGroups = tabbedAgents ? groups.filter((group) => group === selectedAgent) : groups

  const toggleGroup = (name: string) =>
    setFoldedGroups((previous) => {
      const next = new Set(previous)
      if (!next.delete(name)) next.add(name)
      return next
    })

  return (
    <TokenLimit.Provider value={maxTokens}>
      <BrowserDraftContext.Provider value={browserDraft}>
        <div
          className={`settings-backdrop${presence.closing ? ' closing' : ''}`}
          onClick={onClose}
          onAnimationEnd={presence.onAnimationEnd}
        >
          <div
            className="settings-modal"
            role="dialog"
            aria-label="Settings"
            onClick={(event) => event.stopPropagation()}
          >
            <aside className="settings-sidebar">
              <input
                className="settings-search"
                data-tour="settings-search"
                placeholder="Search settings"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              />
              <div className="settings-nav-group">Settings</div>
              <div data-tour="settings-nav">
                {visibleSections.map((entry) => {
                  const pages = 'pages' in entry ? entry.pages : undefined
                  const here = section === entry.id
                  return (
                    <div key={entry.id}>
                      <button
                        type="button"
                        className={`settings-nav-item ${here && (!pages || page === '') ? 'active' : ''}`}
                        onClick={() => {
                          setSection(entry.id)
                          setPage('')
                        }}
                      >
                        <span className="settings-nav-icon">{entry.icon}</span>
                        {entry.label}
                      </button>
                      {/* Sub-pages show only for the section you are in — the nav is
                    a place to navigate, not an outline of everything. */}
                      {pages &&
                        here &&
                        pages.map((sub) => (
                          <button
                            type="button"
                            key={sub.id}
                            className={`settings-nav-item sub ${page === sub.id ? 'active' : ''}`}
                            onClick={() => setPage(sub.id)}
                            // A page with nothing on it yet (none today)
                            // is shown greyed out, with the reason as its tooltip.
                            disabled={!!pageDisabled(sub)}
                            title={pageDisabled(sub)}
                          >
                            {sub.label}
                          </button>
                        ))}
                    </div>
                  )
                })}
              </div>
              {/* Nova, at the foot of the sections (Patrick, 2026-12-28). */}
              <div className="settings-nova" aria-hidden="true">
                <img src="/nova-settings.webp" alt="" />
              </div>
            </aside>

            <div className="settings-content">
              <header className="settings-header">
                <h2>
                  {SECTIONS.find((entry) => entry.id === section)?.label}
                  {pageLabel && (
                    <>
                      <span className="settings-crumb-sep">›</span>
                      {pageLabel}
                    </>
                  )}
                </h2>
                <div className="settings-header-actions">
                  <button
                    type="button"
                    className="settings-help"
                    onClick={() => setTourOpen(true)}
                    aria-label="Tour the settings"
                    title="Tour the settings"
                    data-tour="settings-help"
                  >
                    ?
                  </button>
                  <button
                    type="button"
                    className="dialog-close"
                    onClick={onClose}
                    aria-label="Close settings"
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M4 4l8 8M12 4l-8 8" />
                    </svg>
                  </button>
                </div>
              </header>
              {tabbedAgents && draft && (
                <AgentTabs
                  names={groups.flatMap((group) => group.name ?? [])}
                  selected={selectedAgent?.name}
                  idBase={agentTabsId}
                  onSelect={setAgentTab}
                />
              )}
              <div
                className="settings-scroll"
                key={tabbedAgents ? selectedAgent?.name : 'settings'}
              >
                {!draft && !error && <div className="settings-loading">Loading…</div>}

                {draft && (
                  <>
                    {activeSection?.blurb && !searching && !pageLabel && (
                      <p className="settings-blurb">{activeSection.blurb}</p>
                    )}
                    {/* The Library modal's re-embed notice (v10.0.0): beside
                      the model setting that makes it necessary. */}
                    {section === 'sources' && !searching && <ReembedNote />}
                    {shownGroups.map((group) => {
                      // A search opens everything it matched: the reader asked for
                      // exactly these rows and should not have to unfold them.
                      const open =
                        tabbedAgents ||
                        group.name === undefined ||
                        searching ||
                        !foldedGroups.has(group.name)
                      return (
                        <div
                          key={group.name ?? group.rows[0].key}
                          role={tabbedAgents ? 'tabpanel' : undefined}
                          id={tabbedAgents ? `${agentTabsId}-panel` : undefined}
                          aria-labelledby={
                            tabbedAgents ? agentTabId(agentTabsId, group.name) : undefined
                          }
                          tabIndex={tabbedAgents ? 0 : undefined}
                        >
                          {group.name !== undefined && !tabbedAgents && (
                            <button
                              type="button"
                              className="settings-group-head"
                              aria-expanded={open}
                              onClick={() => toggleGroup(group.name as string)}
                            >
                              {group.name}
                              <span className="settings-group-rule" />
                              <span className="settings-group-caret">{open ? '▾' : '▸'}</span>
                            </button>
                          )}
                          <Fold open={open}>
                            {group.name !== undefined && GROUP_BLURBS[group.name] && (
                              <p className="settings-group-blurb">{GROUP_BLURBS[group.name]}</p>
                            )}
                            {group.rows.map((row) =>
                              row.bare ? (
                                <div
                                  key={row.key}
                                  className="settings-row bare"
                                  data-tour={row.tour}
                                >
                                  {row.control(draft, edit, models, goToPage, goToAgent)}
                                </div>
                              ) : (
                                <div key={row.key} className="settings-row" data-tour={row.tour}>
                                  <div className="settings-row-label">
                                    <span>{row.label}</span>
                                    {row.hint && (
                                      <span className="settings-hint">
                                        {row.hint}
                                        {row.where && (
                                          <span className="settings-where">{row.where}</span>
                                        )}
                                      </span>
                                    )}
                                  </div>
                                  <div className="settings-row-control">
                                    {row.control(draft, edit, models, goToPage, goToAgent)}
                                  </div>
                                </div>
                              ),
                            )}
                          </Fold>
                        </div>
                      )
                    })}
                    {/* A section's own rows, if any, sit above the way in. */}
                    {onLanding &&
                      pages.map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          className="settings-landing-link"
                          onClick={() => setPage(sub.id)}
                          disabled={!!pageDisabled(sub)}
                          title={pageDisabled(sub)}
                        >
                          {sub.label}
                        </button>
                      ))}
                    {rows.length === 0 && query !== '' && (
                      <div className="settings-loading">No matching settings here.</div>
                    )}
                  </>
                )}

                {draft && section === 'general' && matches(FILE_ROW_TEXT) && (
                  <>
                    <div className="settings-row" data-tour="settings-location">
                      <div className="settings-row-label">
                        <span>Location</span>
                        <span className="settings-hint">
                          The config file this app runs on — every setting above reads from and
                          saves to it. Type a path or Browse, then Save.
                        </span>
                      </div>
                      <div className="settings-row-control settings-locationbar">
                        <input
                          type="text"
                          className="settings-wide"
                          value={locationDraft}
                          onChange={(event) => setLocationDraft(event.target.value)}
                          onKeyDown={(event) => {
                            // Enter is Save, as for a form.
                            if (event.key === 'Enter' && dirty) void save()
                          }}
                        />
                        <button
                          type="button"
                          className="settings-filepick"
                          disabled={saving}
                          onClick={() => void chooseConfigFile()}
                        >
                          📁 Browse
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="settings-footer">
                {error && (
                  <div className="settings-error">
                    <strong>{error}</strong>
                    {errorFields.length > 0 && (
                      <ul>
                        {errorFields.map((field) => (
                          <li key={field.path}>
                            <code>{field.path}</code> — {field.message}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {note && dirty && (
                  <div className="settings-note" role="status">
                    {note}
                  </div>
                )}
                {dirty && (
                  <div className="settings-savebar">
                    <span>Unsaved changes</span>
                    <button
                      type="button"
                      className="settings-discard"
                      disabled={saving}
                      onClick={() => {
                        if (!payload) return
                        setDraft(structuredClone(payload.config))
                        setLocationDraft(payload.path)
                        setBrowserEdits({})
                        setNote('')
                      }}
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      className="settings-save"
                      disabled={saving}
                      onClick={() => void save()}
                    >
                      {saving ? 'Saving…' : 'Save'}
                    </button>
                  </div>
                )}
              </div>
            </div>
            {tourOpen && draft && (
              <Tour steps={SETTINGS_TOUR} onClose={closeTour} onStage={onTourStage} />
            )}
          </div>
        </div>
      </BrowserDraftContext.Provider>
    </TokenLimit.Provider>
  )
}
