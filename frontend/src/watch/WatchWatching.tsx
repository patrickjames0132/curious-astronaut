/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Sentinel modal's Watching tab (Nova keeps watch, stage 3, v10.19.0):
 * what Sentinel watches, and a pin on each exploration and paper to narrow
 * it, not sources for now (Patrick, 2026-12-24: pinned in the rail's ⋮ menus
 * and here). With no pins, every exploration used in the last
 * `recent_days` is watched; with any, only the pins, the rest dimmed. A
 * pinned exploration covers everything in it: its rows' pins are greyed;
 * unpinning one unpins the exploration, the rest staying pinned (Patrick,
 * 2026-12-24).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useState } from 'react'
import { fetchWatching, type PinKind, type Watching } from '../api'
import { clearPins, onPinsChanged, setPin } from './useWatch'

/**
 * A pin toggle.
 *
 * @param props Component props.
 * @param props.pinned Whether it's pinned.
 * @param props.inherited Its exploration is pinned, which covers it: a
 *   greyed pin; unpinning it unpins the exploration, the rest staying pinned.
 * @param props.name What it pins, for its label.
 * @param props.onToggle Pin or unpin it.
 * @returns The button.
 */
function PinToggle({
  pinned,
  inherited = false,
  name,
  onToggle,
}: {
  pinned: boolean
  inherited?: boolean
  name: string
  onToggle: () => void
}) {
  if (inherited)
    return (
      <button
        type="button"
        className="watching-pin inherited"
        aria-pressed
        aria-label={`Unpin ${name}`}
        title="Pinned with its exploration. Unpinning this unpins the exploration; everything else in it stays pinned."
        onClick={onToggle}
      >
        📌
      </button>
    )
  return (
    <button
      type="button"
      className={`watching-pin${pinned ? ' pinned' : ''}`}
      aria-pressed={pinned}
      aria-label={`${pinned ? 'Unpin' : 'Pin'} ${name}`}
      title={pinned ? 'Unpin: stop watching it' : 'Pin: watch only what’s pinned'}
      onClick={onToggle}
    >
      📌
    </button>
  )
}

/**
 * Render the Watching tab.
 *
 * @returns The tab's body.
 */
export default function WatchWatching() {
  const [watching, setWatching] = useState<Watching | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    fetchWatching()
      .then((found) => {
        setWatching(found)
        setError(null)
      })
      .catch((failure: Error) => setError(failure.message))
  }, [])
  useEffect(() => {
    load()
    return onPinsChanged(load)
  }, [load])

  if (error) return <p className="watch-note">{error}</p>
  if (!watching) return <p className="watch-note">Loading…</p>
  const toggle = (explorationId: string, kind: PinKind, ref: string, pinned: boolean) =>
    void setPin({ exploration_id: explorationId, kind, ref }, !pinned)
  return (
    <div className="watching">
      <p className="watch-status watching-mode">
        <span>
          {watching.mode === 'pins'
            ? 'Watching only what you’ve pinned. Unpin everything to watch every recent exploration again.'
            : `Watching every exploration you’ve used in the last ${watching.recent_days} days. Pin explorations or papers, here or in the rail’s ⋮ menu, to watch only those.`}
        </span>
        {watching.mode === 'pins' && (
          <button
            type="button"
            className="watch-mark-all"
            title="Take every pin away: Sentinel watches every recent exploration again"
            onClick={() => void clearPins()}
          >
            Clear all
          </button>
        )}
      </p>
      {watching.explorations.length === 0 && (
        <p className="watch-note">
          Nothing to watch yet: open a paper in an exploration and it shows here.
        </p>
      )}
      {watching.explorations.map((exploration) => (
        <section
          key={exploration.id}
          className={`watching-exploration${exploration.watched ? '' : ' unwatched'}`}
          aria-label={exploration.name}
        >
          <div className="watching-row watching-head">
            <span className="watching-name">{exploration.name}</span>
            <PinToggle
              pinned={exploration.pinned}
              name={exploration.name}
              onToggle={() => toggle(exploration.id, 'exploration', '', exploration.pinned)}
            />
          </div>
          {exploration.papers.map((paper) => (
            <div
              key={paper.ref}
              className={`watching-row watching-paper${paper.watched ? '' : ' unwatched'}`}
            >
              <span className="watching-name">
                <span aria-hidden="true">📄 </span>
                {paper.title}
              </span>
              <PinToggle
                pinned={paper.pinned}
                inherited={paper.inherited}
                name={paper.title}
                onToggle={() =>
                  toggle(exploration.id, 'paper', paper.ref, paper.pinned || paper.inherited)
                }
              />
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
