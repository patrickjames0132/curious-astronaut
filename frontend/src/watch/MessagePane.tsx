/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A message in the inbox's reading pane (v10.23.0): its head (the
 * exploration and when; "updated" once Check now has rewritten it inside its
 * period), its Briefing card, then its body in tabs: Sentinel's picks (each
 * finding with why it matters, or its summary when no model picked it, the
 * reader's papers it's tied to, opened in its exploration or dismissed), the
 * themes and the news (`WatchBriefing`). Shown a moment (`READ_AFTER_MS`),
 * the message counts as read, as mail marks one.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, type CSSProperties } from 'react'
import type { WatchItem } from '../api'
import { publishedOn } from '../frontier/window'
import { agoText } from './ago'
import { sentAt, updated, type Message } from './messages'
import { requestFindingOpen } from './openFinding'
import { dismiss, markRead } from './useWatch'
import { BriefingBody, WatchBriefingBlock } from './WatchBriefing'

/** How long a message shows before it counts as read, as mail does. */
export const READ_AFTER_MS = 1500

/**
 * One finding.
 *
 * @param props Component props.
 * @param props.item The finding.
 * @param props.index Its place, for the stagger as its message opens.
 * @param props.onOpened Called after it asks to open (to close the panel).
 * @returns Its card.
 */
function Finding({
  item,
  index,
  onOpened,
}: {
  item: WatchItem
  index: number
  onOpened: () => void
}) {
  const paper = item.paper
  const facts = [
    publishedOn(paper.pub_date, paper.year ?? null),
    paper.venue,
    paper.relation === 'related' ? 'related, doesn’t cite yours' : null,
  ].filter(Boolean)
  const open = () => {
    if (!item.read) void markRead([item.id])
    requestFindingOpen({
      exploration: item.exploration_id,
      seed: paper.arxiv_id || paper.id,
      provider: paper.provider,
    })
    onOpened()
  }
  return (
    <li
      className={`watch-item${item.read ? '' : ' unread'}`}
      style={{ '--index': index } as CSSProperties}
    >
      {/* Always there, so being read fades it rather than snapping it away. */}
      <span
        className="watch-dot"
        {...(item.read ? { 'aria-hidden': true } : { 'aria-label': 'New', role: 'img' })}
      />
      <div className="watch-item-body">
        <button
          type="button"
          className="watch-title"
          onClick={open}
          title="Open this paper in its exploration"
        >
          {paper.title || 'Untitled paper'}
        </button>
        <p className="watch-facts">{facts.join(' · ')}</p>
        {item.why ? (
          <p className="watch-why">{item.why}</p>
        ) : (
          (paper.tldr || paper.abstract) && (
            <p className="watch-summary">{paper.tldr || paper.abstract}</p>
          )
        )}
        <p className="watch-ties">
          {paper.relation === 'related' ? 'Found near ' : 'Cites '}
          {item.ties.join('; ')}
        </p>
      </div>
      <button
        type="button"
        className="watch-dismiss"
        aria-label={`Dismiss ${paper.title || 'this paper'}`}
        title="Dismiss: it won’t be found again for this exploration"
        onClick={() => void dismiss(item.id)}
      >
        ×
      </button>
    </li>
  )
}

/**
 * The message the reader picked.
 *
 * @param props Component props.
 * @param props.message The message.
 * @param props.onOpened Called after a paper asks to open (to close the panel).
 * @param props.onClose Put the message away.
 * @returns The message.
 */
export default function MessagePane({
  message,
  onOpened,
  onClose,
}: {
  message: Message
  onOpened: () => void
  onClose: () => void
}) {
  const unreadKey = message.items
    .filter((item) => !item.read)
    .map((item) => item.id)
    .join(',')
  const unseen = Boolean(message.briefing && !message.briefing.seen)
  const { exploration_id: explorationId, period } = message
  useEffect(() => {
    if (!unreadKey && !unseen) return
    const timer = window.setTimeout(
      () =>
        void markRead(
          unreadKey ? unreadKey.split(',') : [],
          unseen ? [{ exploration_id: explorationId, period }] : [],
        ),
      READ_AFTER_MS,
    )
    return () => window.clearTimeout(timer)
  }, [unreadKey, unseen, explorationId, period])
  const papers = message.items.length
  return (
    <article className="watch-letter" aria-label={message.name}>
      <header className="watch-letter-head">
        <h3 className="watch-letter-subject">{message.name}</h3>
        <span className="watch-letter-when">
          {updated(message) ? 'Updated ' : ''}
          {agoText(sentAt(message))}
        </span>
        <button
          type="button"
          className="dialog-close watch-letter-close"
          onClick={onClose}
          aria-label="Close this message"
          title="Close this message"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </header>
      {message.briefing && <WatchBriefingBlock briefing={message.briefing} onOpened={onOpened} />}
      <BriefingBody
        briefing={message.briefing}
        onOpened={onOpened}
        whys={Object.fromEntries(
          message.items.flatMap((item) => (item.why ? [[item.paper.id, item.why]] : [])),
        )}
        picks={
          papers > 0
            ? {
                count: papers,
                list: (
                  <ol className="watch-list">
                    {message.items.map((item, index) => (
                      <Finding key={item.id} item={item} index={index} onOpened={onOpened} />
                    ))}
                  </ol>
                ),
              }
            : null
        }
      />
    </article>
  )
}
