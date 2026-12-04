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

/**
 * The other explorations where Nova was asked about this file.
 *
 * @param props Component props.
 * @param props.path The file on screen.
 * @param props.name Its name, for the line.
 * @returns The line, or nothing when there are none.
 */
export function EarlierChats({ path, name }: { path: string; name: string }) {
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
  const elsewhere =
    found?.path === path ? found.explorations.filter((each) => each.id !== here) : []
  if (!elsewhere.length) return null
  return (
    <div className="skylab-earlier" role="note">
      <span>Earlier chats about {name} are in</span>
      {elsewhere.slice(0, 3).map((exploration, index) => (
        <span key={exploration.id}>
          {index > 0 && (index === elsewhere.length - 1 ? ' and ' : ', ')}
          <button
            type="button"
            onClick={() => requestSkylabFollow(exploration.id, path)}
            title={`Open ${exploration.name}, staying on ${name} (${exploration.questions} question${exploration.questions > 1 ? 's' : ''} asked there)`}
          >
            {exploration.name}
          </button>
        </span>
      ))}
      {elsewhere.length > 3 && <span> and {elsewhere.length - 3} more</span>}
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
