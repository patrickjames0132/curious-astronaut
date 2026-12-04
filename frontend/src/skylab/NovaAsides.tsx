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
 * - **EarlierChatsBanner**, the same over the file open in Skylab, with a ✕
 *   (Patrick: not only in Nova's panel).
 * - **PendingBar**, under the last message: Accept all and Reject all for
 *   the changes waiting in the file, as over the file itself.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState } from 'react'
import { fetchSkylabChats, type SkylabChats } from '../api'
import { useAppSelector } from '../store'
import { requestSkylabFollow } from './openRequest'
import { pendingIn, settleAll, useProposals } from './proposals'
import './skylab.css'
import './notebook/notebook.css'

/**
 * The other explorations whose chats asked Nova about a file, kept current.
 *
 * @param path The file on screen.
 * @returns They, never the open exploration.
 */
function useEarlierChats(path: string): SkylabChats[] {
  const here = useAppSelector((state) => state.explorations.activeId)
  const [found, setFound] = useState<{ path: string; explorations: SkylabChats[] } | null>(null)
  useEffect(() => {
    let cancelled = false
    fetchSkylabChats(path)
      .then((explorations) => {
        if (!cancelled) setFound({ path, explorations })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [path, here])
  return found?.path === path ? found.explorations.filter((each) => each.id !== here) : []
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
  const elsewhere = useEarlierChats(path)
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
 * The same, as a banner over the file itself (Patrick: not only in Nova's
 * panel), dismissed with its ✕ for the rest of the session.
 *
 * @param props Component props.
 * @param props.path The file open in Skylab.
 * @returns The banner, or nothing.
 */
export function EarlierChatsBanner({ path }: { path: string }) {
  const elsewhere = useEarlierChats(path)
  const [, setHidden] = useState(0)
  if (!elsewhere.length || dismissed.has(path)) return null
  const name =
    path
      .split('/')
      .pop()
      ?.replace(/\.(md|ipynb)$/i, '') ?? path
  return (
    <div className="nb-banner skylab-earlier-banner" role="note">
      <EarlierWords path={path} name={name} elsewhere={elsewhere} />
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
 * chat's last message; only with more than one.
 *
 * @param props Component props.
 * @param props.path The file on screen.
 * @returns The bar, or nothing.
 */
export function PendingBar({ path }: { path: string }) {
  useProposals()
  const waiting = pendingIn(path).length
  if (waiting < 2) return null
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
