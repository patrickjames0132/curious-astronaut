/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What Skylab adds to Nova's panel around the chat (v9.21.0), lent through
 * its view (`useSkylabView`'s `notice` and `footer`):
 *
 * - **EarlierChats**, over the ask bar: the other explorations whose chats
 *   asked Nova about the file on screen. Skylab is global but chats are
 *   each exploration's, so from another one a file's conversation was out of
 *   sight (Patrick chose a pointer over switching chats for him). A click
 *   opens that exploration, Skylab kept at the file.
 * - **EarlierChatsBanner**, over the file open in Skylab, with a ✕: the
 *   exploration it was made in, when that isn't the open one ("This notebook
 *   was created in …", Patrick).
 * - **PendingBar**, under the last message: Accept all and Reject all for
 *   the changes waiting in the file, as over the file itself.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState } from 'react'
import { fetchSkylabChats, type SkylabChats, type SkylabFileChats } from '../api'
import { useAppSelector } from '../store'
import { requestSkylabFollow } from './openRequest'
import { pendingIn, settleAll, useProposals } from './proposals'
import NovaReviewBar from './NovaReview'
import './skylab.css'
import './notebook/notebook.css'

/**
 * A file's chats in other explorations, and the exploration it was made in,
 * kept current.
 *
 * @param path The file on screen.
 * @returns The others whose chats asked about it, and where it was made;
 *   never the open exploration.
 */
function useFileChats(path: string): {
  elsewhere: SkylabChats[]
  home: SkylabFileChats['home']
} {
  const here = useAppSelector((state) => state.explorations.activeId)
  const [found, setFound] = useState<{ path: string; chats: SkylabFileChats } | null>(null)
  useEffect(() => {
    let cancelled = false
    fetchSkylabChats(path)
      .then((chats) => {
        if (!cancelled) setFound({ path, chats })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [path, here])
  if (found?.path !== path) return { elsewhere: [], home: null }
  const { explorations, home } = found.chats
  return {
    elsewhere: explorations.filter((each) => each.id !== here),
    // Made here: nothing to point at.
    home: home && home.id !== here ? home : null,
  }
}

/**
 * The line's words and links: "Earlier chats about n are in A, B and 2 more".
 *
 * @param props Component props.
 * @param props.path The file.
 * @param props.name Its name.
 * @param props.elsewhere The explorations.
 * @returns The words.
 */
function EarlierWords({
  path,
  name,
  elsewhere,
}: {
  path: string
  name: string
  elsewhere: SkylabChats[]
}) {
  return (
    <span className="skylab-earlier-words">
      <span>Earlier chats about {name} are in </span>
      {elsewhere.slice(0, 3).map((exploration, index) => (
        <span key={exploration.id}>
          {index > 0 && (index === elsewhere.length - 1 ? ' and ' : ', ')}
          <button
            type="button"
            className="skylab-earlier-link"
            onClick={() =>
              requestSkylabFollow(exploration.id, path, {
                chat: exploration.chat,
                name: exploration.name,
              })
            }
            title={`Open ${exploration.name}, staying on ${name} (${exploration.questions} question${exploration.questions > 1 ? 's' : ''} asked there)`}
          >
            {exploration.name}
          </button>
        </span>
      ))}
      {elsewhere.length > 3 && <span> and {elsewhere.length - 3} more</span>}
    </span>
  )
}

/** Files whose line in Nova's panel was dismissed, this session. */
const dismissedInPanel = new Set<string>()

/**
 * The other explorations where Nova was asked about this file, at the top
 * of Nova's panel under its header (Patrick: not down by the ask bar), with
 * a ✕ like the banner over the file.
 *
 * @param props Component props.
 * @param props.path The file on screen.
 * @param props.name Its name, for the line.
 * @returns The line, or nothing when there are none.
 */
export function EarlierChats({ path, name }: { path: string; name: string }) {
  const { elsewhere } = useFileChats(path)
  const [, setHidden] = useState(0)
  if (!elsewhere.length || dismissedInPanel.has(path)) return null
  return (
    <div className="skylab-earlier" role="note">
      <EarlierWords path={path} name={name} elsewhere={elsewhere} />
      <button
        type="button"
        className="skylab-earlier-close"
        onClick={() => {
          dismissedInPanel.add(path)
          setHidden((prev) => prev + 1)
        }}
        title="Dismiss"
        aria-label="Dismiss"
      >
        ✕
      </button>
    </div>
  )
}

/** Files whose banner was dismissed, this session. */
const dismissed = new Set<string>()

/**
 * Over the file itself, where it was made (Patrick: "This notebook was
 * created in …", while Nova's panel keeps pointing at the chats): the
 * exploration whose folder it's in, when it isn't the open one. A click
 * goes there, with Nova on the chat that asked about it if one did.
 * Dismissed with its ✕ for the rest of the session.
 *
 * @param props Component props.
 * @param props.path The file open in Skylab.
 * @returns The banner, or nothing.
 */
export function EarlierChatsBanner({ path }: { path: string }) {
  const { home } = useFileChats(path)
  const [, setHidden] = useState(0)
  if (!home || dismissed.has(path)) return null
  const kind = /\.ipynb$/i.test(path) ? 'notebook' : 'note'
  return (
    <div className="nb-banner skylab-earlier-banner" role="note">
      <span className="skylab-earlier-words">
        <span>This {kind} was created in </span>
        <button
          type="button"
          className="skylab-earlier-link"
          onClick={() => requestSkylabFollow(home.id, path, { chat: home.chat, name: home.name })}
          title={`Open ${home.name}, staying on this ${kind}`}
        >
          {home.name}
        </button>
      </span>
      <button
        type="button"
        className="nb-banner-close"
        onClick={() => {
          dismissed.add(path)
          setHidden((prev) => prev + 1)
        }}
        title="Dismiss"
        aria-label="Dismiss"
      >
        ✕
      </button>
    </div>
  )
}

/**
 * Accept all and Reject all for the changes waiting in a file, under the
 * chat's last message; only with more than one. Otherwise an Autonomous
 * answer's Keep all / Revert all, when it has changes to review.
 *
 * @param props Component props.
 * @param props.path The file on screen.
 * @returns The bar, or nothing.
 */
export function PendingBar({ path }: { path: string }) {
  useProposals()
  const waiting = pendingIn(path).length
  // An Autonomous answer's changes (stage 5, step 4) wait for Keep all /
  // Revert all here too; proposals and a review never wait at once, since
  // Autonomous makes no proposals.
  if (waiting < 2) return <NovaReviewBar path={path} inChat />
  return (
    <div className="proposal-bar skylab-chat-bar" role="group" aria-label="Nova’s changes">
      <span>{waiting} changes waiting</span>
      <button type="button" className="proposal-accept" onClick={() => settleAll(path, true)}>
        Accept all
      </button>
      <button type="button" onClick={() => settleAll(path, false)}>
        Reject all
      </button>
    </div>
  )
}
