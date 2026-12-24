/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Welcome back (Nova keeps watch, v10.16.0): opening the app after three
 * days or more away, a centred modal in the house dialog's shell, as the
 * inbox is (Patrick, 2026-12-24). Nova's recap on top (with a model set up)
 * and the step to start with; then, for each exploration used last, Nova's
 * summary of it (else what the reader did there, plainly), what Sentinel
 * found and where the reader stopped, and a line for any other
 * exploration with new papers, each with a button that takes them there.
 * `App` decides when it shows: never over the setup, the tour or another
 * modal (Patrick: "careful it doesn't interfere with the setup modals").
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { Welcome, WelcomeAction } from '../api'
import DialogHeader from '../ui/DialogHeader'
import { usePresence } from '../ui/usePresence'
import { agoText } from './ago'
import SentinelGlyph from './SentinelGlyph'
import './watch.css'

/** Each place's button. */
const GO_WORDS: Record<string, string> = {
  reading: 'Go there',
  lesson: 'Open the lesson',
  question: 'Open the chat',
  notebook: 'Open the notebook',
}

/**
 * Render Welcome back.
 *
 * @param props Component props.
 * @param props.welcome What to say, or null while closed.
 * @param props.onGo Take the reader where a step points (the modal closes).
 * @param props.onClose Close it.
 * @returns The modal, or null.
 */
export default function WelcomeModal({
  welcome: asked,
  onGo,
  onClose,
}: {
  welcome: Welcome | null
  onGo: (action: WelcomeAction) => void
  onClose: () => void
}) {
  const open = asked !== null
  // The last welcome shown stays on screen while the modal fades out.
  const last = useRef(asked)
  if (asked) last.current = asked
  const welcome = last.current
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, onClose])

  const presence = usePresence(open)
  if (!presence.present || !welcome) return null

  const go = (action: WelcomeAction) => {
    onClose()
    onGo(action)
  }
  const away = `${welcome.away_days} ${welcome.away_days === 1 ? 'day' : 'days'} away`
  const next = welcome.next
  return createPortal(
    <div
      className={`watch-backdrop${presence.closing ? ' closing' : ''}`}
      onClick={onClose}
      onAnimationEnd={presence.onAnimationEnd}
    >
      <section
        className="watch-modal welcome-modal"
        role="dialog"
        aria-label="Welcome back"
        onClick={(event) => event.stopPropagation()}
      >
        <DialogHeader
          icon={<SentinelGlyph size={18} />}
          title="Welcome back"
          subtitle={away}
          onClose={onClose}
        />
        <div className="dialog-body welcome-body">
          {next && (
            <div className="welcome-next">
              {welcome.recap && (
                <p className="welcome-recap">
                  <span className="welcome-by" title="Nova wrote this recap">
                    Nova
                  </span>
                  {welcome.recap}
                </p>
              )}
              <div className="welcome-start">
                <p className="welcome-next-text">
                  <span className="welcome-start-label">Start with</span> {next.text}
                </p>
                <button
                  type="button"
                  className="watch-check welcome-go"
                  onClick={() => go(next.action)}
                >
                  Take me there
                </button>
              </div>
            </div>
          )}
          {welcome.explorations.map((exploration) => (
            <section
              key={exploration.exploration_id}
              className="welcome-section"
              aria-label={exploration.name}
            >
              <h3 className="watch-group-name">
                <button
                  type="button"
                  className="welcome-exploration"
                  title="Open this exploration"
                  onClick={() =>
                    go({ kind: 'exploration', exploration_id: exploration.exploration_id })
                  }
                >
                  {exploration.name}
                </button>
                <span className="welcome-used"> · used {agoText(exploration.last_used)}</span>
              </h3>
              {exploration.summary ? (
                <p className="welcome-summary">{exploration.summary}</p>
              ) : (
                exploration.facts.length > 0 && (
                  <ul className="welcome-facts">
                    {exploration.facts.map((fact) => (
                      <li key={fact}>{fact}</li>
                    ))}
                  </ul>
                )
              )}
              {exploration.new.count > 0 && (
                <div className="welcome-row">
                  <div className="welcome-row-text">
                    <p>
                      Sentinel found {exploration.new.count} new{' '}
                      {exploration.new.count === 1 ? 'paper' : 'papers'}
                      {exploration.new.titles.length > 0 ? ', among them:' : '.'}
                    </p>
                    {exploration.new.titles.length > 0 && (
                      <ul className="welcome-titles">
                        {exploration.new.titles.map((title) => (
                          <li key={title}>{title}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <button
                    type="button"
                    className="welcome-row-go"
                    onClick={() => go({ kind: 'inbox' })}
                  >
                    Open the inbox
                  </button>
                </div>
              )}
              {exploration.stopped.map((place) => (
                <div key={place.kind} className="welcome-row">
                  <p className="welcome-row-text">{place.text}</p>
                  <button type="button" className="welcome-row-go" onClick={() => go(place.action)}>
                    {GO_WORDS[place.kind] ?? 'Go'}
                  </button>
                </div>
              ))}
            </section>
          ))}
          {welcome.elsewhere.length > 0 && (
            <section className="welcome-section" aria-label="New elsewhere">
              <h3 className="watch-group-name">New elsewhere</h3>
              {welcome.elsewhere.map((other) => (
                <div key={other.exploration_id} className="welcome-row">
                  <p className="welcome-row-text">
                    {other.count} new {other.count === 1 ? 'paper' : 'papers'} for “{other.name}”.
                  </p>
                  <button
                    type="button"
                    className="welcome-row-go"
                    onClick={() => go({ kind: 'inbox' })}
                  >
                    Open the inbox
                  </button>
                </div>
              ))}
            </section>
          )}
        </div>
      </section>
    </div>,
    document.body,
  )
}
