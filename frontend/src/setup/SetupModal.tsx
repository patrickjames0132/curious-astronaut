/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The first-run setup (v9.45.0): a four-page modal that opens once, on a
 * fresh install's first launch, before the home tour. Page one takes the
 * data providers' keys (Semantic Scholar, OpenAlex); page two sets up Nova
 * with one vendor's key, or a local Ollama server; page three (v10.40.0) takes
 * the YouTube key that adds videos to lessons; page four says what was
 * set up and, for anything skipped, where to add it later. Every field is
 * optional, and skipping all of it leaves a working, keyless app.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState } from 'react'
import {
  getAgentModels,
  getSettings,
  pickDefaultModels,
  putSettings,
  SettingsError,
  type AppConfig,
} from '../api/settings'
import SecretInput from '../settings/SecretInput'
import DatabaseGlyph from '../ui/DatabaseGlyph'
import ProviderLogo from '../ui/ProviderLogo'
import YouTubeGlyph from '../ui/YouTubeGlyph'
import VendorMark from './VendorMark'
import { ExternalLink, OpenAlexKeyHint, S2KeyHint, YouTubeKeyHint } from './KeyHints'
import { refreshReadiness } from './readiness'
import './setup.css'

/** The vendors Nova can run on, in the order offered. */
const VENDORS = [
  {
    id: 'anthropic',
    label: 'Anthropic',
    note: 'Claude models. Paid, billed per use.',
    field: 'API key',
    hint: {
      before: 'From ',
      link: 'https://console.anthropic.com/settings/keys',
      after: '.',
    },
  },
  {
    id: 'openai',
    label: 'OpenAI',
    note: 'GPT models. Paid, billed per use.',
    field: 'API key',
    hint: { before: 'From ', link: 'https://platform.openai.com/api-keys', after: '.' },
  },
  {
    id: 'google',
    label: 'Google',
    note: 'Gemini models. Has a free tier.',
    field: 'API key',
    hint: {
      before: 'From ',
      link: 'https://aistudio.google.com/apikey',
      after:
        '. The free tier is quota-limited but costs nothing. Without billing, Nova uses the models it includes.',
    },
  },
  {
    id: 'ollama',
    label: 'Ollama',
    note: 'Models on this computer. Free and private.',
    field: 'Server URL',
    hint: {
      before: 'Install Ollama from ',
      link: 'https://ollama.com',
      after: ' and pull a model first. Keep the /v1 on the end.',
    },
  },
] as const

/** One of {@link VENDORS}' ids. */
type VendorId = (typeof VENDORS)[number]['id']

/** Ollama's usual address, offered as the field's starting value. */
const OLLAMA_DEFAULT = 'http://localhost:11434/v1'

/** How the save went, for the closing page. */
interface Outcome {
  /** Nova's vendor, when one was set up and its models picked. */
  vendor?: string
  /** The model its key can't use, and the one chosen instead (Google's top
   *  model isn't in the free tier). */
  refused?: { model: string; instead: string }
  /** A vendor was entered but its models couldn't be listed (a bad key, or
   *  Ollama not running): it's saved, but no agent points at it yet. */
  unreachable?: string
  /** Whether either data provider ended up with a key. */
  dataKeyed: boolean
  /** Whether lessons can have videos. */
  youtubeKeyed: boolean
}

/** The pages, in order: data providers, Nova, lesson videos, done. */
type Page = 0 | 1 | 2 | 3

/**
 * The credential an AI vendor block holds: Ollama's URL, everyone else's key.
 *
 * @param config The config.
 * @param vendor The vendor id.
 * @returns The value, trimmed, or '' when blank or absent.
 */
function credentialOf(config: AppConfig, vendor: VendorId): string {
  const block = (config.llm.providers[vendor] ?? {}) as Record<string, unknown>
  const value = vendor === 'ollama' ? block.base_url : block.api_key
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * The first-run setup modal.
 *
 * @param props Component props.
 * @param props.onClose Called once it's finished or skipped; the caller
 *   records it as seen.
 * @returns The modal.
 */
export default function SetupModal({ onClose }: { onClose: () => void }) {
  const [page, setPage] = useState<Page>(0)
  // Which way the last move went, so the new page slides in from that side:
  // from the right going forward, from the left going back.
  const [direction, setDirection] = useState<'forward' | 'back'>('forward')
  const [s2Key, setS2Key] = useState('')
  const [openalexKey, setOpenalexKey] = useState('')
  const [mailto, setMailto] = useState('')
  const [youtubeKey, setYoutubeKey] = useState('')
  const [vendor, setVendor] = useState<VendorId | null>(null)
  const [credential, setCredential] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  // Start from what the file already holds, so a reinstall over an existing
  // config shows its keys rather than blank fields that look unset.
  useEffect(() => {
    void getSettings()
      .then(({ config }) => {
        setS2Key(config.providers.s2.api_key)
        setOpenalexKey(config.providers.openalex.api_key)
        setMailto(config.providers.openalex.mailto)
        setYoutubeKey(config.providers.youtube?.api_key ?? '')
        const already = VENDORS.find((entry) => credentialOf(config, entry.id))
        if (already) {
          setVendor(already.id)
          setCredential(credentialOf(config, already.id))
        }
      })
      .catch(() => {}) // blank fields are a fine start
  }, [])

  // Esc skips to the closing page, as Skip does — never straight out, so
  // the "add it later in Settings" message is always seen.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || saving) return
      if (page === 3) onClose()
      else {
        setDirection('forward')
        setPage(3)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [page, saving, onClose])

  const chosen = VENDORS.find((entry) => entry.id === vendor)

  /**
   * Move to another page, sliding it in from the side it lies on.
   *
   * @param next The page to show.
   */
  const goTo = (next: Page) => {
    setDirection(next > page ? 'forward' : 'back')
    setPage(next)
  }

  /**
   * Write what was entered, point Nova's agents at the chosen vendor, and
   * move to the closing page. The fields started from the file, so what
   * they show is exactly what's written.
   */
  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const { config } = await getSettings()
      config.providers.s2.api_key = s2Key.trim()
      config.providers.openalex.api_key = openalexKey.trim()
      config.providers.openalex.mailto = mailto.trim()
      config.providers.youtube = { api_key: youtubeKey.trim() }
      const typed = credential.trim()
      if (vendor && typed) {
        // Indexed as a plain record, as Settings' VendorField does: by a union
        // of vendor ids TypeScript would demand a value fitting all four.
        const blocks = config.llm.providers as Record<string, unknown>
        const existing = (blocks[vendor] ?? {}) as Record<string, unknown>
        blocks[vendor] = {
          ...existing,
          [vendor === 'ollama' ? 'base_url' : 'api_key']: typed,
        }
      }
      await putSettings(config)

      const result: Outcome = {
        dataKeyed: !!(s2Key.trim() || openalexKey.trim()),
        youtubeKeyed: !!youtubeKey.trim(),
      }
      if (vendor && typed) {
        // The vendor's models can only be listed once its key is saved.
        const [models, { agents, refused }] = await Promise.all([
          getAgentModels(),
          pickDefaultModels(vendor),
        ])
        if (Object.keys(agents).length) {
          // Only the agents on a vendor that isn't set up move: a crew someone
          // already chose, on a vendor that works, is theirs to keep.
          const working = new Set(models.vendors)
          for (const entry of config.llm.agents) {
            const [current] = entry.model.split(':', 1)
            if (current !== vendor && working.has(current)) continue
            if (agents[entry.id]) entry.model = `${vendor}:${agents[entry.id]}`
          }
          await putSettings(config)
          result.vendor = chosen?.label ?? vendor
          if (refused) result.refused = { model: refused, instead: agents.researcher }
        } else {
          result.unreachable = chosen?.label ?? vendor
        }
      }
      await refreshReadiness()
      setOutcome(result)
      goTo(3)
    } catch (caught) {
      setError(
        caught instanceof SettingsError
          ? [
              caught.message,
              ...caught.fields.map((field) => `${field.path}: ${field.message}`),
            ].join(' — ')
          : `Couldn’t save: ${caught instanceof Error ? caught.message : String(caught)}`,
      )
    } finally {
      setSaving(false)
    }
  }

  const titles = [
    'Data Providers',
    'Nova, your AI guide',
    'Lesson videos',
    'Ready to explore',
  ] as const

  return (
    <div className="setup-backdrop">
      <div className="setup-modal" role="dialog" aria-modal="true" aria-labelledby="setup-title">
        {/* Keyed by page: each move remounts it, which replays the slide-in. */}
        <div key={page} className={`setup-page is-${direction}`}>
          <header className="setup-header">
            <div className="setup-heading">
              <p className="setup-eyebrow">
                {page < 3
                  ? `Welcome to Curious Astronaut · Step ${page + 1} of 3`
                  : 'Setup complete'}
              </p>
              <h2 id="setup-title">{titles[page]}</h2>
            </div>
            {/* The data providers' page carries the rail's data-source
                cylinder in its corner, Nova's page Nova, and the videos'
                page YouTube's play button. Decorative. */}
            {page === 0 && <DatabaseGlyph className="setup-db" />}
            {page === 1 && <img className="setup-nova" src="/nova-still.webp" alt="" />}
            {page === 2 && <YouTubeGlyph className="setup-youtube" />}
          </header>

          <div className="setup-body">
            {page === 0 && (
              <>
                <p>
                  Papers and citations come from <strong>Semantic Scholar</strong> and{' '}
                  <strong>OpenAlex</strong>. Both work without a key.
                </p>
                <p className="setup-warn">
                  Without keys, you may hit Semantic Scholar’s rate limits or OpenAlex’s daily usage
                  cap. This may cause you to run into slow or failed graph builds. Signing up for a
                  free API key can mitigate these issues.
                </p>
                <label className="setup-field">
                  <span className="setup-label">
                    <ProviderLogo provider="s2" className="setup-logo" />
                    Semantic Scholar API key
                  </span>
                  <SecretInput value={s2Key} onChange={setS2Key} />
                  <span className="setup-hint">
                    <S2KeyHint />
                  </span>
                </label>
                <div className="setup-field">
                  <span className="setup-label">
                    <ProviderLogo provider="openalex" className="setup-logo" />
                    OpenAlex
                  </span>
                  <label className="setup-subfield">
                    <span className="setup-sublabel">Your email</span>
                    <input
                      type="email"
                      autoComplete="email"
                      value={mailto}
                      onChange={(event) => setMailto(event.target.value)}
                    />
                  </label>
                  <label className="setup-subfield">
                    <span className="setup-sublabel">API key</span>
                    <SecretInput value={openalexKey} onChange={setOpenalexKey} />
                  </label>
                  <span className="setup-hint">
                    <OpenAlexKeyHint />
                  </span>
                </div>
              </>
            )}

            {page === 1 && (
              <>
                <p>
                  <strong>Nova</strong> is the app’s AI guide: lectures you on how a field
                  developed, answers your questions about papers, and enables a paper’s Knowledge
                  Graph and Criticisms. Nova needs an AI model, which requires an API key from one
                  provider or Ollama running on this computer.
                </p>
                <p className="setup-warn">
                  Without an AI provider, the app runs with reduced functionality: the search bar,
                  Citation Graph, Reader and Skylab all work, but Nova, the Knowledge Graph and
                  Criticisms stay off.
                </p>
                <div className="setup-vendors" role="radiogroup" aria-label="AI provider">
                  {VENDORS.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      role="radio"
                      aria-checked={vendor === entry.id}
                      className={`setup-vendor${vendor === entry.id ? ' is-on' : ''}`}
                      onClick={() => {
                        if (vendor === entry.id) return
                        setVendor(entry.id)
                        setCredential(entry.id === 'ollama' ? OLLAMA_DEFAULT : '')
                      }}
                    >
                      <VendorMark vendor={entry.id} />
                      <span className="setup-vendor-name">{entry.label}</span>
                      <span className="setup-vendor-note">{entry.note}</span>
                    </button>
                  ))}
                </div>
                {chosen && (
                  <label className="setup-field">
                    <span className="setup-label">
                      {chosen.label} {chosen.field.toLowerCase()}
                    </span>
                    {chosen.id === 'ollama' ? (
                      <input
                        type="text"
                        spellCheck={false}
                        value={credential}
                        onChange={(event) => setCredential(event.target.value)}
                      />
                    ) : (
                      <SecretInput value={credential} onChange={setCredential} />
                    )}
                    <span className="setup-hint">
                      {chosen.hint.before}
                      <ExternalLink href={chosen.hint.link} />
                      {chosen.hint.after}
                    </span>
                  </label>
                )}
              </>
            )}

            {page === 2 && (
              <>
                <p>
                  With a <strong>YouTube</strong> key, a Knowledge Graph lesson can end with a video
                  or two that teach its idea, which Nova finds and picks. It’s optional: without
                  one, lessons just have no videos.
                </p>
                <label className="setup-field">
                  <span className="setup-label">YouTube API key</span>
                  <SecretInput value={youtubeKey} onChange={setYoutubeKey} />
                  <span className="setup-hint">
                    <YouTubeKeyHint />
                  </span>
                </label>
                {error && (
                  <p className="setup-error" role="alert">
                    {error}
                  </p>
                )}
              </>
            )}

            {page === 3 && (
              <>
                {outcome?.vendor ? (
                  <p>
                    Nova is set up on <strong>{outcome.vendor}</strong>. Every feature is ready.
                    {outcome.refused &&
                      ` Your key can’t use ${outcome.refused.model}, so ${outcome.refused.instead} was chosen instead.`}
                  </p>
                ) : outcome?.unreachable ? (
                  <p className="setup-warn">
                    Your {outcome.unreachable} setting is saved, but the app couldn’t reach{' '}
                    {outcome.unreachable} to choose Nova’s models, so Nova is still off. Check the{' '}
                    {outcome.unreachable === 'Ollama' ? 'server is running' : 'key'} under{' '}
                    <strong>Settings → Agents → Model Providers</strong>, then press{' '}
                    <strong>Apply Default Models</strong>.
                  </p>
                ) : (
                  <p className="setup-warn">
                    You’re running without an AI model. The search bar, Citation Graph, Reader and
                    Skylab are all available. Nova, the Knowledge Graph and Criticisms are disabled
                    until you add one.
                  </p>
                )}
                {/* No data key either: the same warning card as a missing
                    model (Patrick, 2026-12-20), since it's what slows or
                    fails a graph build. The warnings come first, together,
                    and where to add each comes after them. */}
                {!outcome?.dataKeyed && (
                  <p className="setup-warn">
                    You’re running without a Semantic Scholar or OpenAlex key. Graph builds may be
                    slow or fail when you hit Semantic Scholar’s rate limits or OpenAlex’s daily
                    usage cap.
                  </p>
                )}
                {!outcome?.vendor && !outcome?.unreachable && (
                  <p className="setup-later">
                    You can add an API key, or point at a local Ollama server, any time in{' '}
                    <strong>Settings → Agents → Model Providers</strong>, in the sidebar.
                  </p>
                )}
                {!outcome?.dataKeyed && (
                  <p className="setup-later">
                    You can add free keys any time in <strong>Settings → Data Providers</strong>, in
                    the sidebar.
                  </p>
                )}
                {!outcome?.youtubeKeyed && (
                  <p className="setup-later">
                    For videos in lessons, you can add a free YouTube key any time in{' '}
                    <strong>Settings → Graphs → Knowledge Graph</strong>.
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        <footer className="setup-footer">
          <span className="setup-dots" aria-hidden="true">
            {[0, 1, 2, 3].map((dot) => (
              <span key={dot} className={dot === page ? 'is-on' : ''} />
            ))}
          </span>
          {page < 3 && (
            <button
              type="button"
              className="setup-skip"
              disabled={saving}
              onClick={() => goTo(3)}
              title="Skip setup. Nothing entered here is saved."
            >
              Skip setup
            </button>
          )}
          {(page === 1 || page === 2) && (
            <button type="button" disabled={saving} onClick={() => goTo(page === 1 ? 0 : 1)}>
              Back
            </button>
          )}
          {page < 2 && (
            <button
              type="button"
              className="setup-primary"
              onClick={() => goTo(page === 0 ? 1 : 2)}
            >
              Next
            </button>
          )}
          {page === 2 && (
            <button
              type="button"
              className="setup-primary"
              disabled={saving}
              onClick={() => void save()}
            >
              {saving ? 'Saving…' : 'Save and finish'}
            </button>
          )}
          {page === 3 && (
            <>
              {/* Back to add a key after a skip: to Nova's page when that one
                  couldn't be reached. Pushed right, beside the primary. */}
              <button
                type="button"
                className="setup-push"
                onClick={() => goTo(outcome?.unreachable ? 1 : 2)}
              >
                Back
              </button>
              <button type="button" className="setup-primary" onClick={onClose}>
                Start exploring
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  )
}
